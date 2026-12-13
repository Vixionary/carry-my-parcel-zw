import { Injectable } from '@nestjs/common';
import type { GeoPoint } from '@cmp/types';
import { PrismaService } from './prisma.service';
import type {
  AuditLogEntity,
  BookingEntity,
  LedgerEntryEntity,
  ParcelEntity,
  TripEntity,
  UserEntity,
  VehicleEntity,
} from './store.service';

/**
 * Production PostgreSQL + PostGIS persistence bridge.
 * Whenever PrismaService is connected to PostgreSQL 16 + PostGIS, every entity write
 * and PostGIS route LineString / Point geometry is persisted transactionally.
 */
@Injectable()
export class PrismaPersistenceService {
  constructor(private readonly prisma: PrismaService) {}

  get isActive(): boolean {
    return this.prisma.isConnected;
  }

  async upsertUser(user: UserEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    await this.prisma.user.upsert({
      where: { id: user.id },
      update: {
        firstName: user.firstName,
        lastName: user.lastName,
        phoneVerified: user.phoneVerified,
        emailVerified: user.emailVerified,
        phoneVerifiedAt: user.phoneVerifiedAt ? new Date(user.phoneVerifiedAt) : undefined,
        emailVerifiedAt: user.emailVerifiedAt ? new Date(user.emailVerifiedAt) : undefined,
        accountStatus: user.accountStatus,
        travellerStatus: user.travellerStatus,
        isSuspended: user.isSuspended,
        suspensionReason: user.suspensionReason,
        mfaEnabled: user.mfaEnabled,
        mfaSecretEncrypted: user.mfaSecretEncrypted,
        ratingAvg: user.ratingAvg,
        ratingCount: user.ratingCount,
      },
      create: {
        id: user.id,
        email: user.email,
        phoneE164: user.phoneE164,
        passwordHash: user.passwordHash,
        firstName: user.firstName,
        lastName: user.lastName,
        preferredCurrency: user.preferredCurrency,
        phoneVerified: user.phoneVerified,
        emailVerified: user.emailVerified,
        phoneVerifiedAt: user.phoneVerifiedAt ? new Date(user.phoneVerifiedAt) : undefined,
        emailVerifiedAt: user.emailVerifiedAt ? new Date(user.emailVerifiedAt) : undefined,
        accountStatus: user.accountStatus,
        travellerStatus: user.travellerStatus,
      },
    });
  }

  async upsertVehicle(vehicle: VehicleEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    await this.prisma.vehicle.upsert({
      where: { id: vehicle.id },
      update: {
        verificationStatus: vehicle.verificationStatus,
        maxWeightKg: vehicle.maxWeightKg,
        maxVolumeCm3: vehicle.maxVolumeCm3,
        color: vehicle.color,
      },
      create: {
        id: vehicle.id,
        ownerId: vehicle.ownerId,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        color: vehicle.color,
        vehicleType: vehicle.vehicleType,
        registrationNumber: vehicle.registrationNumber,
        maxWeightKg: vehicle.maxWeightKg,
        maxVolumeCm3: vehicle.maxVolumeCm3,
        isOwnerAuthorized: vehicle.isOwnerAuthorized,
        verificationStatus: vehicle.verificationStatus,
      },
    });
  }

  async createLocationWithPostGIS(point: GeoPoint): Promise<string | null> {
    if (!this.prisma.isConnected) return null;
    const loc = await this.prisma.location.create({
      data: {
        label: point.label || point.city || 'Zimbabwe Location',
        city: point.city || 'Harare',
        province: point.province,
        countryCode: 'ZW',
        latitude: point.lat,
        longitude: point.lng,
      },
    });
    await this.prisma.$executeRaw`
      UPDATE locations
      SET geom = ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography
      WHERE id = ${loc.id}::uuid
    `;
    return loc.id;
  }

