import { CustomerTrackingState, type LiveGpsUpdatePayload } from '@cmp/types';
import { validateCourierGpsSample, type GpsValidationInput } from '@cmp/shared';
import { mobileApiRequest } from '../lib/api';
import { publishLivePointToFirebase } from './firebase-mobile';

export const COURIER_BG_LOCATION_TASK = 'CMP_ZW_COURIER_BG_LOCATION_TASK';
export const TARGET_GPS_INTERVAL_MS = 5000;

export interface ActiveCourierSession {
  deliveryId: string;
  courierId: string;
  sessionId: string;
  sequence: number;
  lastPoint: {
    latitude: number;
    longitude: number;
    timestamp: number;
    sequence: number;
  } | null;
}

/**
 * Pure, testable Courier GPS Tracking Controller:
 * - Targets 5-second updates with Android foreground-service persistent notification (via Expo Dev Build).
 * - Filters inaccurate/out-of-order GPS readings locally before transmission.
 * - Buffers updates offline when cellular connectivity drops in Zimbabwean highway dead zones.
 * - Flushes queued points in ascending sequence order when connectivity returns.
 * - Strictly refuses to track outside an authorised active delivery session.
 */
export class CourierGpsTrackerController {
  private activeSession: ActiveCourierSession | null = null;
  private offlineBuffer: GpsValidationInput[] = [];

  getSession(): ActiveCourierSession | null {
    return this.activeSession;
  }

  getBufferedCount(): number {
    return this.offlineBuffer.length;
  }

  getBufferedPoints(): GpsValidationInput[] {
    return [...this.offlineBuffer];
  }

  async startSession(deliveryId: string, courierId: string): Promise<ActiveCourierSession> {
    if (this.activeSession && this.activeSession.deliveryId !== deliveryId) {
      throw new Error('Stop the current active tracking session before starting another delivery.');
    }

    const res = await mobileApiRequest<{ session: { id: string } }>(
      `/deliveries/${deliveryId}/tracking/start`,
      { method: 'POST' },
    );

    this.activeSession = {
      deliveryId,
      courierId,
      sessionId: res.session.id,
      sequence: 0,
      lastPoint: null,
    };
    this.offlineBuffer = [];

    // Start Expo foreground/background location task when running on a physical Android/iOS Dev Build
    await this.startNativeLocationUpdatesIfAvailable();
    return this.activeSession;
  }

  async stopSession(reason = 'Courier stopped tracking'): Promise<void> {
    const current = this.activeSession;
    await this.stopNativeLocationUpdatesIfAvailable();
    if (!current) return;

    try {
      await this.flushOfflineBuffer();
    } catch {
      // Best-effort flush before stopping
    }

    await mobileApiRequest(`/deliveries/${current.deliveryId}/tracking/stop`, {
      method: 'POST',
      body: { reason },
    }).catch(() => undefined);

    this.activeSession = null;
    this.offlineBuffer = [];
  }

