import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import crypto from 'node:crypto';
import {
  BookingStatus,
  LedgerEntryType,
  NotificationChannel,
  PlatformRole,
  VerificationStatus,
  type MatchingWeights,
  type PricingRuleConfig,
} from '@cmp/types';
import {
  CurrentUser,
  JwtAuthGuard,
  RequireMfa,
  Roles,
  type AuthUserPayload,
} from '../../common/auth.guard';
import { MarketplaceStoreService } from '../../database/store.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { BookingsService } from '../bookings/bookings.service';

class VerificationDecisionDto {
  @IsEnum([VerificationStatus.APPROVED, VerificationStatus.REJECTED, VerificationStatus.SUSPENDED])
  decision: VerificationStatus.APPROVED | VerificationStatus.REJECTED | VerificationStatus.SUSPENDED;

  @IsOptional()
  @IsString()
  notes?: string;
}

class SuspendUserDto {
  @IsBoolean()
  suspended: boolean;

  @IsOptional()
  @IsString()
  reason?: string;
}

class ResolveDisputeDto {
  @IsEnum(['RESOLVED_REFUND', 'RESOLVED_RELEASE_PAYOUT', 'CLOSED'])
  resolutionStatus: 'RESOLVED_REFUND' | 'RESOLVED_RELEASE_PAYOUT' | 'CLOSED';

  @IsString()
  resolutionNotes: string;
}

class CreateCategoryDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsString()
  description: string;

  @IsNumber()
  priceMultiplier: number;

  @IsBoolean()
  isPermitted: boolean;
}

class CreateProhibitedItemDto {
  @IsString()
  name: string;

  @IsString()
  keyword: string;

  @IsString()
  reason: string;
}

