import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import crypto from 'node:crypto';
import {
  BookingStatus,
  BusinessRole,
  ParcelStatus,
  PlatformRole,
  UrgencyLevel,
  VerificationStatus,
} from '@cmp/types';
import {
  calculateVolumeCm3,
  isValidZimbabwePhone,
  normalizeZimbabwePhone,
  screenParcelForProhibitedItems,
  ZIMBABWE_HUBS,
} from '@cmp/shared';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService } from '../../database/store.service';

class CreateBusinessDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  vatNumber?: string;

  @IsOptional()
  @IsString()
  industry?: string;

  @IsEmail()
  billingEmail: string;

  @IsString()
  phone: string;

  @IsString()
  address: string;

  @IsString()
  city: string;
}

class InviteEmployeeDto {
  @IsEmail()
  email: string;

  @IsEnum(BusinessRole)
  role: BusinessRole;
}

class AcceptInviteDto {
  @IsString()
  token: string;
}

class UpdateMemberRoleDto {
  @IsEnum(BusinessRole)
  role: BusinessRole;
}

class BulkParcelRowDto {
  title: string;
  description: string;
  categoryCode: string;
  pickupCity: string;
  dropoffCity: string;
  recipientName: string;
  recipientPhone: string;
  weightKg: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  declaredValueUsd?: number;
  preferredDeliveryDate?: string;
}

class BulkCreateParcelsDto {
  @IsOptional()
  @IsArray()
  rows?: BulkParcelRowDto[];

  @IsOptional()
  @IsString()
  csvContent?: string;
}

