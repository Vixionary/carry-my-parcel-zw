import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { BookingStatus, NotificationChannel, ParcelStatus } from '@cmp/types';
import {
  calculateCommissionSplit,
  calculateSuggestedPrice,
  canTransitionBookingStatus,
  isCounterOfferWithinBounds,
  sequenceMultiParcelJourney,
  type BookingTransitionActor,
} from '@cmp/shared';
import { CryptoService } from '../../common/crypto.service';
import {
  MarketplaceStoreService,
  type BookingEntity,
} from '../../database/store.service';
import { MatchingService } from '../matching/matching.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { DeliveryTrackingService } from '../tracking/delivery-tracking.service';

@Injectable()
export class BookingsService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly matching: MatchingService,
    private readonly notifications: NotificationDispatcherService,
    private readonly deliveryTracking: DeliveryTrackingService,
  ) {}

  transitionStatus(params: {
    booking: BookingEntity;
    to: BookingStatus;
    actor: BookingTransitionActor;
    actorId?: string;
    reason?: string;
  }): BookingEntity {
    const check = canTransitionBookingStatus(params.booking.status, params.to, params.actor);
    if (!check.allowed) {
      throw new BadRequestException({
        code: 'INVALID_STATE_TRANSITION',
        message: check.reason,
      });
    }

    const from = params.booking.status;
    params.booking.status = params.to;
    params.booking.updatedAt = new Date().toISOString();
    if (params.to === BookingStatus.CANCELLED && params.reason) {
      params.booking.cancellationReason = params.reason;
    }

    this.store.bookingHistory.push({
      id: crypto.randomUUID(),
      bookingId: params.booking.id,
      fromStatus: from,
      toStatus: params.to,
      actorId: params.actorId,
      actorRole: params.actor,
      reason: params.reason,
      createdAt: params.booking.updatedAt,
    });

    this.store.trackingEvents.push({
      id: crypto.randomUUID(),
      bookingId: params.booking.id,
      tripId: params.booking.tripId,
      eventType: 'STATUS_UPDATE',
      description: `Booking moved from ${from} to ${params.to}${params.reason ? ` (${params.reason})` : ''}.`,
      recordedAt: params.booking.updatedAt,
    });

    // Automatically stop active live GPS tracking when delivery terminates
    void this.deliveryTracking.autoTerminateOnBookingTerminalStatus(
      params.booking.id,
      params.actorId,
      params.to,
    );

    return params.booking;
  }

  requestBooking(senderId: string, parcelId: string, tripId: string, idempotencyKey?: string) {
    if (idempotencyKey) {
      const cached = this.store.idempotencyCache.get(`booking:req:${senderId}:${idempotencyKey}`);
      if (cached) return cached;
    }

    const parcel = this.store.parcels.get(parcelId);
    if (!parcel) throw new NotFoundException('Parcel not found.');
    if (parcel.senderId !== senderId) throw new ForbiddenException('Not your parcel.');

    const trip = this.store.trips.get(tripId);
    if (!trip) throw new NotFoundException('Journey not found.');

    const matchEval = this.matching.evaluateSingle(parcelId, tripId);
    if (!matchEval || !matchEval.compatible) {
      throw new BadRequestException({
        code: 'INCOMPATIBLE_MATCH',
        message: matchEval?.rejectionReason || 'Parcel is not compatible with this journey.',
      });
    }

    const rule = this.store.getActivePricingRule();
    const category = this.store.categories.get(parcel.categoryId);
    const business = parcel.businessId ? this.store.businesses.get(parcel.businessId) : undefined;

    const quote = calculateSuggestedPrice(
      {
        distanceKm: matchEval.parcelDistanceKm,
        weightKg: parcel.weightKg,
        lengthCm: parcel.lengthCm,
        widthCm: parcel.widthCm,
        heightCm: parcel.heightCm,
        detourKm: matchEval.incrementalDetourKm,
        urgency: parcel.urgency,
        categoryMultiplier: category?.priceMultiplier ?? 1.0,
        businessDiscountPct: business?.discountPct ?? 0,
      },
      rule,
    );

    const now = new Date().toISOString();
    const booking: BookingEntity = {
      id: crypto.randomUUID(),
      bookingRef: this.crypto.generateReference('BKG-ZW'),
      parcelId,
      tripId,
      senderId,
      travellerId: trip.travellerId,
      currency: rule.currency,
      suggestedPrice: quote.suggestedTotal,
      agreedPrice: quote.suggestedTotal,
      minAllowedOffer: quote.minAllowedOffer,
      maxAllowedOffer: quote.maxAllowedOffer,
      platformCommission: quote.platformCommission,
      travellerNetPayout: quote.travellerNetPayout,
      commissionRate: rule.commissionRate,
      priceAcceptedBySender: true,
      pricingSnapshot: { ...quote, ruleId: rule.id },
      status: BookingStatus.REQUESTED,
      createdAt: now,
      updatedAt: now,
    };

    this.store.bookings.set(booking.id, booking);
    this.store.bookingHistory.push({
      id: crypto.randomUUID(),
      bookingId: booking.id,
      fromStatus: null,
      toStatus: BookingStatus.REQUESTED,
      actorId: senderId,
      actorRole: 'SENDER',
      reason: 'Sender requested booking',
      createdAt: now,
    });

    // Open masked conversation channel automatically
    const convoId = crypto.randomUUID();
    this.store.conversations.set(convoId, {
      id: convoId,
      bookingId: booking.id,
      participants: [senderId, trip.travellerId],
      createdAt: now,
    });

    this.notifications.send({
      userId: trip.travellerId,
      eventType: 'BOOKING_REQUESTED',
      title: 'New Parcel Booking Request',
      body: `Parcel "${parcel.title}" (${parcel.weightKg} kg) requested on your trip for $${quote.suggestedTotal} ${rule.currency}.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
      payload: { bookingId: booking.id, parcelId, tripId },
    });

    if (idempotencyKey) {
      this.store.idempotencyCache.set(`booking:req:${senderId}:${idempotencyKey}`, booking);
    }
    return booking;
  }

  proposeCounterOffer(travellerId: string, bookingId: string, proposedPrice: number) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== travellerId) throw new ForbiddenException('Only assigned traveller can propose a price.');
    if (booking.status !== BookingStatus.REQUESTED && booking.status !== BookingStatus.MATCHED) {
      throw new BadRequestException('Counter-offers are only permitted before booking acceptance.');
    }

    if (!isCounterOfferWithinBounds(proposedPrice, booking.minAllowedOffer, booking.maxAllowedOffer)) {
      throw new BadRequestException({
        code: 'PRICE_OUT_OF_BOUNDS',
        message: `Counter-offer must be between $${booking.minAllowedOffer} and $${booking.maxAllowedOffer}.`,
      });
    }

    const split = calculateCommissionSplit(proposedPrice, booking.commissionRate);
    booking.proposedPrice = proposedPrice;
    booking.agreedPrice = proposedPrice;
    booking.platformCommission = split.platformCommission;
    booking.travellerNetPayout = split.travellerNetPayout;
    booking.priceAcceptedBySender = false;
    booking.updatedAt = new Date().toISOString();

    this.notifications.send({
      userId: booking.senderId,
      eventType: 'COUNTER_OFFER_RECEIVED',
      title: 'Traveller Proposed Revised Price',
      body: `Traveller proposed $${proposedPrice} ${booking.currency} for booking ${booking.bookingRef}. Review and accept to proceed.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
      payload: { bookingId: booking.id, proposedPrice },
    });

    return booking;
  }

  acceptCounterOffer(senderId: string, bookingId: string) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.senderId !== senderId) throw new ForbiddenException('Only the sender can accept the proposed price.');
    booking.priceAcceptedBySender = true;
    booking.updatedAt = new Date().toISOString();
    return booking;
  }

  /**
   * Transactional booking acceptance:
   * Acquires per-trip lock (SELECT ... FOR UPDATE in PostgreSQL), re-validates aggregate
   * multi-parcel stop sequencing, detour cap, and segment capacity, then atomically
   * reserves capacity and updates trip stops.
   */
  async acceptBooking(travellerId: string, bookingId: string) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== travellerId) {
      throw new ForbiddenException('Only the assigned traveller can accept this booking.');
    }
    if (!booking.priceAcceptedBySender) {
      throw new BadRequestException({
        code: 'PRICE_NOT_ACCEPTED_BY_SENDER',
        message: 'Sender must accept your revised price offer before booking confirmation.',
      });
    }

    return this.store.withTripLock(booking.tripId, () => {
      const trip = this.store.trips.get(booking.tripId);
      const parcel = this.store.parcels.get(booking.parcelId);
      if (!trip || !parcel) throw new NotFoundException('Trip or parcel no longer exists.');

      // Prevent double booking the same parcel
      const alreadyBooked = Array.from(this.store.bookings.values()).some(
        (b) =>
          b.parcelId === parcel.id &&
          b.id !== booking.id &&
          ![
            BookingStatus.REQUESTED,
            BookingStatus.MATCHED,
            BookingStatus.REJECTED,
            BookingStatus.CANCELLED,
            BookingStatus.EXPIRED,
          ].includes(b.status),
      );
      if (alreadyBooked) {
        throw new ConflictException({
          code: 'PARCEL_ALREADY_BOOKED',
          message: 'This parcel has already been accepted by another traveller.',
        });
      }

      // Re-run multi-parcel feasibility across ALL committed reservations + this parcel
      const committed = Array.from(this.store.capacityReservations.values()).filter(
        (r) => r.tripId === trip.id && r.status === 'COMMITTED',
      );

      const seq = sequenceMultiParcelJourney({
        baseWaypoints: trip.waypoints,
        maxWeightKg: trip.availableWeightKg,
        maxVolumeCm3: trip.availableVolumeCm3,
        maxAggregateDetourKm: trip.maxDetourKm,
        parcels: [
          ...committed.map((r) => ({
            parcelId: r.parcelId,
            pickup: r.pickup,
            dropoff: r.dropoff,
            weightKg: r.reservedWeightKg,
            volumeCm3: r.reservedVolumeCm3,
          })),
          {
            parcelId: parcel.id,
            pickup: parcel.pickup,
            dropoff: parcel.dropoff,
            weightKg: parcel.weightKg,
            volumeCm3: parcel.volumeCm3,
          },
        ],
      });

      if (!seq.feasible) {
        throw new ConflictException({
          code: 'CAPACITY_OR_ROUTE_CONFLICT',
          message: seq.reason || 'Insufficient remaining capacity or detour limit exceeded.',
        });
      }

      // Commit state transition + capacity reservation + updated multi-parcel stops
      this.transitionStatus({
        booking,
        to: BookingStatus.ACCEPTED,
        actor: 'TRAVELLER',
        actorId: travellerId,
        reason: 'Traveller accepted parcel and reserved vehicle capacity',
      });

      parcel.status = ParcelStatus.BOOKED;

      const reservationId = crypto.randomUUID();
      this.store.capacityReservations.set(reservationId, {
        id: reservationId,
        tripId: trip.id,
        bookingId: booking.id,
        parcelId: parcel.id,
        reservedWeightKg: parcel.weightKg,
        reservedVolumeCm3: parcel.volumeCm3,
        pickup: parcel.pickup,
        dropoff: parcel.dropoff,
        status: 'COMMITTED',
        createdAt: new Date().toISOString(),
      });

      const depMs = new Date(trip.departureTime).getTime();
      trip.stops = seq.stops.map((s) => ({
        id: crypto.randomUUID(),
        tripId: trip.id,
        kind: s.kind,
        location: s.location,
        parcelId: s.parcelId,
        sequenceOrder: s.sequenceOrder,
        etaAt: new Date(depMs + s.etaMinutesFromDeparture * 60 * 1000).toISOString(),
      }));

      this.notifications.send({
        userId: booking.senderId,
        eventType: 'BOOKING_ACCEPTED',
        title: 'Booking Accepted — Ready for Payment',
        body: `Your booking ${booking.bookingRef} was accepted! Complete payment of $${booking.agreedPrice} ${booking.currency} to confirm pickup.`,
        channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH, NotificationChannel.SMS],
        payload: { bookingId: booking.id },
      });

      return {
        booking,
        sequencedStops: trip.stops,
        aggregateDetourKm: seq.aggregateDetourKm,
        peakWeightKg: seq.peakWeightKg,
      };
    });
  }

  rejectBooking(travellerId: string, bookingId: string, reason?: string) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== travellerId) throw new ForbiddenException('Only assigned traveller can reject.');

    this.transitionStatus({
      booking,
      to: BookingStatus.REJECTED,
      actor: 'TRAVELLER',
      actorId: travellerId,
      reason: reason || 'Declined by traveller',
    });

    this.notifications.send({
      userId: booking.senderId,
      eventType: 'BOOKING_REJECTED',
      title: 'Booking Declined',
      body: `Traveller declined booking ${booking.bookingRef}. You can select another matching traveller.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
    });

    return booking;
  }

  cancelBooking(userId: string, bookingId: string, isAdmin: boolean, reason?: string) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');

    let actor: BookingTransitionActor;
    if (isAdmin) actor = 'ADMIN';
    else if (booking.senderId === userId) actor = 'SENDER';
    else if (booking.travellerId === userId) actor = 'TRAVELLER';
    else throw new ForbiddenException('Not authorized to cancel this booking.');

    this.transitionStatus({
      booking,
      to: BookingStatus.CANCELLED,
      actor,
      actorId: userId,
      reason: reason || 'Cancelled',
    });

    // Release reserved capacity
    for (const res of this.store.capacityReservations.values()) {
      if (res.bookingId === booking.id && res.status === 'COMMITTED') {
        res.status = 'RELEASED';
      }
    }

    const parcel = this.store.parcels.get(booking.parcelId);
    if (parcel && parcel.status === ParcelStatus.BOOKED) {
      parcel.status = ParcelStatus.OPEN;
    }

    return booking;
  }

  advanceOperationalStatus(
    userId: string,
    bookingId: string,
    toStatus: BookingStatus,
    isAdmin: boolean,
    reason?: string,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');

    // Prevent bypassing OTP or payment via generic status endpoint!
    if (
      toStatus === BookingStatus.PAYMENT_CONFIRMED ||
      toStatus === BookingStatus.PICKUP_CONFIRMED ||
      toStatus === BookingStatus.DELIVERED ||
      toStatus === BookingStatus.COMPLETED
    ) {
      throw new BadRequestException({
        code: 'PROTECTED_STATUS_REQUIRES_VERIFICATION',
        message: `Status ${toStatus} requires verified payment webhook or OTP confirmation endpoint.`,
      });
    }

    const actor: BookingTransitionActor = isAdmin
      ? 'ADMIN'
      : booking.travellerId === userId
        ? 'TRAVELLER'
        : 'SENDER';

    if (!isAdmin && booking.travellerId !== userId && booking.senderId !== userId) {
      throw new ForbiddenException('Not a participant in this booking.');
    }

    return this.transitionStatus({
      booking,
      to: toStatus,
      actor,
      actorId: userId,
      reason,
    });
  }
}