  /**
   * Handles a fresh GPS reading from Android/iOS location services.
   * Rejects inaccurate samples locally, publishes directly to Firebase RTDB when configured,
   * and falls back to offline queueing on network interruption.
   */
  async handleLocationSample(sample: {
    latitude: number;
    longitude: number;
    accuracy: number;
    speed?: number | null;
    heading?: number | null;
    timestamp?: number;
  }): Promise<{ accepted: boolean; queuedOffline: boolean; reason?: string }> {
    const session = this.activeSession;
    if (!session) {
      return { accepted: false, queuedOffline: false, reason: 'No active authorised tracking session.' };
    }

    const nextSeq = session.sequence + 1;
    const timestamp = sample.timestamp ?? Date.now();
    const candidate: GpsValidationInput = {
      latitude: sample.latitude,
      longitude: sample.longitude,
      accuracy: sample.accuracy,
      speed: sample.speed ?? null,
      heading: sample.heading ?? null,
      timestamp,
      sequence: nextSeq,
    };

    const check = validateCourierGpsSample(candidate, session.lastPoint, Math.max(Date.now(), timestamp));
    if (!check.valid) {
      return { accepted: false, queuedOffline: false, reason: check.reason };
    }

    session.sequence = nextSeq;
    session.lastPoint = {
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      timestamp: candidate.timestamp,
      sequence: nextSeq,
    };

    const payload: LiveGpsUpdatePayload = {
      deliveryId: session.deliveryId,
      courierId: session.courierId,
      sessionId: session.sessionId,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      accuracy: candidate.accuracy,
      speed: candidate.speed ?? null,
      heading: candidate.heading ?? null,
      timestamp: candidate.timestamp,
      sequence: nextSeq,
      status: CustomerTrackingState.PARCEL_IN_TRANSIT,
    };

    try {
      // Flush any previously queued offline points first so sequence stays strictly ordered
      if (this.offlineBuffer.length > 0) {
        await this.flushOfflineBuffer();
      }

      // Direct authenticated Firebase RTDB update (if configured) + backend history sync
      await publishLivePointToFirebase(session.deliveryId, payload).catch(() => false);
      await mobileApiRequest(`/deliveries/${session.deliveryId}/tracking/location`, {
        method: 'POST',
        body: {
          sessionId: session.sessionId,
          ...candidate,
        },
        maxRetries: 0,
      });

      return { accepted: true, queuedOffline: false };
    } catch {
      // Network offline or weak cellular link -> buffer locally up to 500 points
      if (this.offlineBuffer.length < 500) {
        this.offlineBuffer.push(candidate);
      }
      return { accepted: true, queuedOffline: true, reason: 'Queued offline for sync on reconnect.' };
    }
  }

  async flushOfflineBuffer(): Promise<{ synced: number; remaining: number }> {
    const session = this.activeSession;
    if (!session || this.offlineBuffer.length === 0) {
      return { synced: 0, remaining: this.offlineBuffer.length };
    }

    const batch = [...this.offlineBuffer];
    await mobileApiRequest(`/deliveries/${session.deliveryId}/tracking/locations/batch`, {
      method: 'POST',
      body: {
        sessionId: session.sessionId,
        points: batch,
      },
      maxRetries: 0,
    });

    this.offlineBuffer = [];
    return { synced: batch.length, remaining: 0 };
  }

  private async startNativeLocationUpdatesIfAvailable(): Promise<void> {
    try {
      const Location = await import('expo-location');
      const fg = await Location.requestForegroundPermissionsAsync();
      if (fg.status !== 'granted') return;

      const bg = await Location.requestBackgroundPermissionsAsync().catch(() => ({ status: 'denied' }));
      if (bg.status === 'granted') {
        const started = await Location.hasStartedLocationUpdatesAsync(COURIER_BG_LOCATION_TASK).catch(() => false);
        if (!started) {
          await Location.startLocationUpdatesAsync(COURIER_BG_LOCATION_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: TARGET_GPS_INTERVAL_MS,
            distanceInterval: 10,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'Carry My Parcel ZW — Live Delivery Tracking',
              notificationBody: 'Sharing live GPS location for your active parcel delivery.',
              notificationColor: '#0B6E4F',
            },
          });
        }
      }
    } catch {
      // Safe no-op in non-native environments (unit tests / Expo Go without dev client)
    }
  }

  private async stopNativeLocationUpdatesIfAvailable(): Promise<void> {
    try {
      const Location = await import('expo-location');
      const started = await Location.hasStartedLocationUpdatesAsync(COURIER_BG_LOCATION_TASK).catch(() => false);
      if (started) {
        await Location.stopLocationUpdatesAsync(COURIER_BG_LOCATION_TASK);
      }
    } catch {
      // Safe no-op
    }
  }
}

export const courierGpsTracker = new CourierGpsTrackerController();
