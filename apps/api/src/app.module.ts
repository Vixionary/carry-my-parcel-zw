import { Module, OnModuleInit } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import crypto from 'node:crypto';
import { AccountStatus, PlatformRole, TripStatus, VerificationStatus } from '@cmp/types';
import { ZIMBABWE_HUBS } from '@cmp/shared';
import { loadConfig } from './config/env';
import { CryptoService } from './common/crypto.service';
import { JwtAuthGuard } from './common/auth.guard';
import { StatePersistenceInterceptor } from './common/persistence.interceptor';
import { PrismaService } from './database/prisma.service';
import { PrismaPersistenceService } from './database/prisma-sync.service';
import { MarketplaceStoreService } from './database/store.service';
import { StorageService } from './modules/storage/storage.service';
import { StorageController } from './modules/storage/storage.controller';
import { QueueService } from './modules/queue/queue.service';
import { NotificationDispatcherService } from './modules/notifications/notification-dispatcher.service';
import { RoutingService } from './modules/locations/routing.provider';
import { PaymentGatewayRegistry } from './modules/payments/payment-provider.adapter';
import { AuthService } from './modules/auth/auth.service';
import { AuthController } from './modules/auth/auth.controller';
import { OtpService } from './modules/auth/otp.service';
import { EmailVerificationService } from './modules/auth/email-verification.service';
import { SmsVerificationService } from './modules/auth/sms-verification.service';
import { RegistrationService } from './modules/auth/registration.service';
import { AccountVerificationService } from './modules/auth/account-verification.service';
import { DevOtpVaultService } from './modules/auth/providers/dev-otp-vault.service';
import { EmailProviderService } from './modules/auth/providers/email-provider.adapter';
import { SmsProviderService } from './modules/auth/providers/sms-provider.adapter';
import { UsersController } from './modules/users/users.controller';
import { VehiclesController } from './modules/vehicles/vehicles.controller';
import { BusinessesController } from './modules/businesses/businesses.controller';
import { LocationsController } from './modules/locations/locations.controller';
import { MatchingService } from './modules/matching/matching.service';
import { JourneysController } from './modules/journeys/journeys.controller';
import { ParcelsController } from './modules/parcels/parcels.controller';
import { PricingController } from './modules/pricing/pricing.controller';
import { BookingsService } from './modules/bookings/bookings.service';
import { BookingsController } from './modules/bookings/bookings.controller';
import { ConfirmationsController } from './modules/confirmations/confirmations.controller';
import { PaymentsController } from './modules/payments/payments.controller';
import { TrackingController } from './modules/tracking/tracking.controller';
import { TrackingGateway } from './modules/tracking/tracking.gateway';
import { FirebaseRealtimeService } from './modules/tracking/firebase-realtime.service';
import { TrackingOutboxService } from './modules/tracking/tracking-outbox.service';
import { DeliveryTrackingService } from './modules/tracking/delivery-tracking.service';
import { DeliveryTrackingController } from './modules/tracking/delivery-tracking.controller';
import { CommunicationController } from './modules/communication/communication.controller';
import { TrustController } from './modules/trust/trust.controller';
import { AdminController } from './modules/admin/admin.controller';
import { HealthController } from './modules/health/health.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
  ],
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    VehiclesController,
    BusinessesController,
    LocationsController,
    JourneysController,
    ParcelsController,
    PricingController,
    BookingsController,
    ConfirmationsController,
    PaymentsController,
    TrackingController,
    DeliveryTrackingController,
    CommunicationController,
    TrustController,
    AdminController,
    StorageController,
  ],
  providers: [
    CryptoService,
    JwtAuthGuard,
    PrismaService,
    PrismaPersistenceService,
    MarketplaceStoreService,
    {
      provide: APP_INTERCEPTOR,
      useClass: StatePersistenceInterceptor,
    },
    QueueService,
    StorageService,
    NotificationDispatcherService,
    RoutingService,
    PaymentGatewayRegistry,
    DevOtpVaultService,
    EmailProviderService,
    SmsProviderService,
    OtpService,
    EmailVerificationService,
    SmsVerificationService,
    RegistrationService,
    AccountVerificationService,
    AuthService,
    MatchingService,
    FirebaseRealtimeService,
    TrackingOutboxService,
    DeliveryTrackingService,
    BookingsService,
    TrackingGateway,
  ],
})
export class AppModule implements OnModuleInit {
  private readonly cfg = loadConfig();

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
  ) {}

  async onModuleInit() {
    // 1. Hydrate durable marketplace state + relational seeded users from PostgreSQL when connected
    const hydrated = await this.store.hydrateFromDatabase();
    if (hydrated.hydratedFrom !== 'memory') {
      console.log(
        `[AppModule] Hydrated durable state from PostgreSQL (${hydrated.hydratedFrom}, users=${hydrated.usersCount}).`,
      );
    }

    // 2. Seed clearly-labelled local development fixtures ONLY when NODE_ENV === 'development'
    if (this.cfg.nodeEnv === 'development' && this.store.users.size === 0) {
      this.seedDevCorridorData();
      await this.store.persistToDatabase().catch(() => undefined);
    }
  }

  private seedDevCorridorData() {
    const now = new Date().toISOString();
    const adminId = '00000000-0000-4000-8000-000000000001';
    const travellerId = '00000000-0000-4000-8000-000000000002';
    const senderId = '00000000-0000-4000-8000-000000000003';
    const vehicleId = '00000000-0000-4000-8000-000000000010';

    this.store.users.set(adminId, {
      id: adminId,
      email: 'admin.dev@carrymyparcel.co.zw',
      phoneE164: '+263771000001',
      passwordHash: this.crypto.hashPassword('DevAdmin#2026!'),
      firstName: 'QuvaQa',
      lastName: 'Administrator',
      preferredCurrency: 'USD',
      phoneVerified: true,
      emailVerified: true,
      phoneVerifiedAt: now,
      emailVerifiedAt: now,
      accountStatus: AccountStatus.ACTIVE,
      accountIntent: 'BOTH',
      travellerStatus: VerificationStatus.APPROVED,
      roles: [PlatformRole.SUPER_ADMIN, PlatformRole.USER],
      isSuspended: false,
      mfaEnabled: false,
      ratingAvg: 5,
      ratingCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    this.store.users.set(travellerId, {
      id: travellerId,
      email: 'traveller.dev@carrymyparcel.co.zw',
      phoneE164: '+263772111222',
      passwordHash: this.crypto.hashPassword('DevTraveller#2026!'),
      firstName: 'Tendai',
      lastName: 'Moyo',
      preferredCurrency: 'USD',
      phoneVerified: true,
      emailVerified: true,
      phoneVerifiedAt: now,
      emailVerifiedAt: now,
      accountStatus: AccountStatus.ACTIVE,
      accountIntent: 'BOTH',
      travellerStatus: VerificationStatus.APPROVED,
      roles: [PlatformRole.USER, PlatformRole.TRAVELLER],
      isSuspended: false,
      mfaEnabled: false,
      ratingAvg: 4.9,
      ratingCount: 12,
      createdAt: now,
      updatedAt: now,
    });

    this.store.users.set(senderId, {
      id: senderId,
      email: 'sender.dev@carrymyparcel.co.zw',
      phoneE164: '+263773333444',
      passwordHash: this.crypto.hashPassword('DevSender#2026!'),
      firstName: 'Rudo',
      lastName: 'Chikwanda',
      preferredCurrency: 'USD',
      phoneVerified: true,
      emailVerified: true,
      phoneVerifiedAt: now,
      emailVerifiedAt: now,
      accountStatus: AccountStatus.ACTIVE,
      accountIntent: 'SENDER',
      travellerStatus: VerificationStatus.UNSUBMITTED,
      roles: [PlatformRole.USER],
      isSuspended: false,
      mfaEnabled: false,
      ratingAvg: 4.8,
      ratingCount: 5,
      createdAt: now,
      updatedAt: now,
    });

    this.store.vehicles.set(vehicleId, {
      id: vehicleId,
      ownerId: travellerId,
      make: 'Toyota',
      model: 'Hilux GD-6 Double Cab',
      year: 2021,
      color: 'Silver',
      vehicleType: 'PICKUP',
      registrationNumber: 'AFZ-4821',
      maxWeightKg: 120,
      maxVolumeCm3: 600000,
      isOwnerAuthorized: true,
      verificationStatus: VerificationStatus.APPROVED,
      isActive: true,
      documents: [],
      verificationHistory: [],
      createdAt: now,
    });

    const hre = ZIMBABWE_HUBS.find((h) => h.code === 'HRE')!;
    const cgt = ZIMBABWE_HUBS.find((h) => h.code === 'CGT')!;
    const kdm = ZIMBABWE_HUBS.find((h) => h.code === 'KDM')!;
    const kkw = ZIMBABWE_HUBS.find((h) => h.code === 'KKW')!;
    const gwr = ZIMBABWE_HUBS.find((h) => h.code === 'GWR')!;
    const byo = ZIMBABWE_HUBS.find((h) => h.code === 'BYO')!;

    const dep = new Date(Date.now() + 24 * 3600 * 1000);
    const arr = new Date(dep.getTime() + 6 * 3600 * 1000);
    const tripId = '00000000-0000-4000-8000-000000000100';
    const waypoints = [hre, cgt, kdm, kkw, gwr, byo];

    this.store.trips.set(tripId, {
      id: tripId,
      travellerId,
      vehicleId,
      origin: hre,
      destination: byo,
      intermediateStops: [cgt, kdm, kkw, gwr],
      waypoints,
      baseDistanceKm: 439,
      departureTime: dep.toISOString(),
      estimatedArrivalTime: arr.toISOString(),
      availableWeightKg: 90,
      availableVolumeCm3: 450000,
      maxDetourKm: 45,
      acceptedCategoryIds: Array.from(this.store.categories.keys()),
      pickupPreferences: 'Harare CBD / Belvedere pickup before 07:30',
      deliveryPreferences: 'Main highway drop points along A5',
      status: TripStatus.PUBLISHED,
      stops: waypoints.map((loc, i) => ({
        id: crypto.randomUUID(),
        tripId,
        kind: i === 0 ? 'ORIGIN' : i === waypoints.length - 1 ? 'DESTINATION' : 'WAYPOINT',
        location: loc,
        sequenceOrder: i + 1,
      })),
      createdAt: now,
    });
  }
}
