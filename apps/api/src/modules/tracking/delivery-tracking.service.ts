import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import {
  BookingStatus,
  CustomerTrackingState,
  PlatformRole,
  TrackingConnectionStatus,
  TrackingSessionStatus,
  type AdminActiveDeliveryTrackingItem,
  type DeliveryTrackingSnapshot,
  type GeoPoint,
  type LiveGpsUpdatePayload,
} from '@cmp/types';
import {
  computeTrackingConnectionStatus,
  estimateRemainingEta,
  resolveCustomerTrackingState,
  shouldRecalculateTrackingRoute,
  validateCourierGpsSample,
  type GpsValidationInput,
} from '@cmp/shared';
import {
  MarketplaceStoreService,
  type DeliveryLocationHistoryEntity,
  type DeliveryTrackingSessionEntity,
} from '../../database/store.service';
import { RoutingService } from '../locations/routing.provider';
import { FirebaseRealtimeService } from './firebase-realtime.service';
import { TrackingOutboxService } from './tracking-outbox.service';
import { TrackingGateway } from './tracking.gateway';

const STARTABLE_BOOKING_STATUSES = new Set<BookingStatus>([
  BookingStatus.PAYMENT_CONFIRMED,
  BookingStatus.PICKUP_CONFIRMED,
  BookingStatus.IN_TRANSIT,
  BookingStatus.ARRIVED,
]);

const TERMINAL_BOOKING_STATUSES = new Set<BookingStatus>([
  BookingStatus.DELIVERED,
  BookingStatus.COMPLETED,
  BookingStatus.CANCELLED,
  BookingStatus.REJECTED,
  BookingStatus.EXPIRED,
  BookingStatus.REFUNDED,
]);