@ApiTags('Business Portal')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
  ) {}

  private requireBusinessRole(businessId: string, userId: string, allowedRoles: BusinessRole[]) {
    const member = Array.from(this.store.businessMembers.values()).find(
      (m) => m.businessId === businessId && m.userId === userId && m.isActive,
    );
    if (!member) {
      throw new ForbiddenException({ code: 'NOT_BUSINESS_MEMBER', message: 'Not a member of this business.' });
    }
    if (!allowedRoles.includes(member.role)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_BUSINESS_ROLE',
        message: `Business role ${member.role} cannot perform this action.`,
      });
    }
    return member;
  }

  @Post()
  createBusiness(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateBusinessDto) {
    const phoneE164 = normalizeZimbabwePhone(dto.phone);
    if (!isValidZimbabwePhone(phoneE164)) {
      throw new BadRequestException('Invalid Zimbabwe business phone number.');
    }

    const business = {
      id: crypto.randomUUID(),
      name: dto.name.trim(),
      registrationNumber: dto.registrationNumber?.trim(),
      vatNumber: dto.vatNumber?.trim(),
      industry: dto.industry?.trim(),
      billingEmail: dto.billingEmail.trim().toLowerCase(),
      phoneE164,
      address: dto.address.trim(),
      city: dto.city.trim(),
      verificationStatus: VerificationStatus.PENDING,
      discountPct: 0,
      apiIntegrationReady: true,
      createdAt: new Date().toISOString(),
    };
    this.store.businesses.set(business.id, business);

    const member = {
      id: crypto.randomUUID(),
      businessId: business.id,
      userId: auth.sub,
      role: BusinessRole.OWNER,
      isActive: true,
      joinedAt: new Date().toISOString(),
    };
    this.store.businessMembers.set(member.id, member);

    const user = this.store.users.get(auth.sub);
    if (user && !user.roles.includes(PlatformRole.BUSINESS_USER)) {
      user.roles.push(PlatformRole.BUSINESS_USER);
    }

    return { business, membership: member };
  }

  @Get()
  listMyBusinesses(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.businessMembers.values())
      .filter((m) => m.userId === auth.sub && m.isActive)
      .map((m) => ({
        role: m.role,
        business: this.store.businesses.get(m.businessId),
      }));
  }

  @Get(':id/members')
  listMembers(@CurrentUser() auth: AuthUserPayload, @Param('id') businessId: string) {
    this.requireBusinessRole(businessId, auth.sub, Object.values(BusinessRole));
    return Array.from(this.store.businessMembers.values())
      .filter((m) => m.businessId === businessId)
      .map((m) => {
        const u = this.store.users.get(m.userId);
        return {
          ...m,
          email: u?.email,
          fullName: u ? `${u.firstName} ${u.lastName}` : 'Unknown',
        };
      });
  }

  @Post(':id/invitations')
  inviteEmployee(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') businessId: string,
    @Body() dto: InviteEmployeeDto,
  ) {
    this.requireBusinessRole(businessId, auth.sub, [BusinessRole.OWNER, BusinessRole.ADMIN]);
    const rawToken = crypto.randomBytes(24).toString('hex');
    const invite = {
      id: crypto.randomUUID(),
      businessId,
      email: dto.email.trim().toLowerCase(),
      role: dto.role,
      tokenHash: this.crypto.sha256(rawToken),
      invitedBy: auth.sub,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    this.store.businessInvitations.set(invite.id, invite);
    return {
      invitationId: invite.id,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      invitationToken: rawToken,
    };
  }

  @Post('invitations/accept')
  acceptInvite(@CurrentUser() auth: AuthUserPayload, @Body() dto: AcceptInviteDto) {
    const tokenHash = this.crypto.sha256(dto.token);
    const invite = Array.from(this.store.businessInvitations.values()).find(
      (i) => i.tokenHash === tokenHash && !i.acceptedAt,
    );
    if (!invite) throw new NotFoundException('Invitation not found or already accepted.');
    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Invitation has expired.');
    }

    invite.acceptedAt = new Date().toISOString();
    const member = {
      id: crypto.randomUUID(),
      businessId: invite.businessId,
      userId: auth.sub,
      role: invite.role,
      isActive: true,
      joinedAt: new Date().toISOString(),
    };
    this.store.businessMembers.set(member.id, member);
    return member;
  }

  @Patch(':id/members/:memberId')
  updateMemberRole(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') businessId: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    this.requireBusinessRole(businessId, auth.sub, [BusinessRole.OWNER, BusinessRole.ADMIN]);
    const member = this.store.businessMembers.get(memberId);
    if (!member || member.businessId !== businessId) {
      throw new NotFoundException('Business member not found.');
    }
    member.role = dto.role;
    return member;
  }

  @Post(':id/parcels/bulk')
  bulkCreateParcels(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') businessId: string,
    @Body() dto: BulkCreateParcelsDto,
  ) {
    this.requireBusinessRole(businessId, auth.sub, [
      BusinessRole.OWNER,
      BusinessRole.ADMIN,
      BusinessRole.OPERATIONS_MANAGER,
      BusinessRole.DISPATCH_OFFICER,
    ]);

    const rows: BulkParcelRowDto[] = [...(dto.rows ?? [])];
    if (dto.csvContent) {
      const lines = dto.csvContent
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim());
        if (cols.length >= 8) {
          rows.push({
            title: cols[0],
            description: cols[1],
            categoryCode: cols[2] || 'BUSINESS_SUPPLIES',
            pickupCity: cols[3],
            dropoffCity: cols[4],
            recipientName: cols[5],
            recipientPhone: cols[6],
            weightKg: Number(cols[7]) || 2,
            declaredValueUsd: Number(cols[8]) || 50,
          });
        }
      }
    }

    if (rows.length === 0) {
      throw new BadRequestException('Provide at least one parcel row or CSV content.');
    }

    const created = [];
    const rejected: Array<{ index: number; reason: string }> = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx];
      const safety = screenParcelForProhibitedItems(`${row.title} ${row.description}`);
      if (!safety.allowed) {
        rejected.push({ index: idx, reason: `Prohibited item detected: ${safety.matchedTerms.join(', ')}` });
        continue;
      }

      const pickupHub = ZIMBABWE_HUBS.find(
        (h) => h.city.toLowerCase() === row.pickupCity.toLowerCase(),
      );
      const dropoffHub = ZIMBABWE_HUBS.find(
        (h) => h.city.toLowerCase() === row.dropoffCity.toLowerCase(),
      );
      if (!pickupHub || !dropoffHub) {
        rejected.push({ index: idx, reason: `Unknown pickup or destination city (${row.pickupCity} -> ${row.dropoffCity}).` });
        continue;
      }

      const category =
        Array.from(this.store.categories.values()).find(
          (c) => c.code === (row.categoryCode || 'BUSINESS_SUPPLIES').toUpperCase(),
        ) ?? Array.from(this.store.categories.values())[0];

      const lengthCm = row.lengthCm ?? 30;
      const widthCm = row.widthCm ?? 25;
      const heightCm = row.heightCm ?? 20;

      const parcel = {
        id: crypto.randomUUID(),
        trackingCode: this.crypto.generateReference('CMP-ZW'),
        senderId: auth.sub,
        businessId,
        categoryId: category.id,
        pickup: pickupHub,
        dropoff: dropoffHub,
        recipient: {
          fullName: row.recipientName,
          phoneE164: normalizeZimbabwePhone(row.recipientPhone),
        },
        title: row.title,
        description: row.description,
        weightKg: row.weightKg,
        lengthCm,
        widthCm,
        heightCm,
        volumeCm3: calculateVolumeCm3(lengthCm, widthCm, heightCm),
        declaredValueUsd: row.declaredValueUsd ?? 50,
        urgency: UrgencyLevel.STANDARD,
        preferredDeliveryDate: row.preferredDeliveryDate ?? new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        declarationAccepted: true,
        imageUrls: [],
        status: ParcelStatus.OPEN,
        createdAt: new Date().toISOString(),
      };
      this.store.parcels.set(parcel.id, parcel);
      created.push(parcel);
    }

    return {
      totalSubmitted: rows.length,
      createdCount: created.length,
      rejectedCount: rejected.length,
      created,
      rejected,
    };
  }

  @Get(':id/reports/summary')
  getReportsSummary(@CurrentUser() auth: AuthUserPayload, @Param('id') businessId: string) {
    this.requireBusinessRole(businessId, auth.sub, [
      BusinessRole.OWNER,
      BusinessRole.ADMIN,
      BusinessRole.OPERATIONS_MANAGER,
      BusinessRole.FINANCE_OFFICER,
      BusinessRole.READ_ONLY,
    ]);

    const business = this.store.businesses.get(businessId);
    const parcels = Array.from(this.store.parcels.values()).filter((p) => p.businessId === businessId);
    const parcelIds = new Set(parcels.map((p) => p.id));
    const bookings = Array.from(this.store.bookings.values()).filter((b) => parcelIds.has(b.parcelId));

    const totalSpendUsd = bookings
      .filter((b) =>
        [
          BookingStatus.PAYMENT_CONFIRMED,
          BookingStatus.PICKUP_CONFIRMED,
          BookingStatus.IN_TRANSIT,
          BookingStatus.ARRIVED,
          BookingStatus.DELIVERED,
          BookingStatus.COMPLETED,
        ].includes(b.status),
      )
      .reduce((sum, b) => sum + b.agreedPrice, 0);

    const completedCount = bookings.filter((b) => b.status === BookingStatus.COMPLETED).length;
    const activeCount = bookings.filter((b) =>
      [
        BookingStatus.ACCEPTED,
        BookingStatus.PAYMENT_CONFIRMED,
        BookingStatus.PICKUP_CONFIRMED,
        BookingStatus.IN_TRANSIT,
        BookingStatus.ARRIVED,
      ].includes(b.status),
    ).length;

    return {
      businessName: business?.name,
      totalParcels: parcels.length,
      totalBookings: bookings.length,
      activeDeliveries: activeCount,
      completedDeliveries: completedCount,
      totalExpenditureUsd: Number(totalSpendUsd.toFixed(2)),
      invoiceReadyRecords: bookings.map((b) => ({
        invoiceRef: `INV-${b.bookingRef}`,
        bookingRef: b.bookingRef,
        status: b.status,
        amountUsd: b.agreedPrice,
        createdAt: b.createdAt,
      })),
    };
  }
}
