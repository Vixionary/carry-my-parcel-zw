import {
  DEFAULT_MATCHING_WEIGHTS,
  TripStatus,
  VerificationStatus,
  type GeoPoint,
  type MatchingWeights,
} from '@cmp/types';
import {
  estimateRoadDistanceKm,
  projectPointOntoRoute,
  sequenceMultiParcelJourney,
  type MultiParcelSequenceResult,
  type ParcelStopLeg,
} from './geo';

export interface MatchableTrip {
  id: string;
  travellerId: string;
  travellerVerificationStatus: VerificationStatus;
  vehicleVerificationStatus: VerificationStatus;
  status: TripStatus;
  waypoints: GeoPoint[];
  departureTime: Date;
  estimatedArrivalTime: Date;
  maxWeightKg: number;
  maxVolumeCm3: number;
  acceptedCategoryIds: string[];
  maxAggregateDetourKm: number;
  existingAcceptedParcels: ParcelStopLeg[];
}

export interface MatchableParcel {
  id: string;
  senderId: string;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  weightKg: number;
  volumeCm3: number;
  categoryId: string;
  preferredDeliveryDate: Date;
  isProhibited?: boolean;
}

export interface MatchEvaluationResult {
  compatible: boolean;
  rejectionReason?: string;
  tripId: string;
  parcelId: string;
  totalScore: number; // 0 to 100
  breakdown: {
    routeCompatibility: number;
    detourScore: number;
    timeCompatibility: number;
    capacityAvailability: number;
    categoryCompatibility: number;
  };
  parcelDistanceKm: number;
  incrementalDetourKm: number;
  aggregateDetourKm: number;
  estimatedAdditionalMinutes: number;
  sequenceResult?: MultiParcelSequenceResult;
}

/**
 * Evaluates a single (parcel, trip) pair using hard constraints first,
 * then configurable weighted scoring (default: 35/25/15/15/10%).
 */
