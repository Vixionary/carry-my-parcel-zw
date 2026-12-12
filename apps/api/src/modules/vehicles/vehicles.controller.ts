import {
  Body,
  ConflictException,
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
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import crypto from 'node:crypto';
import { VerificationStatus } from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService, type VehicleEntity } from '../../database/store.service';

class CreateVehicleDto {
  @IsString()
  make: string;

  @IsString()
  model: string;

  @IsInt()
  @Min(1985)
  @Max(2030)
  year: number;

  @IsString()
  color: string;

  @IsIn(['SEDAN', 'HATCHBACK', 'SUV', 'PICKUP', 'VAN', 'MINIBUS', 'TRUCK'])
  vehicleType: string;

  @IsString()
  registrationNumber: string;

  @IsNumber()
  @Min(5)
  @Max(5000)
  maxWeightKg: number;

  @IsInt()
  @Min(10000)
  maxVolumeCm3: number;

  @IsOptional()
  @IsBoolean()
  isOwnerAuthorized?: boolean;

  @IsOptional()
  @IsString()
  insuranceExpiresAt?: string;

  @IsOptional()
  @IsString()
  roadworthyExpiresAt?: string;
}

class AddVehicleDocumentDto {
  @IsIn(['REGISTRATION_BOOK', 'INSURANCE', 'ROADWORTHINESS', 'OWNER_AUTHORIZATION', 'PHOTO'])
  documentType: 'REGISTRATION_BOOK' | 'INSURANCE' | 'ROADWORTHINESS' | 'OWNER_AUTHORIZATION' | 'PHOTO';

  @IsString()
  storageKey: string;

  @IsString()
  mimeType: string;

  @IsOptional()
  @IsString()
  expiresAt?: string;
}

@ApiTags('Vehicles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly store: MarketplaceStoreService) {}

  @Post()
  create(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateVehicleDto) {
    const plate = dto.registrationNumber.trim().toUpperCase();
    for (const v of this.store.vehicles.values()) {
      if (v.registrationNumber === plate) {
        throw new ConflictException({
          code: 'VEHICLE_ALREADY_REGISTERED',
          message: `Vehicle plate ${plate} is already registered.`,
        });
      }
    }

    const vehicle: VehicleEntity = {
      id: crypto.randomUUID(),
      ownerId: auth.sub,
      make: dto.make.trim(),
      model: dto.model.trim(),
      year: dto.year,
      color: dto.color.trim(),
      vehicleType: dto.vehicleType,
      registrationNumber: plate,
      maxWeightKg: dto.maxWeightKg,
      maxVolumeCm3: dto.maxVolumeCm3,
      isOwnerAuthorized: dto.isOwnerAuthorized ?? true,
      insuranceExpiresAt: dto.insuranceExpiresAt,
      roadworthyExpiresAt: dto.roadworthyExpiresAt,
      verificationStatus: VerificationStatus.PENDING,
      isActive: true,
      documents: [],
      verificationHistory: [],
      createdAt: new Date().toISOString(),
    };

    this.store.vehicles.set(vehicle.id, vehicle);
    return vehicle;
  }

  @Get()
  listMine(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.vehicles.values()).filter((v) => v.ownerId === auth.sub);
  }

  @Get(':id')
  getOne(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const v = this.store.vehicles.get(id);
    if (!v) throw new NotFoundException('Vehicle not found.');
    if (v.ownerId !== auth.sub) throw new ForbiddenException('Not your vehicle.');
    return v;
  }

  @Patch(':id')
  update(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: Partial<CreateVehicleDto>,
  ) {
    const v = this.store.vehicles.get(id);
    if (!v) throw new NotFoundException('Vehicle not found.');
    if (v.ownerId !== auth.sub) throw new ForbiddenException('Not your vehicle.');

    if (dto.color) v.color = dto.color;
    if (dto.maxWeightKg) v.maxWeightKg = dto.maxWeightKg;
    if (dto.maxVolumeCm3) v.maxVolumeCm3 = dto.maxVolumeCm3;
    if (dto.insuranceExpiresAt) v.insuranceExpiresAt = dto.insuranceExpiresAt;
    if (dto.roadworthyExpiresAt) v.roadworthyExpiresAt = dto.roadworthyExpiresAt;
    return v;
  }

  @Post(':id/documents')
  addDocument(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: AddVehicleDocumentDto,
  ) {
    const v = this.store.vehicles.get(id);
    if (!v) throw new NotFoundException('Vehicle not found.');
    if (v.ownerId !== auth.sub) throw new ForbiddenException('Not your vehicle.');

    const doc = {
      id: crypto.randomUUID(),
      documentType: dto.documentType,
      storageKey: dto.storageKey,
      mimeType: dto.mimeType,
      status: VerificationStatus.PENDING,
      expiresAt: dto.expiresAt,
      uploadedAt: new Date().toISOString(),
    };
    v.documents.push(doc);
    return doc;
  }
}
