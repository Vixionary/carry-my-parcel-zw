import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';
import crypto from 'node:crypto';
import { BookingStatus, PlatformRole } from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService } from '../../database/store.service';

class LocationPingDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;

  @IsOptional()
  @IsString()
  note?: string;
}

const ACTIVE_TRACKING_STATUSES = new Set<BookingStatus>([
  BookingStatus.PICKUP_CONFIRMED,
  BookingStatus.IN_TRANSIT,
  BookingStatus.ARRIVED,
]);

@ApiTags('Tracking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tracking')
export class TrackingController {
  constructor(private readonly store: MarketplaceStoreService) {}

  /**
   * Privacy-compliant GPS location ingestion:
   * Only accepted while the traveller has at least one active in-transit booking on this trip.
   * Automatically stops recording once all bookings on the trip are DELIVERED/COMPLETED.
   */
  @Post('trips/:tripId/location')
  recordTripLocation(
    @CurrentUser() auth: AuthUserPayload,
    @Param('tripId') tripId: string,
    @Body() dto: LocationPingDto,
  ) {
    const trip = this.store.trips.get(tripId);
    if (!trip) throw new NotFoundException('Journey not found.');
    if (trip.travellerId !== auth.sub) {
      throw new ForbiddenException('Only the assigned traveller can submit location updates.');
    }

    const activeBookings = Array.from(this.store.bookings.values()).filter(
      (b) => b.tripId === tripId && ACTIVE_TRACKING_STATUSES.has(b.status),
    );

    if (activeBookings.length === 0) {
      throw new BadRequestException({
        code: 'TRACKING_INACTIVE',
        message: 'Location tracking is only active while you have a picked-up or in-transit parcel.',
      });
    }

    const now = new Date().toISOString();
    for (const b of activeBookings) {
      this.store.trackingEvents.push({
        id: crypto.randomUUID(),
        bookingId: b.id,
        tripId,
        eventType: 'LOCATION_PING',
        description: dto.note || 'Traveller location updated along route',
        latitude: dto.lat,
        longitude: dto.lng,
        recordedAt: now,
      });
    }

    return { recordedForBookings: activeBookings.length, recordedAt: now };
  }

  @Get('bookings/:bookingId')
  getBookingTracking(@CurrentUser() auth: AuthUserPayload, @Param('bookingId') bookingId: string) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');

    const isAdmin = auth.roles.includes(PlatformRole.SUPER_ADMIN) || auth.roles.includes(PlatformRole.OPS_ADMIN);
    if (!isAdmin && booking.senderId !== auth.sub && booking.travellerId !== auth.sub) {
      throw new ForbiddenException({
        code: 'TRACKING_ACCESS_DENIED',
        message: 'Live tracking is restricted to authorized booking participants.',
      });
    }

    const events = this.store.trackingEvents.filter((e) => e.bookingId === bookingId);
    const liveAllowed = ACTIVE_TRACKING_STATUSES.has(booking.status);
    const lastLocationEvent = liveAllowed
      ? [...events].reverse().find((e) => e.latitude !== undefined && e.longitude !== undefined)
      : undefined;

    return {
      bookingId: booking.id,
      bookingRef: booking.bookingRef,
      status: booking.status,
      liveLocationActive: liveAllowed,
      currentLocation: lastLocationEvent
        ? {
            lat: lastLocationEvent.latitude,
            lng: lastLocationEvent.longitude,
            recordedAt: lastLocationEvent.recordedAt,
          }
        : null,
      timeline: events,
    };
  }
}