@Injectable()
export class DeliveryTrackingService {
  private readonly retentionDays = Number(process.env.GPS_HISTORY_RETENTION_DAYS || 90);

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly routing: RoutingService,
    private readonly firebase: FirebaseRealtimeService,
    private readonly outbox: TrackingOutboxService,
    private readonly gateway: TrackingGateway,
  ) {}

  private isAdminRoles(roles: PlatformRole[]): boolean {
    return roles.some((r) =>
      [
        PlatformRole.SUPER_ADMIN,
        PlatformRole.OPS_ADMIN,
        PlatformRole.SUPPORT_ADMIN,
        PlatformRole.COMPLIANCE_ADMIN,
      ].includes(r),
    );
  }

  private getActiveSession(deliveryId: string): DeliveryTrackingSessionEntity | undefined {
    return Array.from(this.store.trackingSessions.values()).find(
      (s) => s.bookingId === deliveryId && s.status === TrackingSessionStatus.ACTIVE,
    );
  }

  private getLatestSession(deliveryId: string): DeliveryTrackingSessionEntity | undefined {
    const sessions = Array.from(this.store.trackingSessions.values())
      .filter((s) => s.bookingId === deliveryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return sessions[0];
  }

  private getLastLocationForSession(sessionId: string): DeliveryLocationHistoryEntity | undefined {
    for (let i = this.store.locationHistory.length - 1; i >= 0; i--) {
      const h = this.store.locationHistory[i];
      if (h.trackingSessionId === sessionId) return h;
    }
    return undefined;
  }

  private assertCanReadDelivery(deliveryId: string, userId: string, roles: PlatformRole[]) {
    const booking = this.store.bookings.get(deliveryId);
    if (!booking) throw new NotFoundException({ code: 'DELIVERY_NOT_FOUND', message: 'Delivery not found.' });

    const isAdmin = this.isAdminRoles(roles);
    if (!isAdmin && booking.senderId !== userId && booking.travellerId !== userId) {
      throw new ForbiddenException({
        code: 'TRACKING_ACCESS_DENIED',
        message: 'You are not authorised to view tracking for this delivery.',
      });
    }
    return booking;
  }

  async startTrackingSession(deliveryId: string, courierId: string) {
    const booking = this.store.bookings.get(deliveryId);
    if (!booking) throw new NotFoundException({ code: 'DELIVERY_NOT_FOUND', message: 'Delivery not found.' });
    if (booking.travellerId !== courierId) {
      throw new ForbiddenException({
        code: 'COURIER_NOT_ASSIGNED',
        message: 'Only the assigned courier can start live tracking for this delivery.',
      });
    }
    if (!STARTABLE_BOOKING_STATUSES.has(booking.status)) {
      throw new BadRequestException({
        code: 'DELIVERY_NOT_TRACKABLE',
        message: `Cannot start live GPS tracking while delivery is in status ${booking.status}.`,
      });
    }

    // Prevent multiple simultaneous active tracking sessions for one delivery
    const existingActive = this.getActiveSession(deliveryId);
    if (existingActive) {
      throw new ConflictException({
        code: 'TRACKING_SESSION_ALREADY_ACTIVE',
        message: 'An active tracking session already exists for this delivery.',
        details: { sessionId: existingActive.id },
      });
    }

    const nowIso = new Date().toISOString();
    const session: DeliveryTrackingSessionEntity = {
      id: crypto.randomUUID(),
      bookingId: deliveryId,
      courierId,
      startedAt: nowIso,
      endedAt: null,
      lastSeenAt: null,
      lastSequence: 0,
      status: TrackingSessionStatus.ACTIVE,
      createdAt: nowIso,
    };

    this.store.trackingSessions.set(session.id, session);
    this.store.trackingEvents.push({
      id: crypto.randomUUID(),
      bookingId: deliveryId,
      tripId: booking.tripId,
      eventType: 'SESSION_STARTED',
      description: 'Courier started live GPS tracking session.',
      metadata: { sessionId: session.id, courierId },
      recordedAt: nowIso,
    });

    this.store.recordAudit({
      actorId: courierId,
      action: 'TRACKING_SESSION_STARTED',
      entityType: 'DeliveryTrackingSession',
      entityId: session.id,
      afterJson: { deliveryId, courierId },
    });

    await this.outbox.enqueueAndDispatch(deliveryId, 'SYNC_ACCESS', {
      courierUid: courierId,
      customerUid: booking.senderId,
      senderUid: booking.senderId,
      sessionId: session.id,
      status: TrackingSessionStatus.ACTIVE,
      updatedAt: Date.now(),
    });

    return {
      session,
      firebasePath: `liveTracking/${deliveryId}`,
      firebaseAccessPath: `trackingAccess/${deliveryId}`,
      firebaseConfigured: this.firebase.isConfigured,
      targetUpdateIntervalMs: 5000,
    };
  }

  async stopTrackingSession(
    deliveryId: string,
    actorId: string,
    actorRoles: PlatformRole[],
    reason = 'Tracking session stopped',
  ) {
    const booking = this.store.bookings.get(deliveryId);
    if (!booking) throw new NotFoundException({ code: 'DELIVERY_NOT_FOUND', message: 'Delivery not found.' });

    const isAdmin = this.isAdminRoles(actorRoles);
    if (!isAdmin && booking.travellerId !== actorId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_TRACKING_STOP',
        message: 'Only the assigned courier or an administrator can stop tracking.',
      });
    }

    const active = this.getActiveSession(deliveryId);
    if (!active) {
      return { stopped: false, message: 'No active tracking session for this delivery.' };
    }

    return this.terminateSessionInternal(active, actorId, TrackingSessionStatus.ENDED, reason);
  }

  /**
   * Automatically terminates active tracking when a booking reaches DELIVERED/COMPLETED/CANCELLED.
   */
  async autoTerminateOnBookingTerminalStatus(
    deliveryId: string,
    actorId: string | undefined,
    newStatus: BookingStatus,
  ): Promise<void> {
    if (!TERMINAL_BOOKING_STATUSES.has(newStatus)) return;
    const active = this.getActiveSession(deliveryId);
    if (!active) return;

    await this.terminateSessionInternal(
      active,
      actorId,
      TrackingSessionStatus.TERMINATED,
      `Automatically stopped on booking status ${newStatus}`,
    );
  }

  private async terminateSessionInternal(
    session: DeliveryTrackingSessionEntity,
    actorId: string | undefined,
    finalStatus: TrackingSessionStatus,
    reason: string,
  ) {
    const nowIso = new Date().toISOString();
    session.status = finalStatus;
    session.endedAt = nowIso;

    this.store.trackingEvents.push({
      id: crypto.randomUUID(),
      bookingId: session.bookingId,
      eventType: 'SESSION_STOPPED',
      description: reason,
      metadata: { sessionId: session.id, status: finalStatus },
      recordedAt: nowIso,
    });

    this.store.recordAudit({
      actorId,
      action: 'TRACKING_SESSION_STOPPED',
      entityType: 'DeliveryTrackingSession',
      entityId: session.id,
      afterJson: { deliveryId: session.bookingId, status: finalStatus, reason },
    });

    await this.outbox.enqueueAndDispatch(session.bookingId, 'STOP_SESSION', {
      sessionId: session.id,
      status: finalStatus,
    });

    this.gateway.broadcastBookingUpdate(session.bookingId, {
      event: 'tracking:session_stopped',
      sessionId: session.id,
      status: finalStatus,
    });

    return { stopped: true, session };
  }

  /**
   * Server-side validated GPS update ingestion (also used for offline queued flush).
   */
  async ingestLocationUpdate(
    deliveryId: string,
    courierId: string,
    input: GpsValidationInput & { sessionId: string },
  ) {
    const booking = this.store.bookings.get(deliveryId);
    if (!booking) throw new NotFoundException({ code: 'DELIVERY_NOT_FOUND', message: 'Delivery not found.' });
    if (booking.travellerId !== courierId) {
      throw new ForbiddenException({
        code: 'COURIER_NOT_ASSIGNED',
        message: 'Only the assigned courier can publish GPS updates.',
      });
    }
    if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
      throw new BadRequestException({
        code: 'DELIVERY_ALREADY_TERMINATED',
        message: 'Tracking updates are rejected after delivery completion or cancellation.',
      });
    }

    const session = this.store.trackingSessions.get(input.sessionId);
    if (!session || session.bookingId !== deliveryId || session.courierId !== courierId) {
      throw new ForbiddenException({
        code: 'INVALID_TRACKING_SESSION',
        message: 'Tracking session ID does not match this delivery and courier.',
      });
    }
    if (session.status !== TrackingSessionStatus.ACTIVE) {
      throw new BadRequestException({
        code: 'TRACKING_SESSION_NOT_ACTIVE',
        message: `Tracking session is ${session.status} and no longer accepts updates.`,
      });
    }

    const prev = this.getLastLocationForSession(session.id);
    const validation = validateCourierGpsSample(
      input,
      prev
        ? {
            latitude: prev.latitude,
            longitude: prev.longitude,
            timestamp: prev.timestampMs,
            sequence: prev.sequence,
          }
        : null,
    );

    if (!validation.valid) {
      throw new BadRequestException({
        code: validation.code || 'INVALID_GPS_UPDATE',
        message: validation.reason || 'GPS update rejected.',
      });
    }

    const recordedIso = new Date(input.timestamp).toISOString();
    const historyRow: DeliveryLocationHistoryEntity = {
      id: crypto.randomUUID(),
      trackingSessionId: session.id,
      bookingId: deliveryId,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy,
      speed: input.speed ?? null,
      heading: input.heading ?? null,
      sequence: input.sequence,
      recordedAt: recordedIso,
      timestampMs: input.timestamp,
    };

    this.store.locationHistory.push(historyRow);
    session.lastSequence = input.sequence;
    session.lastSeenAt = recordedIso;

    const parcel = this.store.parcels.get(booking.parcelId);
    const dest = parcel?.dropoff;
    const eta = dest
      ? estimateRemainingEta({ lat: input.latitude, lng: input.longitude }, dest, input.speed)
      : null;

    const trackingState = resolveCustomerTrackingState({
      bookingStatus: booking.status,
      hasActiveSession: true,
      remainingDistanceKm: eta?.remainingDistanceKm ?? null,
    });

    const livePayload: LiveGpsUpdatePayload = {
      deliveryId,
      courierId,
      sessionId: session.id,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy,
      speed: input.speed ?? null,
      heading: input.heading ?? null,
      timestamp: input.timestamp,
      sequence: input.sequence,
      status: trackingState,
    };

    await this.outbox.enqueueAndDispatch(
      deliveryId,
      'SYNC_LIVE_POINT',
      livePayload as unknown as Record<string, unknown>,
    );

    this.gateway.broadcastLocationUpdate(deliveryId, {
      lat: input.latitude,
      lng: input.longitude,
      recordedAt: recordedIso,
    });

    return {
      accepted: true,
      point: livePayload,
      remainingDistanceKm: eta?.remainingDistanceKm ?? null,
      etaMinutes: eta?.etaMinutes ?? null,
    };
  }

  /**
   * Synchronises buffered offline GPS updates in ascending sequence order when connectivity returns.
   */
  async ingestOfflineBatch(
    deliveryId: string,
    courierId: string,
    sessionId: string,
    points: GpsValidationInput[],
  ) {
    const sorted = [...points].sort((a, b) => a.sequence - b.sequence);
    const accepted: number[] = [];
    const rejected: Array<{ sequence: number; code: string; message: string }> = [];

    for (const pt of sorted) {
      try {
        await this.ingestLocationUpdate(deliveryId, courierId, { ...pt, sessionId });
        accepted.push(pt.sequence);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Rejected';
        rejected.push({ sequence: pt.sequence, code: 'BATCH_POINT_REJECTED', message: msg });
      }
    }

    return {
      totalReceived: points.length,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      acceptedSequences: accepted,
      rejected,
    };
  }

  getDeliveryTracking(deliveryId: string, userId: string, roles: PlatformRole[]): DeliveryTrackingSnapshot {
    const booking = this.assertCanReadDelivery(deliveryId, userId, roles);
    return this.buildSnapshot(booking.id);
  }

  private buildSnapshot(deliveryId: string): DeliveryTrackingSnapshot {
    const booking = this.store.bookings.get(deliveryId)!;
    const parcel = this.store.parcels.get(booking.parcelId)!;
    const trip = this.store.trips.get(booking.tripId);
    const courier = this.store.users.get(booking.travellerId);
    const vehicle = trip ? this.store.vehicles.get(trip.vehicleId) : undefined;

    const activeSession = this.getActiveSession(deliveryId);
    const latestSession = activeSession ?? this.getLatestSession(deliveryId);
    const lastHist = latestSession ? this.getLastLocationForSession(latestSession.id) : undefined;
    const isTerminal = TERMINAL_BOOKING_STATUSES.has(booking.status);

    // Privacy gate: do not expose live courier GPS once delivered/cancelled
    const liveAllowed = Boolean(activeSession) && !isTerminal;
    const lastTs = liveAllowed && lastHist ? lastHist.timestampMs : null;
    const freshness = computeTrackingConnectionStatus(lastTs);

    const currentOrigin: GeoPoint | null =
      liveAllowed && lastHist ? { lat: lastHist.latitude, lng: lastHist.longitude } : null;

    const targetDest =
      booking.status === BookingStatus.PAYMENT_CONFIRMED ? parcel.pickup : parcel.dropoff;

    const eta = currentOrigin
      ? estimateRemainingEta(currentOrigin, targetDest, lastHist?.speed)
      : null;

    const trackingState = resolveCustomerTrackingState({
      bookingStatus: booking.status,
      hasActiveSession: Boolean(activeSession),
      remainingDistanceKm: eta?.remainingDistanceKm ?? null,
    });

    const currentLocation: LiveGpsUpdatePayload | null =
      liveAllowed && lastHist && activeSession
        ? {
            deliveryId,
            courierId: booking.travellerId,
            sessionId: activeSession.id,
            latitude: lastHist.latitude,
            longitude: lastHist.longitude,
            accuracy: lastHist.accuracy,
            speed: lastHist.speed,
            heading: lastHist.heading,
            timestamp: lastHist.timestampMs,
            sequence: lastHist.sequence,
            status: trackingState,
          }
        : null;

    return {
      deliveryId,
      bookingRef: booking.bookingRef,
      bookingStatus: booking.status,
      trackingState,
      connectionStatus: liveAllowed ? freshness.status : TrackingConnectionStatus.UNAVAILABLE,
      firebasePath: `liveTracking/${deliveryId}`,
      firebaseConfigured: this.firebase.isConfigured,
      session: latestSession
        ? {
            id: latestSession.id,
            status: latestSession.status,
            startedAt: latestSession.startedAt,
            endedAt: latestSession.endedAt,
            lastSeenAt: latestSession.lastSeenAt,
            lastSequence: latestSession.lastSequence,
          }
        : null,
      courier: {
        id: booking.travellerId,
        fullName: courier ? `${courier.firstName} ${courier.lastName}` : 'Verified Courier',
        avatarUrl: courier?.avatarUrl ?? null,
        ratingAvg: courier?.ratingAvg ?? 0,
        vehicleSummary: vehicle
          ? `${vehicle.year} ${vehicle.make} ${vehicle.model} (${vehicle.color})`
          : null,
        canContactInApp: !isTerminal,
      },
      pickup: parcel.pickup,
      destination: parcel.dropoff,
      currentLocation,
      remainingDistanceKm: eta?.remainingDistanceKm ?? null,
      etaMinutes: eta?.etaMinutes ?? null,
      lastUpdatedAt: lastHist ? lastHist.recordedAt : null,
    };
  }

  /**
   * Computes delivery route using Google Routes API v2 (when GOOGLE_ROUTES_API_KEY / GOOGLE_MAPS_API_KEY
   * is configured) with automatic fallback, throttled via 60s / 250m deviation cache.
   */
  async getDeliveryRoute(deliveryId: string, userId: string, roles: PlatformRole[]) {
    const booking = this.assertCanReadDelivery(deliveryId, userId, roles);
    const parcel = this.store.parcels.get(booking.parcelId)!;
    const activeSession = this.getActiveSession(deliveryId);
    const lastHist = activeSession ? this.getLastLocationForSession(activeSession.id) : undefined;

    const currentOrigin: GeoPoint = lastHist
      ? { lat: lastHist.latitude, lng: lastHist.longitude, label: 'Courier Live Position' }
      : parcel.pickup;
    const targetDest: GeoPoint =
      booking.status === BookingStatus.PAYMENT_CONFIRMED ? parcel.pickup : parcel.dropoff;

    const cached = this.store.routeCache.get(deliveryId);
    const needsRecalc = shouldRecalculateTrackingRoute({
      lastCalculatedAtMs: cached?.calculatedAtMs ?? null,
      lastOrigin: cached?.origin ?? null,
      currentPosition: currentOrigin,
    });

    if (cached && !needsRecalc) {
      return { ...cached, fromCache: true };
    }

    const googleKey = process.env.GOOGLE_ROUTES_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (googleKey) {
      try {
        const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleKey,
            'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: currentOrigin.lat, longitude: currentOrigin.lng } } },
            destination: { location: { latLng: { latitude: targetDest.lat, longitude: targetDest.lng } } },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
          }),
          signal: AbortSignal.timeout(5000),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            routes?: Array<{ distanceMeters?: number; duration?: string }>;
          };
          if (data.routes?.[0]?.distanceMeters) {
            const distKm = Number((data.routes[0].distanceMeters / 1000).toFixed(2));
            const durationSec = parseInt(String(data.routes[0].duration || '0').replace('s', ''), 10) || 60;
            const entry = {
              deliveryId,
              origin: currentOrigin,
              destination: targetDest,
              distanceKm: distKm,
              durationMinutes: Math.max(1, Math.round(durationSec / 60)),
              polyline: [currentOrigin, targetDest],
              providerUsed: 'google-routes' as const,
              calculatedAtMs: Date.now(),
            };
            this.store.routeCache.set(deliveryId, entry);
            return { ...entry, fromCache: false };
          }
        }
      } catch {
        // Fallback cleanly below
      }
    }

    const computed = await this.routing.computeRoute([currentOrigin, targetDest]);
    const entry = {
      deliveryId,
      origin: currentOrigin,
      destination: targetDest,
      distanceKm: computed.distanceKm,
      durationMinutes: Math.max(1, computed.durationMinutes),
      polyline: [currentOrigin, targetDest],
      providerUsed: computed.providerUsed === 'mapbox' ? ('mapbox' as const) : ('fallback' as const),
      calculatedAtMs: Date.now(),
    };
    this.store.routeCache.set(deliveryId, entry);
    return { ...entry, fromCache: false };
  }

  getDeliveryHistory(deliveryId: string, userId: string, roles: PlatformRole[]) {
    this.assertCanReadDelivery(deliveryId, userId, roles);
    const retentionCutoff = Date.now() - this.retentionDays * 24 * 60 * 60 * 1000;

    const sessions = Array.from(this.store.trackingSessions.values())
      .filter((s) => s.bookingId === deliveryId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const points = this.store.locationHistory
      .filter((h) => h.bookingId === deliveryId && h.timestampMs >= retentionCutoff)
      .sort((a, b) => a.sequence - b.sequence);

    const events = this.store.trackingEvents.filter((e) => e.bookingId === deliveryId);

    return {
      deliveryId,
      retentionDays: this.retentionDays,
      sessions,
      locationHistoryCount: points.length,
      locationHistory: points,
      events,
    };
  }

  /**
   * Administrator fleet overview: all active deliveries with live GPS, freshness, and filters.
   */
  listAdminActiveDeliveries(filters: {
    courierId?: string;
    status?: string;
    date?: string;
  }): {
    totalActive: number;
    staleCount: number;
    deliveries: AdminActiveDeliveryTrackingItem[];
  } {
    const now = Date.now();
    const activeBookings = Array.from(this.store.bookings.values()).filter((b) =>
      STARTABLE_BOOKING_STATUSES.has(b.status),
    );

    const items: AdminActiveDeliveryTrackingItem[] = [];

    for (const b of activeBookings) {
      if (filters.courierId && b.travellerId !== filters.courierId) continue;
      if (filters.status && b.status !== filters.status) continue;
      if (filters.date && !b.createdAt.startsWith(filters.date)) continue;

      const snap = this.buildSnapshot(b.id);
      const sender = this.store.users.get(b.senderId);
      const parcel = this.store.parcels.get(b.parcelId);
      const age = snap.currentLocation
        ? Math.max(0, Math.floor((now - snap.currentLocation.timestamp) / 1000))
        : null;
      const isStale =
        snap.connectionStatus === TrackingConnectionStatus.UNSTABLE ||
        snap.connectionStatus === TrackingConnectionStatus.UNAVAILABLE;

      items.push({
        ...snap,
        senderName: sender ? `${sender.firstName} ${sender.lastName}` : 'Sender',
        parcelTitle: parcel?.title ?? 'Parcel',
        isStale,
        secondsSinceLastUpdate: age,
        createdAt: b.createdAt,
      });
    }

    return {
      totalActive: items.length,
      staleCount: items.filter((i) => i.isStale).length,
      deliveries: items,
    };
  }
}
