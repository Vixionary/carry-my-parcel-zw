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
import { IsBoolean, IsEnum, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';
import crypto from 'node:crypto';
import { ParcelStatus, UrgencyLevel, type GeoPoint } from '@cmp/types';
import {
  calculateVolumeCm3,
  isValidZimbabwePhone,
  normalizeZimbabwePhone,
  screenParcelForProhibitedItems,
} from '@cmp/shared';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService, type ParcelEntity } from '../../database/store.service';
import { MatchingService } from '../matching/matching.service';

class CreateParcelDto {
  @IsOptional()
  @IsString()
  businessId?: string;

  @IsString()
  categoryId: string;

  @IsObject()
  pickup: GeoPoint;

  @IsObject()
  dropoff: GeoPoint;

  @IsObject()
  recipient: {
    fullName: string;
    phone: string;
    alternatePhone?: string;
    email?: string;
    deliveryNotes?: string;
  };

  @IsString()
  title: string;

  @IsString()
  description: string;

  @IsNumber()
  @Min(0.1)
  weightKg: number;

  @IsNumber()
  @Min(1)
  lengthCm: number;

  @IsNumber()
  @Min(1)
  widthCm: number;

  @IsNumber()
  @Min(1)
  heightCm: number;

  @IsNumber()
  @Min(0)
  declaredValueUsd: number;

  @IsOptional()
  @IsEnum(UrgencyLevel)
  urgency?: UrgencyLevel;

  @IsString()
  preferredDeliveryDate: string;

  @IsOptional()
  @IsString()
  pickupInstructions?: string;

  @IsOptional()
  @IsString()
  deliveryInstructions?: string;

  @IsBoolean()
  declarationAccepted: boolean;
}

class AttachImageDto {
  @IsString()
  url: string;
}

@ApiTags('Parcels')
@Controller('parcels')
export class ParcelsController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly matching: MatchingService,
  ) {}

  @Get('categories')
  getCategories() {
    return {
      categories: Array.from(this.store.categories.values()).filter((c) => c.isPermitted),
      prohibitedItems: Array.from(this.store.prohibitedItems.values()).filter((p) => p.isActive),
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  create(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateParcelDto) {
    if (!dto.declarationAccepted) {
      throw new BadRequestException({
        code: 'DECLARATION_REQUIRED',
        message: 'You must accept the Carry My Parcel ZW safety and non-prohibited goods declaration.',
      });
    }

    const category = this.store.categories.get(dto.categoryId);
    if (!category || !category.isPermitted) {
      throw new BadRequestException({
        code: 'INVALID_PARCEL_CATEGORY',
        message: 'Selected parcel category is invalid or not permitted.',
      });
    }

    const extraKeywords = Array.from(this.store.prohibitedItems.values())
      .filter((p) => p.isActive)
      .map((p) => p.keyword);

    const safetyCheck = screenParcelForProhibitedItems(
      `${dto.title} ${dto.description}`,
      extraKeywords,
    );
    if (!safetyCheck.allowed) {
      throw new BadRequestException({
        code: 'PROHIBITED_ITEM_DETECTED',
        message: `Parcel rejected under Prohibited Goods Policy. Restricted terms detected: ${safetyCheck.matchedTerms.join(', ')}.`,
      });
    }

    const recipientPhone = normalizeZimbabwePhone(dto.recipient?.phone || '');
    if (!isValidZimbabwePhone(recipientPhone)) {
      throw new BadRequestException({
        code: 'INVALID_RECIPIENT_PHONE',
        message: 'Recipient phone must be a valid Zimbabwean mobile number for Delivery OTP.',
      });
    }

    const parcel: ParcelEntity = {
      id: crypto.randomUUID(),
      trackingCode: this.crypto.generateReference('CMP-ZW'),
      senderId: auth.sub,
      businessId: dto.businessId,
      categoryId: category.id,
      pickup: dto.pickup,
      dropoff: dto.dropoff,
      recipient: {
        fullName: dto.recipient.fullName.trim(),
        phoneE164: recipientPhone,
        alternatePhone: dto.recipient.alternatePhone,
        email: dto.recipient.email,
        deliveryNotes: dto.recipient.deliveryNotes,
      },
      title: dto.title.trim(),
      description: dto.description.trim(),
      weightKg: dto.weightKg,
      lengthCm: dto.lengthCm,
      widthCm: dto.widthCm,
      heightCm: dto.heightCm,
      volumeCm3: calculateVolumeCm3(dto.lengthCm, dto.widthCm, dto.heightCm),
      declaredValueUsd: dto.declaredValueUsd,
      urgency: dto.urgency ?? UrgencyLevel.STANDARD,
      preferredDeliveryDate: new Date(dto.preferredDeliveryDate).toISOString(),
      pickupInstructions: dto.pickupInstructions,
      deliveryInstructions: dto.deliveryInstructions,
      declarationAccepted: true,
      imageUrls: [],
      status: ParcelStatus.OPEN,
      createdAt: new Date().toISOString(),
    };

    this.store.parcels.set(parcel.id, parcel);

    // Mechanism 1: immediately compute compatible journeys
    const matches = this.matching.findMatchingTripsForParcel(parcel.id);
    if (matches.length > 0) {
      parcel.status = ParcelStatus.MATCHED;
    }

    return {
      parcel,
      instantMatchesCount: matches.length,
      instantMatches: matches,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('mine')
  listMine(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.parcels.values()).filter((p) => p.senderId === auth.sub);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id')
  getOne(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const parcel = this.store.parcels.get(id);
    if (!parcel) throw new NotFoundException('Parcel not found.');
    return parcel;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/images')
  attachImage(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: AttachImageDto,
  ) {
    const parcel = this.store.parcels.get(id);
    if (!parcel) throw new NotFoundException('Parcel not found.');
    if (parcel.senderId !== auth.sub) throw new ForbiddenException('Not your parcel.');
    parcel.imageUrls.push(dto.url);
    return parcel;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id/matches')
  getMatches(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const parcel = this.store.parcels.get(id);
    if (!parcel) throw new NotFoundException('Parcel not found.');
    if (parcel.senderId !== auth.sub) throw new ForbiddenException('Not your parcel.');
    return this.matching.findMatchingTripsForParcel(id);
  }
}
