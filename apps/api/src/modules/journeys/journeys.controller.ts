import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';
import crypto from 'node:crypto';
import {
  BookingStatus,
  TripStatus,
  VerificationStatus,
  type GeoPoint,
} from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService, type TripEntity } from '../../database/store.service';
import { RoutingService } from '../locations/routing.provider';
import { MatchingService } from '../matching/matching.service';

class CreateJourneyDto {
  @IsString()
  vehicleId: string;

  @IsObject()
  origin: GeoPoint;

  @IsObject()
  destination: GeoPoint;

  @IsOptional()
  @IsArray()
  intermediateStops?: GeoPoint[];

  @IsString()
  departureTime: string;

  @IsOptional()
  @IsString()
  estimatedArrivalTime?: string;

  @IsNumber()
  @Min(1)
  availableWeightKg: number;

  @IsNumber()
  @Min(5000)
  availableVolumeCm3: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDetourKm?: number;

  @IsOptional()
  @IsArray()
  acceptedCategoryIds?: string[];

  @IsOptional()
  @IsString()
  pickupPreferences?: string;

  @IsOptional()
  @IsString()
  deliveryPreferences?: string;
}

@ApiTags('Journeys')
@Controller('journeys')
export class JourneysController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly routing: RoutingService,
    private readonly matching: MatchingService,
  ) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  async create(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateJourneyDto) {
    const user = this.store.users.get(auth.sub);
    if (!user || user.travellerStatus !== VerificationStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'TRAVELLER_NOT_VERIFIED',
        message: 'Only verified travellers can publish journeys. Complete identity verification first.',
      });
    }

    const vehicle = this.store.vehicles.get(dto.vehicleId);
    if (!vehicle || vehicle.ownerId !== auth.sub) {
      throw new NotFoundException('Vehicle not found for this traveller.');
    }
    if (vehicle.verificationStatus !== VerificationStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'VEHICLE_NOT_VERIFIED',
        message: 'Vehicle must be verified and approved before publishing a journey.',
      });
    }

    if (dto.availableWeightKg > vehicle.maxWeightKg) {
      throw new BadRequestException({
        code: 'EXCEEDS_VEHICLE_CAPACITY',
        message: `Available weight (${dto.availableWeightKg} kg) cannot exceed vehicle maximum (${vehicle.maxWeightKg} kg).`,
      });
    }

    const intermediateStops = dto.intermediateStops ?? [];
    const waypoints: GeoPoint[] = [dto.origin, ...intermediateStops, dto.destination];
    const route = await this.routing.computeRoute(waypoints);

    const depDate = new Date(dto.departureTime);
    const estArrival = dto.estimatedArrivalTime
      ? new Date(dto.estimatedArrivalTime)
      : new Date(depDate.getTime() + route.durationMinutes * 60 * 1000);

    const tripId = crypto.randomUUID();
    const stops = waypoints.map((loc, idx) => ({
      id: crypto.randomUUID(),
      tripId,
      kind:
        idx === 0
          ? ('ORIGIN' as const)
          : idx === waypoints.length - 1
            ? ('DESTINATION' as const)
            : ('WAYPOINT' as const),
      location: loc,
      sequenceOrder: idx + 1,
    }));

    const trip: TripEntity = {
      id: tripId,
      travellerId: auth.sub,
      vehicleId: vehicle.id,
      origin: dto.origin,
      destination: dto.destination,
      intermediateStops,
      waypoints,
      baseDistanceKm: route.distanceKm,
      departureTime: depDate.toISOString(),
      estimatedArrivalTime: estArrival.toISOString(),
      availableWeightKg: dto.availableWeightKg,
      availableVolumeCm3: dto.availableVolumeCm3,
      maxDetourKm: dto.maxDetourKm ?? 45,
      acceptedCategoryIds: dto.acceptedCategoryIds ?? [],
      pickupPreferences: dto.pickupPreferences,
      deliveryPreferences: dto.deliveryPreferences,
      status: TripStatus.PUBLISHED,
      stops,
      createdAt: new Date().toISOString(),
    };

    this.store.trips.set(trip.id, trip);
    const matchingParcels = this.matching.notifyMatchesForNewTrip(trip.id);

    return {
      trip,
      routeProviderUsed: route.providerUsed,
      matchingParcelsCount: matchingParcels.length,
    };
  }

  @Get()
  listOpen(
    @Query('originCity') originCity?: string,
    @Query('destinationCity') destinationCity?: string,
  ) {
    return Array.from(this.store.trips.values())
      .filter((t) => t.status === TripStatus.PUBLISHED || t.status === TripStatus.IN_PROGRESS)
      .filter((t) =>
        originCity ? (t.origin.city || '').toLowerCase().includes(originCity.toLowerCase()) : true,
      )
      .filter((t) =>
        destinationCity
          ? (t.destination.city || '').toLowerCase().includes(destinationCity.toLowerCase())
          : true,
      )
      .map((t) => {
        const traveller = this.store.users.get(t.travellerId);
        const vehicle = this.store.vehicles.get(t.vehicleId);
        const reservations = Array.from(this.store.capacityReservations.values()).filter(
          (r) => r.tripId === t.id && r.status === 'COMMITTED',
        );
        const reservedWeight = reservations.reduce((s, r) => s + r.reservedWeightKg, 0);
        return {
          ...t,
          reservedWeightKg: reservedWeight,
          travellerName: traveller ? `${traveller.firstName} ${traveller.lastName}` : undefined,
          travellerRating: traveller?.ratingAvg ?? 0,
          vehicleSummary: vehicle ? `${vehicle.year} ${vehicle.make} ${vehicle.model} (${vehicle.vehicleType})` : undefined,
        };
      });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('mine')
  listMine(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.trips.values()).filter((t) => t.travellerId === auth.sub);
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    const trip = this.store.trips.get(id);
    if (!trip) throw new NotFoundException('Journey not found.');
    const reservations = Array.from(this.store.capacityReservations.values()).filter(
      (r) => r.tripId === id && r.status === 'COMMITTED',
    );
    const bookings = Array.from(this.store.bookings.values()).filter((b) => b.tripId === id);
    return {
      ...trip,
      activeReservations: reservations,
      bookingsCount: bookings.length,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id/matching-parcels')
  getMatchingParcels(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const trip = this.store.trips.get(id);
    if (!trip) throw new NotFoundException('Journey not found.');
    if (trip.travellerId !== auth.sub) throw new ForbiddenException('Not your journey.');
    return this.matching.findMatchingParcelsForTrip(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/start')
  startJourney(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const trip = this.store.trips.get(id);
    if (!trip) throw new NotFoundException('Journey not found.');
    if (trip.travellerId !== auth.sub) throw new ForbiddenException('Not your journey.');
    trip.status = TripStatus.IN_PROGRESS;

    // Move any PICKUP_CONFIRMED bookings on this trip to IN_TRANSIT
    for (const b of this.store.bookings.values()) {
      if (b.tripId === id && b.status === BookingStatus.PICKUP_CONFIRMED) {
        b.status = BookingStatus.IN_TRANSIT;
        b.updatedAt = new Date().toISOString();
        this.store.bookingHistory.push({
          id: crypto.randomUUID(),
          bookingId: b.id,
          fromStatus: BookingStatus.PICKUP_CONFIRMED,
          toStatus: BookingStatus.IN_TRANSIT,
          actorId: auth.sub,
          actorRole: 'TRAVELLER',
          reason: 'Journey departed',
          createdAt: b.updatedAt,
        });
      }
    }
    return trip;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/stops/:stopId/arrive')
  arriveAtStop(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Param('stopId') stopId: string,
  ) {
    const trip = this.store.trips.get(id);
    if (!trip) throw new NotFoundException('Journey not found.');
    if (trip.travellerId !== auth.sub) throw new ForbiddenException('Not your journey.');
    const stop = trip.stops.find((s) => s.id === stopId);
    if (!stop) throw new NotFoundException('Stop not found.');
    stop.arrivedAt = new Date().toISOString();

    // Note: Reaching a stop NEVER marks a parcel picked up or delivered automatically!
    // OTP confirmation is strictly required for PICKUP_CONFIRMED and DELIVERED.
    return {
      stop,
      reminder: 'OTP confirmation is required before marking any parcel picked up or delivered.',
    };
  }
}
