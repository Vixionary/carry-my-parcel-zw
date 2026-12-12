import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString } from 'class-validator';
import crypto from 'node:crypto';
import { VerificationStatus } from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService } from '../../database/store.service';
import { StorageService } from '../storage/storage.service';

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @IsOptional()
  @IsIn(['USD', 'ZiG'])
  preferredCurrency?: 'USD' | 'ZiG';
}

class SubmitVerificationDto {
  @IsIn(['NATIONAL_ID', 'DRIVING_LICENCE', 'SELFIE'])
  checkType: 'NATIONAL_ID' | 'DRIVING_LICENCE' | 'SELFIE';

  @IsString()
  documentNumber: string;

  @IsString()
  documentUrl: string;
}

class SignedUploadDto {
  @IsIn(['kyc', 'vehicle', 'parcel', 'evidence'])
  scope: 'kyc' | 'vehicle' | 'parcel' | 'evidence';

  @IsString()
  mimeType: string;

  @IsNumber()
  sizeBytes: number;
}

@ApiTags('Users & Identity Verification')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class UsersController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly storage: StorageService,
  ) {}

  @Get('users/profile')
  getProfile(@CurrentUser() auth: AuthUserPayload) {
    const user = this.store.users.get(auth.sub);
    if (!user) throw new NotFoundException('User not found.');
    const { passwordHash: _p, mfaSecretEncrypted: _m, ...safe } = user;
    return safe;
  }

  @Patch('users/profile')
  updateProfile(@CurrentUser() auth: AuthUserPayload, @Body() dto: UpdateProfileDto) {
    const user = this.store.users.get(auth.sub);
    if (!user) throw new NotFoundException('User not found.');
    if (dto.firstName) user.firstName = dto.firstName.trim();
    if (dto.lastName) user.lastName = dto.lastName.trim();
    if (dto.avatarUrl !== undefined) user.avatarUrl = dto.avatarUrl;
    if (dto.preferredCurrency) user.preferredCurrency = dto.preferredCurrency;
    user.updatedAt = new Date().toISOString();
    const { passwordHash: _p, mfaSecretEncrypted: _m, ...safe } = user;
    return safe;
  }

  @Post('verifications/identity')
  submitIdentity(@CurrentUser() auth: AuthUserPayload, @Body() dto: SubmitVerificationDto) {
    const user = this.store.users.get(auth.sub);
    if (!user) throw new NotFoundException('User not found.');

    const check = {
      id: crypto.randomUUID(),
      userId: auth.sub,
      checkType: dto.checkType,
      documentNumber: dto.documentNumber.trim(),
      documentUrl: dto.documentUrl,
      status: VerificationStatus.PENDING,
      createdAt: new Date().toISOString(),
    };

    this.store.verificationChecks.set(check.id, check);
    if (user.travellerStatus === VerificationStatus.UNSUBMITTED || user.travellerStatus === VerificationStatus.REJECTED) {
      user.travellerStatus = VerificationStatus.PENDING;
      user.updatedAt = new Date().toISOString();
    }
    return check;
  }

  @Get('verifications/status')
  getVerificationStatus(@CurrentUser() auth: AuthUserPayload) {
    const user = this.store.users.get(auth.sub);
    if (!user) throw new NotFoundException('User not found.');
    const checks = Array.from(this.store.verificationChecks.values()).filter(
      (c) => c.userId === auth.sub,
    );
    return {
      travellerStatus: user.travellerStatus,
      checks,
    };
  }

  @Post('storage/signed-upload')
  requestUpload(@CurrentUser() auth: AuthUserPayload, @Body() dto: SignedUploadDto) {
    return this.storage.createSignedUpload({
      scope: dto.scope,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
      ownerId: auth.sub,
    });
  }
}
