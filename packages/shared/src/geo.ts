import type { GeoPoint } from '@cmp/types';

const EARTH_RADIUS_KM = 6371;
/** Zimbabwe inter-city highway road curvature factor when live routing provider is unavailable */
export const ROAD_DISTANCE_FACTOR = 1.18;
export const AVERAGE_HIGHWAY_SPEED_KMH = 80;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle distance in kilometers between two WGS84 points.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Estimated road distance in kilometers using fallback road factor.
 */
export function estimateRoadDistanceKm(a: GeoPoint, b: GeoPoint): number {
  return Number((haversineDistanceKm(a, b) * ROAD_DISTANCE_FACTOR).toFixed(2));
}

export function estimateDurationMinutes(distanceKm: number, speedKmh = AVERAGE_HIGHWAY_SPEED_KMH): number {
  if (distanceKm <= 0) return 0;
  return Math.round((distanceKm / speedKmh) * 60);
}

/**
 * Total road distance along an ordered list of waypoints.
 */
export function computePolylineDistanceKm(waypoints: GeoPoint[]): number {
  if (waypoints.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    total += estimateRoadDistanceKm(waypoints[i], waypoints[i + 1]);
  }
  return Number(total.toFixed(2));
}

export interface RouteProjection {
  /** Normalized progress along route from 0 (origin) to 1 (destination) */
  progress: number;
  /** Perpendicular/nearest distance from point to route polyline in km */
  distanceFromRouteKm: number;
  /** Cumulative distance along the route from origin to projected point in km */
  distanceAlongRouteKm: number;
  /** Segment index where the point projects closest */
  segmentIndex: number;
}

/**
 * Projects a GeoPoint onto an ordered polyline of GeoPoints.
 * Used both for directional ordering checks and corridor proximity scoring.
 */
export function projectPointOntoRoute(point: GeoPoint, route: GeoPoint[]): RouteProjection {
  if (route.length < 2) {
    const dist = route.length === 1 ? haversineDistanceKm(point, route[0]) : Infinity;
    return {
      progress: 0,
      distanceFromRouteKm: Number(dist.toFixed(2)),
      distanceAlongRouteKm: 0,
      segmentIndex: 0,
    };
  }

  let totalRouteStraightKm = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < route.length - 1; i++) {
    const len = haversineDistanceKm(route[i], route[i + 1]);
    segLengths.push(len);
    totalRouteStraightKm += len;
  }

  let bestDistKm = Infinity;
  let bestAlongKm = 0;
  let bestSegmentIndex = 0;
  let cumulativeKm = 0;

  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const segLen = segLengths[i];

    // Local tangent plane projection (accurate at regional scale)
    const cosLat = Math.cos(toRad((a.lat + b.lat) / 2));
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = point.lng * cosLat;
    const py = point.lat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    let t = 0;
    if (abLenSq > 0) {
      t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const projected: GeoPoint = {
      lat: a.lat + t * (b.lat - a.lat),
      lng: a.lng + t * (b.lng - a.lng),
    };
    const distKm = haversineDistanceKm(point, projected);

    if (distKm < bestDistKm) {
      bestDistKm = distKm;
      bestAlongKm = cumulativeKm + t * segLen;
      bestSegmentIndex = i;
    }

    cumulativeKm += segLen;
  }

  const progress = totalRouteStraightKm > 0 ? bestAlongKm / totalRouteStraightKm : 0;

  return {
    progress: Number(progress.toFixed(4)),
    distanceFromRouteKm: Number((bestDistKm * ROAD_DISTANCE_FACTOR).toFixed(2)),
    distanceAlongRouteKm: Number((bestAlongKm * ROAD_DISTANCE_FACTOR).toFixed(2)),
    segmentIndex: bestSegmentIndex,
  };
}

export interface ParcelStopLeg {
  parcelId: string;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  weightKg: number;
  volumeCm3: number;
}

export interface SequencedStop {
  sequenceOrder: number;
  kind: 'ORIGIN' | 'WAYPOINT' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';
  location: GeoPoint;
  parcelId?: string;
  progressAlongBaseRoute: number;
  cumulativeDistanceKm: number;
  etaMinutesFromDeparture: number;
  loadWeightKgAfterStop: number;
  loadVolumeCm3AfterStop: number;
}

export interface MultiParcelSequenceResult {
  feasible: boolean;
  reason?: string;
  stops: SequencedStop[];
  baseRouteDistanceKm: number;
  totalSequencedDistanceKm: number;
  aggregateDetourKm: number;
  aggregateDetourMinutes: number;
  peakWeightKg: number;
  peakVolumeCm3: number;
}

