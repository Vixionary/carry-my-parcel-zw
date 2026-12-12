import {
  BookingStatus,
  CustomerTrackingState,
  TrackingConnectionStatus,
  type GeoPoint,
} from '@cmp/types';
import { estimateRoadDistanceKm, haversineDistanceKm } from './geo';

/**
 * Calculates live tracking connection freshness strictly per specification:
 * - LIVE: <= 10s
 * - DELAYED: 11..20s
 * - UNSTABLE: 21..60s
 * - UNAVAILABLE: > 60s or missing timestamp
 */
export function computeTrackingConnectionStatus(
  lastUpdateTimestampMs: number | null | undefined,
  nowMs = Date.now(),
): { status: TrackingConnectionStatus; ageSeconds: number | null } {
  if (!lastUpdateTimestampMs || !Number.isFinite(lastUpdateTimestampMs)) {
    return { status: TrackingConnectionStatus.UNAVAILABLE, ageSeconds: null };
  }
  const ageSeconds = Math.max(0, Math.floor((nowMs - lastUpdateTimestampMs) / 1000));
  if (ageSeconds <= 10) return { status: TrackingConnectionStatus.LIVE, ageSeconds };
  if (ageSeconds <= 20) return { status: TrackingConnectionStatus.DELAYED, ageSeconds };
  if (ageSeconds <= 60) return { status: TrackingConnectionStatus.UNSTABLE, ageSeconds };
  return { status: TrackingConnectionStatus.UNAVAILABLE, ageSeconds };
}

/**
 * Maps internal 18-state BookingStatus + tracking session & proximity into
 * the 9 customer-facing tracking states.
 */
export function resolveCustomerTrackingState(params: {
  bookingStatus: BookingStatus;
  hasActiveSession: boolean;
  remainingDistanceKm: number | null;
}): CustomerTrackingState {
  const { bookingStatus, hasActiveSession, remainingDistanceKm } = params;

  switch (bookingStatus) {
    case BookingStatus.REQUESTED:
    case BookingStatus.MATCHED:
      return CustomerTrackingState.WAITING_FOR_COURIER;
    case BookingStatus.ACCEPTED:
    case BookingStatus.PAYMENT_PENDING:
      return CustomerTrackingState.COURIER_ASSIGNED;
    case BookingStatus.PAYMENT_CONFIRMED:
      return hasActiveSession
        ? CustomerTrackingState.COURIER_HEADING_TO_PICKUP
        : CustomerTrackingState.COURIER_ASSIGNED;
    case BookingStatus.PICKUP_CONFIRMED:
      return CustomerTrackingState.PARCEL_COLLECTED;
    case BookingStatus.IN_TRANSIT:
      if (remainingDistanceKm !== null && remainingDistanceKm <= 5) {
        return CustomerTrackingState.APPROACHING_DESTINATION;
      }
      return CustomerTrackingState.PARCEL_IN_TRANSIT;
    case BookingStatus.ARRIVED:
      return CustomerTrackingState.APPROACHING_DESTINATION;
    case BookingStatus.DELIVERED:
    case BookingStatus.COMPLETED:
      return CustomerTrackingState.DELIVERED;
    case BookingStatus.CANCELLED:
    case BookingStatus.REJECTED:
    case BookingStatus.EXPIRED:
    case BookingStatus.REFUNDED:
      return CustomerTrackingState.CANCELLED;
    default:
      return CustomerTrackingState.TRACKING_UNAVAILABLE;
  }
}

export interface GpsValidationInput {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed?: number | null;
  heading?: number | null;
  timestamp: number;
  sequence: number;
}

export interface GpsValidationResult {
  valid: boolean;
  code?: string;
  reason?: string;
}

const MAX_ACCEPTABLE_ACCURACY_METERS = 250;
const MAX_FUTURE_DRIFT_MS = 60_000;
const MAX_STALE_AGE_MS = 24 * 60 * 60 * 1000; // Offline queue up to 24h allowed for history, rejected if older
const MAX_REALISTIC_SPEED_KMH = 220; // Guard against spoofed GPS teleport jumps

