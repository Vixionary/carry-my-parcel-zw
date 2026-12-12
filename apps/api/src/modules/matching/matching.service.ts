import { Injectable } from '@nestjs/common';
import { NotificationChannel, ParcelStatus, TripStatus } from '@cmp/types';
import {
  calculateSuggestedPrice,
  evaluateParcelTripMatch,
  rankParcelsForTrip,
  rankTripsForParcel,
  type MatchableParcel,
  type MatchableTrip,
} from '@cmp/shared';
import {
  MarketplaceStoreService,
  type ParcelEntity,
  type TripEntity,
} from '../../database/store.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';

@Injectable()
export class MatchingService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly notifications: NotificationDispatcherService,
  ) {}

  toMatchableTrip(trip: TripEntity): MatchableTrip {
    const traveller = this.store.users.get(trip.travellerId);
    const vehicle = this.store.vehicles.get(trip.vehicleId);
    const activeReservations = Array.from(this.store.capacityReservations.values()).filter(
      (r) => r.tripId === trip.id && r.status === 'COMMITTED',
    );

    return {
      id: trip.id,
      travellerId: trip.travellerId,
      travellerVerificationStatus: traveller?.travellerStatus ?? ('UNSUBMITTED' as never),
      vehicleVerificationStatus: vehicle?.verificationStatus ?? ('PENDING' as never),
      status: trip.status,
      waypoints: trip.waypoints,
      departureTime: new Date(trip.departureTime),
      estimatedArrivalTime: new Date(trip.estimatedArrivalTime),
      maxWeightKg: trip.availableWeightKg,
      maxVolumeCm3: trip.availableVolumeCm3,
      acceptedCategoryIds: trip.acceptedCategoryIds,
      maxAggregateDetourKm: trip.maxDetourKm,
      existingAcceptedParcels: activeReservations.map((r) => ({
        parcelId: r.parcelId,
        pickup: r.pickup,
        dropoff: r.dropoff,
        weightKg: r.reservedWeightKg,
        volumeCm3: r.reservedVolumeCm3,
      })),
    };
  }

  toMatchableParcel(parcel: ParcelEntity): MatchableParcel {
    return {
      id: parcel.id,
      senderId: parcel.senderId,
      pickup: parcel.pickup,
      dropoff: parcel.dropoff,
      weightKg: parcel.weightKg,
      volumeCm3: parcel.volumeCm3,
      categoryId: parcel.categoryId,
      preferredDeliveryDate: new Date(parcel.preferredDeliveryDate),
      isProhibited: parcel.status === ParcelStatus.PROHIBITED_FLAGGED,
    };
  }

  /** Mechanism 1: Instant Matching — find compatible journeys for a parcel with live price quotes */
  findMatchingTripsForParcel(parcelId: string) {
    const parcel = this.store.parcels.get(parcelId);
    if (!parcel) return [];

    const openTrips = Array.from(this.store.trips.values()).filter(
      (t) => t.status === TripStatus.PUBLISHED || t.status === TripStatus.IN_PROGRESS,
    );

    const rule = this.store.getActivePricingRule();
    const category = this.store.categories.get(parcel.categoryId);
    const business = parcel.businessId ? this.store.businesses.get(parcel.businessId) : undefined;

    const ranked = rankTripsForParcel(
      this.toMatchableParcel(parcel),
      openTrips.map((t) => this.toMatchableTrip(t)),
      this.store.matchingWeights,
    );

    return ranked.map((match) => {
      const trip = this.store.trips.get(match.tripId)!;
      const traveller = this.store.users.get(trip.travellerId);
      const vehicle = this.store.vehicles.get(trip.vehicleId);
      const quote = calculateSuggestedPrice(
        {
          distanceKm: match.parcelDistanceKm,
          weightKg: parcel.weightKg,
          lengthCm: parcel.lengthCm,
          widthCm: parcel.widthCm,
          heightCm: parcel.heightCm,
          detourKm: match.incrementalDetourKm,
          urgency: parcel.urgency,
          categoryMultiplier: category?.priceMultiplier ?? 1.0,
          businessDiscountPct: business?.discountPct ?? 0,
        },
        rule,
      );

      const usedWeightKg = match.sequenceResult?.peakWeightKg ?? parcel.weightKg;
      return {
        ...match,
        quote,
        trip: {
          id: trip.id,
          origin: trip.origin,
          destination: trip.destination,
          intermediateStops: trip.intermediateStops,
          departureTime: trip.departureTime,
          estimatedArrivalTime: trip.estimatedArrivalTime,
          availableWeightKg: trip.availableWeightKg,
          remainingWeightAfterParcelKg: Number(Math.max(0, trip.availableWeightKg - usedWeightKg).toFixed(2)),
          status: trip.status,
        },
        traveller: traveller
          ? {
              id: traveller.id,
              firstName: traveller.firstName,
              lastName: traveller.lastName,
              verificationStatus: traveller.travellerStatus,
              ratingAvg: traveller.ratingAvg,
              ratingCount: traveller.ratingCount,
            }
          : null,
        vehicle: vehicle
          ? {
              make: vehicle.make,
              model: vehicle.model,
              year: vehicle.year,
              color: vehicle.color,
              vehicleType: vehicle.vehicleType,
              verificationStatus: vehicle.verificationStatus,
            }
          : null,
      };
    });
  }

  /** Mechanism 3: Open Journey Listings — find compatible open parcels for a journey */
  findMatchingParcelsForTrip(tripId: string) {
    const trip = this.store.trips.get(tripId);
    if (!trip) return [];

    const openParcels = Array.from(this.store.parcels.values()).filter(
      (p) => p.status === ParcelStatus.OPEN || p.status === ParcelStatus.MATCHED,
    );

    const rule = this.store.getActivePricingRule();

    const ranked = rankParcelsForTrip(
      this.toMatchableTrip(trip),
      openParcels.map((p) => this.toMatchableParcel(p)),
      this.store.matchingWeights,
    );

    return ranked.map((match) => {
      const parcel = this.store.parcels.get(match.parcelId)!;
      const category = this.store.categories.get(parcel.categoryId);
      const quote = calculateSuggestedPrice(
        {
          distanceKm: match.parcelDistanceKm,
          weightKg: parcel.weightKg,
          lengthCm: parcel.lengthCm,
          widthCm: parcel.widthCm,
          heightCm: parcel.heightCm,
          detourKm: match.incrementalDetourKm,
          urgency: parcel.urgency,
          categoryMultiplier: category?.priceMultiplier ?? 1.0,
        },
        rule,
      );

      return {
        ...match,
        quote,
        parcel: {
          id: parcel.id,
          trackingCode: parcel.trackingCode,
          title: parcel.title,
          description: parcel.description,
          pickup: parcel.pickup,
          dropoff: parcel.dropoff,
          weightKg: parcel.weightKg,
          volumeCm3: parcel.volumeCm3,
          categoryName: category?.name,
          preferredDeliveryDate: parcel.preferredDeliveryDate,
          urgency: parcel.urgency,
        },
      };
    });
  }

  evaluateSingle(parcelId: string, tripId: string) {
    const parcel = this.store.parcels.get(parcelId);
    const trip = this.store.trips.get(tripId);
    if (!parcel || !trip) return null;
    return evaluateParcelTripMatch(
      this.toMatchableParcel(parcel),
      this.toMatchableTrip(trip),
      this.store.matchingWeights,
    );
  }

  /** Mechanism 2 & 3 proactive match notifications when a new journey is published */
  notifyMatchesForNewTrip(tripId: string) {
    const matches = this.findMatchingParcelsForTrip(tripId);
    const trip = this.store.trips.get(tripId);
    if (!trip || matches.length === 0) return matches;

    for (const m of matches.slice(0, 10)) {
      const parcel = this.store.parcels.get(m.parcelId);
      if (!parcel) continue;
      if (parcel.status === ParcelStatus.OPEN) {
        parcel.status = ParcelStatus.MATCHED;
      }
      this.notifications.send({
        userId: parcel.senderId,
        eventType: 'NEW_JOURNEY_MATCH',
        title: 'Compatible Traveller Found!',
        body: `A verified journey from ${trip.origin.city || 'Origin'} to ${trip.destination.city || 'Destination'} matches your parcel "${parcel.title}" (Score ${m.totalScore}%).`,
        channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
        payload: { parcelId: parcel.id, tripId: trip.id, suggestedTotal: m.quote.suggestedTotal },
      });
    }

    this.notifications.send({
      userId: trip.travellerId,
      eventType: 'NEW_MATCHING_PARCELS',
      title: `${matches.length} Compatible Parcel(s) on Your Route`,
      body: `We found ${matches.length} parcel request(s) along your ${trip.origin.city || ''} → ${trip.destination.city || ''} journey.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
      payload: { tripId: trip.id, count: matches.length },
    });

    return matches;
  }
}