export function evaluateParcelTripMatch(
  parcel: MatchableParcel,
  trip: MatchableTrip,
  weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS,
): MatchEvaluationResult {
  const reject = (rejectionReason: string): MatchEvaluationResult => ({
    compatible: false,
    rejectionReason,
    tripId: trip.id,
    parcelId: parcel.id,
    totalScore: 0,
    breakdown: {
      routeCompatibility: 0,
      detourScore: 0,
      timeCompatibility: 0,
      capacityAvailability: 0,
      categoryCompatibility: 0,
    },
    parcelDistanceKm: estimateRoadDistanceKm(parcel.pickup, parcel.dropoff),
    incrementalDetourKm: 0,
    aggregateDetourKm: 0,
    estimatedAdditionalMinutes: 0,
  });

  // Hard constraint 1: Safety & prohibited items
  if (parcel.isProhibited) {
    return reject('Parcel is flagged under prohibited/restricted goods policy.');
  }

  // Hard constraint 2: Self-booking prevention
  if (parcel.senderId === trip.travellerId) {
    return reject('A user cannot match their own parcel to their own journey.');
  }

  // Hard constraint 3: Traveller & vehicle verification and trip availability
  if (trip.travellerVerificationStatus !== VerificationStatus.APPROVED) {
    return reject('Traveller identity is not verified.');
  }
  if (trip.vehicleVerificationStatus !== VerificationStatus.APPROVED) {
    return reject('Vehicle is not verified.');
  }
  if (trip.status !== TripStatus.PUBLISHED && trip.status !== TripStatus.IN_PROGRESS) {
    return reject(`Trip status ${trip.status} is not accepting bookings.`);
  }

  // Hard constraint 4: Accepted parcel category
  if (
    trip.acceptedCategoryIds.length > 0 &&
    !trip.acceptedCategoryIds.includes(parcel.categoryId)
  ) {
    return reject('Traveller does not accept this parcel category.');
  }

  // Hard constraint 5: Date/time feasibility (cannot match trips departing more than 48h after preferred date)
  const diffHours =
    (trip.departureTime.getTime() - parcel.preferredDeliveryDate.getTime()) / (1000 * 60 * 60);
  if (diffHours > 48) {
    return reject('Journey departs too late for the preferred delivery date.');
  }
  if (trip.departureTime.getTime() < Date.now() - 12 * 60 * 60 * 1000 && trip.status === TripStatus.PUBLISHED) {
    return reject('Journey departure time has already passed.');
  }

  // Hard constraint 6: Route ordering, aggregate detour & segment capacity with existing accepted parcels
  const baselineSequence = sequenceMultiParcelJourney({
    baseWaypoints: trip.waypoints,
    parcels: trip.existingAcceptedParcels,
    maxWeightKg: trip.maxWeightKg,
    maxVolumeCm3: trip.maxVolumeCm3,
    maxAggregateDetourKm: trip.maxAggregateDetourKm,
  });

  const candidateParcelLeg: ParcelStopLeg = {
    parcelId: parcel.id,
    pickup: parcel.pickup,
    dropoff: parcel.dropoff,
    weightKg: parcel.weightKg,
    volumeCm3: parcel.volumeCm3,
  };

  const withCandidateSequence = sequenceMultiParcelJourney({
    baseWaypoints: trip.waypoints,
    parcels: [...trip.existingAcceptedParcels, candidateParcelLeg],
    maxWeightKg: trip.maxWeightKg,
    maxVolumeCm3: trip.maxVolumeCm3,
    maxAggregateDetourKm: trip.maxAggregateDetourKm,
  });

  if (!withCandidateSequence.feasible) {
    return reject(withCandidateSequence.reason || 'Route or capacity constraints not satisfied.');
  }

  // Soft Ranking Calculation (0..100 per dimension)
  const pickupProj = projectPointOntoRoute(parcel.pickup, trip.waypoints);
  const dropoffProj = projectPointOntoRoute(parcel.dropoff, trip.waypoints);
  const avgCorridorOffsetKm = (pickupProj.distanceFromRouteKm + dropoffProj.distanceFromRouteKm) / 2;

  // 1. Route compatibility (35%): proximity to corridor + directional alignment
  const routeCompatibility = Math.max(0, Math.min(100, 100 - avgCorridorOffsetKm * 2.5));

  // 2. Pickup & destination detour score (25%)
  const incrementalDetourKm = Number(
    Math.max(
      0,
      withCandidateSequence.totalSequencedDistanceKm - baselineSequence.totalSequencedDistanceKm,
    ).toFixed(2),
  );
  const detourRatio = trip.maxAggregateDetourKm > 0
    ? withCandidateSequence.aggregateDetourKm / trip.maxAggregateDetourKm
    : 0;
  const detourScore = Math.max(0, Math.min(100, 100 * (1 - detourRatio * 0.85)));

  // 3. Date & time compatibility (15%): closer to preferred date scores higher
  const absHoursDelta = Math.abs(diffHours);
  const timeCompatibility = Math.max(0, Math.min(100, 100 - (absHoursDelta / 48) * 80));

  // 4. Available capacity margin (15%): comfortable headroom scores higher
  const weightUtilization = withCandidateSequence.peakWeightKg / Math.max(0.1, trip.maxWeightKg);
  const volumeUtilization = withCandidateSequence.peakVolumeCm3 / Math.max(1, trip.maxVolumeCm3);
  const peakUtilization = Math.max(weightUtilization, volumeUtilization);
  const capacityAvailability = Math.max(0, Math.min(100, (1 - peakUtilization * 0.7) * 100));

  // 5. Category compatibility (10%): explicit match scores 100, open-all scores 85
  const categoryCompatibility = trip.acceptedCategoryIds.includes(parcel.categoryId) ? 100 : 85;

  const weightSum =
    weights.routeCompatibility +
    weights.detourScore +
    weights.timeCompatibility +
    weights.capacityAvailability +
    weights.categoryCompatibility;

  const normalizedTotal =
    (routeCompatibility * weights.routeCompatibility +
      detourScore * weights.detourScore +
      timeCompatibility * weights.timeCompatibility +
      capacityAvailability * weights.capacityAvailability +
      categoryCompatibility * weights.categoryCompatibility) /
    (weightSum || 1);

  return {
    compatible: true,
    tripId: trip.id,
    parcelId: parcel.id,
    totalScore: Number(normalizedTotal.toFixed(2)),
    breakdown: {
      routeCompatibility: Number(routeCompatibility.toFixed(2)),
      detourScore: Number(detourScore.toFixed(2)),
      timeCompatibility: Number(timeCompatibility.toFixed(2)),
      capacityAvailability: Number(capacityAvailability.toFixed(2)),
      categoryCompatibility: Number(categoryCompatibility.toFixed(2)),
    },
    parcelDistanceKm: estimateRoadDistanceKm(parcel.pickup, parcel.dropoff),
    incrementalDetourKm,
    aggregateDetourKm: withCandidateSequence.aggregateDetourKm,
    estimatedAdditionalMinutes: Math.max(
      0,
      withCandidateSequence.aggregateDetourMinutes - baselineSequence.aggregateDetourMinutes,
    ),
    sequenceResult: withCandidateSequence,
  };
}

/**
 * Ranks all compatible journeys for a parcel in descending order of match score.
 */
export function rankTripsForParcel(
  parcel: MatchableParcel,
  trips: MatchableTrip[],
  weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS,
): MatchEvaluationResult[] {
  return trips
    .map((trip) => evaluateParcelTripMatch(parcel, trip, weights))
    .filter((res) => res.compatible)
    .sort((a, b) => b.totalScore - a.totalScore);
}

/**
 * Ranks all compatible open parcels for a published journey.
 */
export function rankParcelsForTrip(
  trip: MatchableTrip,
  parcels: MatchableParcel[],
  weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS,
): MatchEvaluationResult[] {
  return parcels
    .map((parcel) => evaluateParcelTripMatch(parcel, trip, weights))
    .filter((res) => res.compatible)
    .sort((a, b) => b.totalScore - a.totalScore);
}