@ApiTags('Administration & Pilot Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Roles(
  PlatformRole.SUPER_ADMIN,
  PlatformRole.OPS_ADMIN,
  PlatformRole.COMPLIANCE_ADMIN,
  PlatformRole.FINANCE_ADMIN,
  PlatformRole.SUPPORT_ADMIN,
)
@RequireMfa()
@Controller()
export class AdminController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly notifications: NotificationDispatcherService,
    private readonly bookingsService: BookingsService,
  ) {}

  @Get('admin/dashboard')
  getDashboard() {
    const users = Array.from(this.store.users.values());
    const bookings = Array.from(this.store.bookings.values());
    const parcels = Array.from(this.store.parcels.values());
    const trips = Array.from(this.store.trips.values());
    const disputes = Array.from(this.store.disputes.values());

    const totalRevenueUsd = this.store.ledgerEntries
      .filter((e) => e.entryType === LedgerEntryType.CUSTOMER_PAYMENT)
      .reduce((s, e) => s + e.amount, 0);

    const totalCommissionUsd = this.store.ledgerEntries
      .filter((e) => e.entryType === LedgerEntryType.PLATFORM_COMMISSION)
      .reduce((s, e) => s + e.amount, 0);

    const totalTravellerEarningsUsd = this.store.ledgerEntries
      .filter((e) => e.entryType === LedgerEntryType.TRAVELLER_EARNING)
      .reduce((s, e) => s + e.amount, 0);

    return {
      users: {
        total: users.length,
        activeSenders: new Set(parcels.map((p) => p.senderId)).size,
        activeTravellers: users.filter((u) => u.travellerStatus === VerificationStatus.APPROVED).length,
        pendingTravellerVerifications: users.filter((u) => u.travellerStatus === VerificationStatus.PENDING).length,
      },
      businesses: {
        total: this.store.businesses.size,
        pendingVerification: Array.from(this.store.businesses.values()).filter(
          (b) => b.verificationStatus === VerificationStatus.PENDING,
        ).length,
      },
      vehicles: {
        total: this.store.vehicles.size,
        pendingVerification: Array.from(this.store.vehicles.values()).filter(
          (v) => v.verificationStatus === VerificationStatus.PENDING,
        ).length,
      },
      marketplace: {
        totalJourneys: trips.length,
        totalParcelRequests: parcels.length,
        totalBookings: bookings.length,
        completedDeliveries: bookings.filter((b) => b.status === BookingStatus.COMPLETED).length,
        pendingDeliveries: bookings.filter((b) =>
          [
            BookingStatus.REQUESTED,
            BookingStatus.ACCEPTED,
            BookingStatus.PAYMENT_PENDING,
            BookingStatus.PAYMENT_CONFIRMED,
            BookingStatus.PICKUP_CONFIRMED,
            BookingStatus.IN_TRANSIT,
            BookingStatus.ARRIVED,
          ].includes(b.status),
        ).length,
        cancelledDeliveries: bookings.filter((b) => b.status === BookingStatus.CANCELLED).length,
        openDisputes: disputes.filter((d) => d.status === 'OPEN' || d.status === 'UNDER_REVIEW').length,
      },
      financials: {
        currency: 'USD',
        grossPaymentVolumeUsd: Number(totalRevenueUsd.toFixed(2)),
        platformCommissionUsd: Number(totalCommissionUsd.toFixed(2)),
        travellerEarningsUsd: Number(totalTravellerEarningsUsd.toFixed(2)),
      },
    };
  }

  @Get('admin/users')
  listUsers() {
    return Array.from(this.store.users.values()).map(({ passwordHash: _p, mfaSecretEncrypted: _m, ...u }) => u);
  }

  @Patch('admin/users/:id/suspension')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.COMPLIANCE_ADMIN)
  setSuspension(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') userId: string,
    @Body() dto: SuspendUserDto,
  ) {
    const user = this.store.users.get(userId);
    if (!user) throw new NotFoundException('User not found.');
    const before = { isSuspended: user.isSuspended, reason: user.suspensionReason };
    user.isSuspended = dto.suspended;
    user.suspensionReason = dto.suspended ? dto.reason : undefined;
    user.updatedAt = new Date().toISOString();

    this.store.recordAudit({
      actorId: auth.sub,
      action: dto.suspended ? 'USER_SUSPENDED' : 'USER_REINSTATED',
      entityType: 'User',
      entityId: userId,
      beforeJson: before,
      afterJson: { isSuspended: user.isSuspended, reason: user.suspensionReason },
    });

    const { passwordHash: _p, mfaSecretEncrypted: _m, ...safe } = user;
    return safe;
  }

  @Get('admin/verifications')
  listPendingVerifications() {
    return {
      travellers: Array.from(this.store.users.values())
        .filter((u) => u.travellerStatus === VerificationStatus.PENDING)
        .map(({ passwordHash: _p, mfaSecretEncrypted: _m, ...u }) => ({
          ...u,
          checks: Array.from(this.store.verificationChecks.values()).filter((c) => c.userId === u.id),
        })),
      vehicles: Array.from(this.store.vehicles.values()),
      businesses: Array.from(this.store.businesses.values()),
    };
  }

  @Post('admin/verifications/travellers/:userId/decision')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.COMPLIANCE_ADMIN)
  decideTraveller(
    @CurrentUser() auth: AuthUserPayload,
    @Param('userId') userId: string,
    @Body() dto: VerificationDecisionDto,
  ) {
    const user = this.store.users.get(userId);
    if (!user) throw new NotFoundException('Traveller not found.');

    const prev = user.travellerStatus;
    user.travellerStatus = dto.decision;
    if (dto.decision === VerificationStatus.APPROVED && !user.roles.includes(PlatformRole.TRAVELLER)) {
      user.roles.push(PlatformRole.TRAVELLER);
    }

    for (const check of this.store.verificationChecks.values()) {
      if (check.userId === userId && check.status === VerificationStatus.PENDING) {
        check.status = dto.decision;
        check.reviewerId = auth.sub;
        check.reviewNotes = dto.notes;
        check.reviewedAt = new Date().toISOString();
      }
    }

    this.store.recordAudit({
      actorId: auth.sub,
      action: 'TRAVELLER_VERIFICATION_DECISION',
      entityType: 'User',
      entityId: userId,
      beforeJson: { travellerStatus: prev },
      afterJson: { travellerStatus: dto.decision, notes: dto.notes },
    });

    this.notifications.send({
      userId,
      eventType: 'TRAVELLER_VERIFICATION_UPDATED',
      title: `Traveller Verification ${dto.decision}`,
      body:
        dto.decision === VerificationStatus.APPROVED
          ? 'Your identity & driving licence have been approved! You can now publish journeys with an approved vehicle.'
          : `Your traveller verification status changed to ${dto.decision}. ${dto.notes || ''}`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH, NotificationChannel.EMAIL],
    });

    const { passwordHash: _p, mfaSecretEncrypted: _m, ...safe } = user;
    return safe;
  }

  @Post('admin/vehicles/:vehicleId/decision')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.COMPLIANCE_ADMIN)
  decideVehicle(
    @CurrentUser() auth: AuthUserPayload,
    @Param('vehicleId') vehicleId: string,
    @Body() dto: VerificationDecisionDto,
  ) {
    const vehicle = this.store.vehicles.get(vehicleId);
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const fromStatus = vehicle.verificationStatus;
    vehicle.verificationStatus = dto.decision;
    vehicle.verificationHistory.push({
      fromStatus,
      toStatus: dto.decision,
      reviewerId: auth.sub,
      notes: dto.notes,
      createdAt: new Date().toISOString(),
    });

    this.store.recordAudit({
      actorId: auth.sub,
      action: 'VEHICLE_VERIFICATION_DECISION',
      entityType: 'Vehicle',
      entityId: vehicleId,
      beforeJson: { verificationStatus: fromStatus },
      afterJson: { verificationStatus: dto.decision, notes: dto.notes },
    });

    this.notifications.send({
      userId: vehicle.ownerId,
      eventType: 'VEHICLE_VERIFICATION_UPDATED',
      title: `Vehicle ${vehicle.registrationNumber} ${dto.decision}`,
      body:
        dto.decision === VerificationStatus.APPROVED
          ? `Your ${vehicle.make} ${vehicle.model} (${vehicle.registrationNumber}) is approved for journeys.`
          : `Vehicle verification updated to ${dto.decision}. ${dto.notes || ''}`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
    });

    return vehicle;
  }

  @Post('admin/businesses/:businessId/decision')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.COMPLIANCE_ADMIN)
  decideBusiness(
    @CurrentUser() auth: AuthUserPayload,
    @Param('businessId') businessId: string,
    @Body() dto: VerificationDecisionDto,
  ) {
    const business = this.store.businesses.get(businessId);
    if (!business) throw new NotFoundException('Business not found.');

    const prev = business.verificationStatus;
    business.verificationStatus = dto.decision;
    this.store.recordAudit({
      actorId: auth.sub,
      action: 'BUSINESS_VERIFICATION_DECISION',
      entityType: 'Business',
      entityId: businessId,
      beforeJson: { verificationStatus: prev },
      afterJson: { verificationStatus: dto.decision, notes: dto.notes },
    });
    return business;
  }

  @Get('admin/pricing-rules')
  listPricingRules() {
    return Array.from(this.store.pricingRules.values());
  }

  @Put('admin/pricing-rules')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.FINANCE_ADMIN)
  updatePricingRule(@CurrentUser() auth: AuthUserPayload, @Body() rule: PricingRuleConfig) {
    if (rule.minPrice >= rule.maxPrice) {
      throw new BadRequestException('minPrice must be less than maxPrice.');
    }
    const existing = this.store.pricingRules.get(rule.id);
    this.store.pricingRules.set(rule.id, rule);
    this.store.recordAudit({
      actorId: auth.sub,
      action: 'PRICING_RULE_UPDATED',
      entityType: 'PricingRule',
      entityId: rule.id,
      beforeJson: existing,
      afterJson: rule,
    });
    return rule;
  }

  @Post('admin/categories')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.OPS_ADMIN)
  createCategory(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateCategoryDto) {
    const id = `cat-${dto.code.toLowerCase()}`;
    const cat = { id, ...dto, requiresReview: false };
    this.store.categories.set(id, cat);
    this.store.recordAudit({
      actorId: auth.sub,
      action: 'PARCEL_CATEGORY_UPSERTED',
      entityType: 'ParcelCategory',
      entityId: id,
      afterJson: cat,
    });
    return cat;
  }

  @Post('admin/prohibited-items')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.OPS_ADMIN, PlatformRole.COMPLIANCE_ADMIN)
  addProhibitedItem(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateProhibitedItemDto) {
    const id = crypto.randomUUID();
    const item = {
      id,
      name: dto.name.toUpperCase(),
      keyword: dto.keyword.toLowerCase(),
      reason: dto.reason,
      severity: 'BLOCK' as const,
      isActive: true,
    };
    this.store.prohibitedItems.set(id, item);
    this.store.recordAudit({
      actorId: auth.sub,
      action: 'PROHIBITED_ITEM_ADDED',
      entityType: 'ProhibitedItem',
      entityId: id,
      afterJson: item,
    });
    return item;
  }

  @Get('admin/settings/matching-weights')
  getMatchingWeights() {
    return this.store.matchingWeights;
  }

  @Put('admin/settings/matching-weights')
  @Roles(PlatformRole.SUPER_ADMIN)
  updateMatchingWeights(@CurrentUser() auth: AuthUserPayload, @Body() weights: MatchingWeights) {
    const before = { ...this.store.matchingWeights };
    this.store.matchingWeights = weights;
    this.store.recordAudit({
      actorId: auth.sub,
      action: 'MATCHING_WEIGHTS_UPDATED',
      entityType: 'SystemSetting',
      entityId: 'matching.weights',
      beforeJson: before,
      afterJson: weights,
    });
    return weights;
  }

  @Get('admin/bookings')
  listAllBookings() {
    return Array.from(this.store.bookings.values());
  }

  @Get('admin/ledger')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.FINANCE_ADMIN)
  listLedger() {
    return this.store.ledgerEntries;
  }

  @Get('admin/disputes')
  listDisputes() {
    return Array.from(this.store.disputes.values());
  }

  @Patch('admin/disputes/:id')
  @Roles(PlatformRole.SUPER_ADMIN, PlatformRole.SUPPORT_ADMIN)
  resolveDispute(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ResolveDisputeDto,
  ) {
    const dispute = this.store.disputes.get(id);
    if (!dispute) throw new NotFoundException('Dispute not found.');
    dispute.status = dto.resolutionStatus;
    dispute.resolution = dto.resolutionNotes;
    dispute.resolvedById = auth.sub;
    dispute.resolvedAt = new Date().toISOString();

    const booking = this.store.bookings.get(dispute.bookingId);
    if (booking && booking.status === BookingStatus.DISPUTED) {
      this.bookingsService.transitionStatus({
        booking,
        to:
          dto.resolutionStatus === 'RESOLVED_REFUND'
            ? BookingStatus.REFUND_PENDING
            : BookingStatus.COMPLETED,
        actor: 'ADMIN',
        actorId: auth.sub,
        reason: dto.resolutionNotes,
      });
    }

    this.store.recordAudit({
      actorId: auth.sub,
      action: 'DISPUTE_RESOLVED',
      entityType: 'Dispute',
      entityId: id,
      afterJson: dispute,
    });

    return dispute;
  }

  @Get('admin/audit-logs')
  listAuditLogs() {
    return [...this.store.auditLogs].reverse();
  }

  /** Real operational Pilot Corridor KPIs (zero fabricated figures) */
  @Get('analytics/pilot')
  getPilotAnalytics() {
    const users = Array.from(this.store.users.values());
    const verifiedTravellers = users.filter((u) => u.travellerStatus === VerificationStatus.APPROVED).length;
    const parcels = Array.from(this.store.parcels.values());
    const bookings = Array.from(this.store.bookings.values());

    const matchedParcels = parcels.filter((p) => p.status !== 'OPEN').length;
    const acceptedBookings = bookings.filter((b) =>
      ![BookingStatus.REQUESTED, BookingStatus.MATCHED, BookingStatus.REJECTED, BookingStatus.EXPIRED].includes(b.status),
    ).length;
    const completedBookings = bookings.filter((b) => b.status === BookingStatus.COMPLETED);
    const cancelledBookings = bookings.filter((b) => b.status === BookingStatus.CANCELLED).length;
    const disputedBookings = bookings.filter((b) => b.status === BookingStatus.DISPUTED).length;

    const totalOrderValue = completedBookings.reduce((s, b) => s + b.agreedPrice, 0);
    const senderCounts = new Map<string, number>();
    for (const p of parcels) {
      senderCounts.set(p.senderId, (senderCounts.get(p.senderId) || 0) + 1);
    }
    const repeatSenders = Array.from(senderCounts.values()).filter((c) => c > 1).length;

    return {
      corridor: 'Harare -> Chegutu -> Kadoma -> Kwekwe -> Gweru -> Bulawayo',
      pilotTargets: {
        verifiedTravellers: 100,
        parcelRequests: 300,
        completedDeliveries: 200,
        deliverySuccessRatePct: 90,
        matchRatePct: 70,
        maxDisputeRatePct: 3,
      },
      actualMetrics: {
        totalRegisteredUsers: users.length,
        verifiedTravellers,
        parcelRequests: parcels.length,
        matchRatePct: parcels.length ? Number(((matchedParcels / parcels.length) * 100).toFixed(1)) : 0,
        bookingAcceptanceRatePct: bookings.length
          ? Number(((acceptedBookings / bookings.length) * 100).toFixed(1))
          : 0,
        completedDeliveries: completedBookings.length,
        deliverySuccessRatePct: acceptedBookings
          ? Number(((completedBookings.length / acceptedBookings) * 100).toFixed(1))
          : 0,
        cancellationRatePct: bookings.length
          ? Number(((cancelledBookings / bookings.length) * 100).toFixed(1))
          : 0,
        disputeRatePct: bookings.length
          ? Number(((disputedBookings / bookings.length) * 100).toFixed(1))
          : 0,
        averageOrderValueUsd: completedBookings.length
          ? Number((totalOrderValue / completedBookings.length).toFixed(2))
          : 0,
        repeatCustomerRatePct: senderCounts.size
          ? Number(((repeatSenders / senderCounts.size) * 100).toFixed(1))
          : 0,
      },
    };
  }
}