/**
 * Organizes the base journey plus multiple parcels (existing accepted + candidate)
 * into a feasible stop sequence along the journey direction, checking:
 * 1. Every parcel's pickup strictly precedes its dropoff along the route.
 * 2. Aggregate detour distance across ALL parcels does not exceed maxDetourKm.
 * 3. Segment-by-segment weight & volume never exceed vehicle capacity
 *    (capacity freed at an earlier dropoff is available for later pickups!).
 */
export function sequenceMultiParcelJourney(params: {
  baseWaypoints: GeoPoint[];
  parcels: ParcelStopLeg[];
  maxWeightKg: number;
  maxVolumeCm3: number;
  maxAggregateDetourKm?: number;
  maxPerStopCorridorKm?: number;
}): MultiParcelSequenceResult {
  const {
    baseWaypoints,
    parcels,
    maxWeightKg,
    maxVolumeCm3,
    maxAggregateDetourKm = 60,
    maxPerStopCorridorKm = 35,
  } = params;

  const baseRouteDistanceKm = computePolylineDistanceKm(baseWaypoints);
  if (baseWaypoints.length < 2) {
    return {
      feasible: false,
      reason: 'Journey must have at least an origin and destination.',
      stops: [],
      baseRouteDistanceKm: 0,
      totalSequencedDistanceKm: 0,
      aggregateDetourKm: 0,
      aggregateDetourMinutes: 0,
      peakWeightKg: 0,
      peakVolumeCm3: 0,
    };
  }

  interface CandidateStop {
    kind: 'ORIGIN' | 'WAYPOINT' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';
    location: GeoPoint;
    parcelId?: string;
    progress: number;
    weightDelta: number;
    volumeDelta: number;
    tieBreak: number;
  }

  const candidateStops: CandidateStop[] = [];

  // Base origin
  candidateStops.push({
    kind: 'ORIGIN',
    location: baseWaypoints[0],
    progress: 0,
    weightDelta: 0,
    volumeDelta: 0,
    tieBreak: 0,
  });

  // Intermediate declared waypoints
  for (let i = 1; i < baseWaypoints.length - 1; i++) {
    const proj = projectPointOntoRoute(baseWaypoints[i], baseWaypoints);
    candidateStops.push({
      kind: 'WAYPOINT',
      location: baseWaypoints[i],
      progress: proj.progress,
      weightDelta: 0,
      volumeDelta: 0,
      tieBreak: 1,
    });
  }

  // Base destination
  candidateStops.push({
    kind: 'DESTINATION',
    location: baseWaypoints[baseWaypoints.length - 1],
    progress: 1,
    weightDelta: 0,
    volumeDelta: 0,
    tieBreak: 4,
  });

  // Project and validate each parcel's pickup & dropoff ordering
  for (const parcel of parcels) {
    const pickupProj = projectPointOntoRoute(parcel.pickup, baseWaypoints);
    const dropoffProj = projectPointOntoRoute(parcel.dropoff, baseWaypoints);

    if (pickupProj.distanceFromRouteKm > maxPerStopCorridorKm) {
      return {
        feasible: false,
        reason: `Parcel ${parcel.parcelId} pickup is ${pickupProj.distanceFromRouteKm} km off route (max ${maxPerStopCorridorKm} km).`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: baseRouteDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg: 0,
        peakVolumeCm3: 0,
      };
    }

    if (dropoffProj.distanceFromRouteKm > maxPerStopCorridorKm) {
      return {
        feasible: false,
        reason: `Parcel ${parcel.parcelId} destination is ${dropoffProj.distanceFromRouteKm} km off route (max ${maxPerStopCorridorKm} km).`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: baseRouteDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg: 0,
        peakVolumeCm3: 0,
      };
    }

    // Enforce strict directional ordering: pickup MUST precede dropoff along the journey
    if (dropoffProj.progress <= pickupProj.progress + 0.005) {
      return {
        feasible: false,
        reason: `Parcel ${parcel.parcelId} direction is incompatible with journey direction (pickup progress ${pickupProj.progress} >= dropoff progress ${dropoffProj.progress}).`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: baseRouteDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg: 0,
        peakVolumeCm3: 0,
      };
    }

    candidateStops.push({
      kind: 'PICKUP',
      location: parcel.pickup,
      parcelId: parcel.parcelId,
      progress: pickupProj.progress,
      weightDelta: parcel.weightKg,
      volumeDelta: parcel.volumeCm3,
      tieBreak: 3, // Pickups after dropoffs at the same town free capacity first!
    });

    candidateStops.push({
      kind: 'DROPOFF',
      location: parcel.dropoff,
      parcelId: parcel.parcelId,
      progress: dropoffProj.progress,
      weightDelta: -parcel.weightKg,
      volumeDelta: -parcel.volumeCm3,
      tieBreak: 2, // Dropoffs before pickups at the same stop
    });
  }

  // Sort along journey progression (ORIGIN always first, DESTINATION always last)
  candidateStops.sort((a, b) => {
    if (a.kind === 'ORIGIN') return -1;
    if (b.kind === 'ORIGIN') return 1;
    if (a.kind === 'DESTINATION') return 1;
    if (b.kind === 'DESTINATION') return -1;
    if (Math.abs(a.progress - b.progress) > 0.001) {
      return a.progress - b.progress;
    }
    return a.tieBreak - b.tieBreak;
  });

  // Walk the sequence: verify pickup-before-dropoff, segment capacity, and aggregate detour
  let currentWeight = 0;
  let currentVolume = 0;
  let peakWeightKg = 0;
  let peakVolumeCm3 = 0;
  let cumulativeDistanceKm = 0;
  const pickedUp = new Set<string>();
  const stops: SequencedStop[] = [];

  for (let i = 0; i < candidateStops.length; i++) {
    const s = candidateStops[i];
    if (i > 0) {
      const legKm = estimateRoadDistanceKm(candidateStops[i - 1].location, s.location);
      cumulativeDistanceKm = Number((cumulativeDistanceKm + legKm).toFixed(2));
    }

    if (s.kind === 'PICKUP' && s.parcelId) {
      pickedUp.add(s.parcelId);
    }
    if (s.kind === 'DROPOFF' && s.parcelId && !pickedUp.has(s.parcelId)) {
      return {
        feasible: false,
        reason: `Invalid stop sequence: dropoff for parcel ${s.parcelId} appeared before pickup.`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: cumulativeDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg,
        peakVolumeCm3,
      };
    }

    currentWeight = Number(Math.max(0, currentWeight + s.weightDelta).toFixed(3));
    currentVolume = Math.max(0, Math.round(currentVolume + s.volumeDelta));

    if (currentWeight > maxWeightKg + 0.001) {
      return {
        feasible: false,
        reason: `Weight capacity exceeded at stop ${i + 1}: ${currentWeight} kg > ${maxWeightKg} kg.`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: cumulativeDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg: currentWeight,
        peakVolumeCm3: currentVolume,
      };
    }

    if (currentVolume > maxVolumeCm3) {
      return {
        feasible: false,
        reason: `Volume capacity exceeded at stop ${i + 1}: ${currentVolume} cm3 > ${maxVolumeCm3} cm3.`,
        stops: [],
        baseRouteDistanceKm,
        totalSequencedDistanceKm: cumulativeDistanceKm,
        aggregateDetourKm: 0,
        aggregateDetourMinutes: 0,
        peakWeightKg: currentWeight,
        peakVolumeCm3: currentVolume,
      };
    }

    peakWeightKg = Math.max(peakWeightKg, currentWeight);
    peakVolumeCm3 = Math.max(peakVolumeCm3, currentVolume);

    // Add 10 minutes dwell time per parcel handoff stop
    const handoffStopsSoFar = stops.filter((st) => st.kind === 'PICKUP' || st.kind === 'DROPOFF').length;
    const etaMinutes = estimateDurationMinutes(cumulativeDistanceKm) + handoffStopsSoFar * 10;

    stops.push({
      sequenceOrder: i + 1,
      kind: s.kind,
      location: s.location,
      parcelId: s.parcelId,
      progressAlongBaseRoute: s.progress,
      cumulativeDistanceKm,
      etaMinutesFromDeparture: etaMinutes,
      loadWeightKgAfterStop: currentWeight,
      loadVolumeCm3AfterStop: currentVolume,
    });
  }

  const aggregateDetourKm = Number(Math.max(0, cumulativeDistanceKm - baseRouteDistanceKm).toFixed(2));
  const aggregateDetourMinutes = estimateDurationMinutes(aggregateDetourKm);

  if (aggregateDetourKm > maxAggregateDetourKm) {
    return {
      feasible: false,
      reason: `Aggregate journey detour (${aggregateDetourKm} km) exceeds maximum allowed detour (${maxAggregateDetourKm} km).`,
      stops,
      baseRouteDistanceKm,
      totalSequencedDistanceKm: cumulativeDistanceKm,
      aggregateDetourKm,
      aggregateDetourMinutes,
      peakWeightKg,
      peakVolumeCm3,
    };
  }

  return {
    feasible: true,
    stops,
    baseRouteDistanceKm,
    totalSequencedDistanceKm: cumulativeDistanceKm,
    aggregateDetourKm,
    aggregateDetourMinutes,
    peakWeightKg,
    peakVolumeCm3,
  };
}