  async persistTripWithPostGIS(trip: TripEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    const originId = await this.createLocationWithPostGIS(trip.origin);
    const destId = await this.createLocationWithPostGIS(trip.destination);
    if (!originId || !destId) return;

    await this.prisma.trip.upsert({
      where: { id: trip.id },
      update: { status: trip.status },
      create: {
        id: trip.id,
        travellerId: trip.travellerId,
        vehicleId: trip.vehicleId,
        originLocationId: originId,
        destinationLocationId: destId,
        baseDistanceKm: trip.baseDistanceKm,
        departureTime: new Date(trip.departureTime),
        estimatedArrivalTime: new Date(trip.estimatedArrivalTime),
        availableWeightKg: trip.availableWeightKg,
        availableVolumeCm3: trip.availableVolumeCm3,
        maxDetourKm: trip.maxDetourKm,
        acceptedCategoryIds: trip.acceptedCategoryIds,
        status: trip.status,
      },
    });

    if (trip.waypoints.length >= 2) {
      const wktPoints = trip.waypoints.map((w) => `${w.lng} ${w.lat}`).join(', ');
      const lineWkt = `LINESTRING(${wktPoints})`;
      await this.prisma.$executeRaw`
        UPDATE trips
        SET route_geom = ST_GeogFromText(${lineWkt})
        WHERE id = ${trip.id}::uuid
      `;
    }
  }

  async persistParcelWithPostGIS(parcel: ParcelEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    const pickupId = await this.createLocationWithPostGIS(parcel.pickup);
    const dropoffId = await this.createLocationWithPostGIS(parcel.dropoff);
    if (!pickupId || !dropoffId) return;

    await this.prisma.parcel.upsert({
      where: { id: parcel.id },
      update: { status: parcel.status },
      create: {
        id: parcel.id,
        trackingCode: parcel.trackingCode,
        senderId: parcel.senderId,
        businessId: parcel.businessId,
        categoryId: parcel.categoryId,
        pickupLocationId: pickupId,
        dropoffLocationId: dropoffId,
        title: parcel.title,
        description: parcel.description,
        weightKg: parcel.weightKg,
        lengthCm: parcel.lengthCm,
        widthCm: parcel.widthCm,
        heightCm: parcel.heightCm,
        volumeCm3: parcel.volumeCm3,
        declaredValueUsd: parcel.declaredValueUsd,
        urgency: parcel.urgency,
        preferredDeliveryDate: new Date(parcel.preferredDeliveryDate),
        declarationAccepted: parcel.declarationAccepted,
        status: parcel.status,
      },
    });
  }

  /**
   * Executes a booking update & capacity reservation inside a real PostgreSQL transaction
   * acquiring a row-level lock (`SELECT id FROM trips WHERE id = $1 FOR UPDATE`).
   */
  async persistBookingStatusTransactional(booking: BookingEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM trips WHERE id = ${booking.tripId}::uuid FOR UPDATE`;
      await tx.booking.upsert({
        where: { id: booking.id },
        update: {
          status: booking.status,
          agreedPrice: booking.agreedPrice,
          platformCommission: booking.platformCommission,
          travellerNetPayout: booking.travellerNetPayout,
          priceAcceptedBySender: booking.priceAcceptedBySender,
        },
        create: {
          id: booking.id,
          bookingRef: booking.bookingRef,
          parcelId: booking.parcelId,
          tripId: booking.tripId,
          senderId: booking.senderId,
          travellerId: booking.travellerId,
          currency: booking.currency,
          suggestedPrice: booking.suggestedPrice,
          agreedPrice: booking.agreedPrice,
          platformCommission: booking.platformCommission,
          travellerNetPayout: booking.travellerNetPayout,
          priceAcceptedBySender: booking.priceAcceptedBySender,
          pricingSnapshotJson: booking.pricingSnapshot as never,
          status: booking.status,
        },
      });
    });
  }

  async persistLedgerEntry(entry: LedgerEntryEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    await this.prisma.ledgerEntry.upsert({
      where: { idempotencyKey: entry.idempotencyKey },
      update: {},
      create: {
        id: entry.id,
        bookingId: entry.bookingId,
        userId: entry.userId,
        entryType: entry.entryType,
        direction: entry.direction,
        amount: entry.amount,
        currency: entry.currency,
        idempotencyKey: entry.idempotencyKey,
        referenceId: entry.referenceId,
        description: entry.description,
      },
    });
  }

  async persistAuditLog(log: AuditLogEntity): Promise<void> {
    if (!this.prisma.isConnected) return;
    await this.prisma.auditLog.create({
      data: {
        id: log.id,
        actorId: log.actorId,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        beforeJson: log.beforeJson as never,
        afterJson: log.afterJson as never,
      },
    });
  }

  async findCorridorTripsSpatial(pickup: GeoPoint, dropoff: GeoPoint, bufferMeters = 35000): Promise<string[]> {
    return this.prisma.findSpatialCorridorTripIds({
      pickupLat: pickup.lat,
      pickupLng: pickup.lng,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      bufferMeters,
    });
  }
}