export function validateCourierGpsSample(
  sample: GpsValidationInput,
  previous?: {
    latitude: number;
    longitude: number;
    timestamp: number;
    sequence: number;
  } | null,
  nowMs = Date.now(),
): GpsValidationResult {
  if (
    !Number.isFinite(sample.latitude) ||
    !Number.isFinite(sample.longitude) ||
    sample.latitude < -90 ||
    sample.latitude > 90 ||
    sample.longitude < -180 ||
    sample.longitude > 180
  ) {
    return { valid: false, code: 'INVALID_COORDINATES', reason: 'Latitude or longitude is out of bounds.' };
  }

  if (!Number.isFinite(sample.accuracy) || sample.accuracy < 0) {
    return { valid: false, code: 'INVALID_ACCURACY', reason: 'GPS accuracy must be a non-negative number.' };
  }

  if (sample.accuracy > MAX_ACCEPTABLE_ACCURACY_METERS) {
    return {
      valid: false,
      code: 'LOW_GPS_ACCURACY',
      reason: `GPS accuracy (${sample.accuracy}m) exceeds ${MAX_ACCEPTABLE_ACCURACY_METERS}m threshold.`,
    };
  }

  if (!Number.isInteger(sample.sequence) || sample.sequence < 1) {
    return { valid: false, code: 'INVALID_SEQUENCE', reason: 'Sequence number must be a positive integer.' };
  }

  if (!Number.isFinite(sample.timestamp) || sample.timestamp > nowMs + MAX_FUTURE_DRIFT_MS) {
    return { valid: false, code: 'FUTURE_TIMESTAMP', reason: 'GPS timestamp cannot be in the future.' };
  }

  if (nowMs - sample.timestamp > MAX_STALE_AGE_MS) {
    return { valid: false, code: 'STALE_TIMESTAMP', reason: 'GPS sample is too old to be accepted.' };
  }

  if (previous) {
    if (sample.sequence <= previous.sequence) {
      return {
        valid: false,
        code: 'REPLAYED_OR_OUTDATED_SEQUENCE',
        reason: `Sequence ${sample.sequence} must be strictly greater than last sequence ${previous.sequence}.`,
      };
    }

    if (sample.timestamp < previous.timestamp) {
      return {
        valid: false,
        code: 'OUTDATED_TIMESTAMP',
        reason: 'GPS sample timestamp precedes the last recorded update.',
      };
    }

    const elapsedHours = (sample.timestamp - previous.timestamp) / (1000 * 60 * 60);
    if (elapsedHours > 0) {
      const distKm = haversineDistanceKm(
        { lat: previous.latitude, lng: previous.longitude },
        { lat: sample.latitude, lng: sample.longitude },
      );
      if (distKm > 1 && distKm / elapsedHours > MAX_REALISTIC_SPEED_KMH) {
        return {
          valid: false,
          code: 'IMPLAUSIBLE_GPS_JUMP',
          reason: `Detected unrealistic GPS jump (${distKm.toFixed(1)} km in ${(elapsedHours * 3600).toFixed(0)}s).`,
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Determines whether the route should be recalculated (throttled to avoid
 * calling Google Routes API on every 5-second GPS tick).
 */
export function shouldRecalculateTrackingRoute(params: {
  lastCalculatedAtMs: number | null;
  lastOrigin: GeoPoint | null;
  currentPosition: GeoPoint;
  minIntervalMs?: number;
  minDeviationKm?: number;
  nowMs?: number;
}): boolean {
  const {
    lastCalculatedAtMs,
    lastOrigin,
    currentPosition,
    minIntervalMs = 60_000,
    minDeviationKm = 0.25,
    nowMs = Date.now(),
  } = params;

  if (!lastCalculatedAtMs || !lastOrigin) return true;
  if (nowMs - lastCalculatedAtMs >= minIntervalMs) return true;
  const movedKm = haversineDistanceKm(lastOrigin, currentPosition);
  return movedKm >= minDeviationKm;
}

export function estimateRemainingEta(
  current: GeoPoint,
  destination: GeoPoint,
  speedMetersPerSec?: number | null,
): { remainingDistanceKm: number; etaMinutes: number } {
  const remainingDistanceKm = estimateRoadDistanceKm(current, destination);
  const effectiveSpeedKmh =
    speedMetersPerSec && speedMetersPerSec > 2.5
      ? Math.min(115, Math.max(25, speedMetersPerSec * 3.6))
      : 72;
  const etaMinutes = Math.max(1, Math.round((remainingDistanceKm / effectiveSpeedKmh) * 60));
  return { remainingDistanceKm, etaMinutes };
}
