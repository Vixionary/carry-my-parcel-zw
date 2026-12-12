import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AccountStatus,
  OtpChannel,
  type AccountVerificationStatusDto,
} from '@cmp/types';
import { isValidZimbabwePhone, normalizeZimbabwePhone } from '@cmp/shared';
import { MarketplaceStoreService } from '../../database/store.service';
import { OtpService } from './otp.service';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class AccountVerificationService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly otpService: OtpService,
  ) {}

  getVerificationStatus(userId: string): AccountVerificationStatusDto {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found.' });
    }

    const bothVerified = user.emailVerified && user.phoneVerified;
    let recommendedNextChannel: OtpChannel | null = null;
    if (!bothVerified) {
      if (!user.emailVerified) recommendedNextChannel = OtpChannel.EMAIL;
      else if (!user.phoneVerified) recommendedNextChannel = OtpChannel.SMS;
    }

    return {
      email: user.email,
      phoneE164: user.phoneE164,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      phoneVerifiedAt: user.phoneVerifiedAt ?? null,
      accountStatus: user.isSuspended ? AccountStatus.SUSPENDED : user.accountStatus,
      bothVerified,
      recommendedNextChannel,
      cooldownRemainingSeconds: {
        EMAIL: this.otpService.getCooldownRemainingSeconds(userId, OtpChannel.EMAIL),
        SMS: this.otpService.getCooldownRemainingSeconds(userId, OtpChannel.SMS),
      },
      travellerStatus: user.travellerStatus,
    };
  }

  /**
   * Updates user's email and/or Zimbabwe phone number.
   * Immediately resets verification state for any changed contact and invalidates pending OTPs.
   */
  updateContact(userId: string, input: { email?: string; phone?: string }) {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found.' });
    }

    const changedChannels: OtpChannel[] = [];

    if (input.email !== undefined) {
      const nextEmail = input.email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(nextEmail)) {
        throw new BadRequestException({ code: 'INVALID_EMAIL', message: 'Invalid email address.' });
      }
      if (nextEmail !== user.email) {
        const taken = Array.from(this.store.users.values()).some(
          (u) => u.id !== userId && u.email === nextEmail,
        );
        if (taken) {
          throw new ConflictException({
            code: 'CONTACT_IN_USE',
            message: 'Unable to update to that email address.',
          });
        }
        user.email = nextEmail;
        user.emailVerified = false;
        user.emailVerifiedAt = undefined;
        this.otpService.invalidateActiveOtps(userId, OtpChannel.EMAIL);
        changedChannels.push(OtpChannel.EMAIL);
      }
    }

    if (input.phone !== undefined) {
      const nextPhone = normalizeZimbabwePhone(input.phone);
      if (!isValidZimbabwePhone(nextPhone)) {
        throw new BadRequestException({
          code: 'INVALID_ZW_PHONE',
          message: 'Please provide a valid Zimbabwean mobile number (+263...).',
        });
      }
      if (nextPhone !== user.phoneE164) {
        const taken = Array.from(this.store.users.values()).some(
          (u) => u.id !== userId && u.phoneE164 === nextPhone,
        );
        if (taken) {
          throw new ConflictException({
            code: 'CONTACT_IN_USE',
            message: 'Unable to update to that phone number.',
          });
        }
        user.phoneE164 = nextPhone;
        user.phoneVerified = false;
        user.phoneVerifiedAt = undefined;
        this.otpService.invalidateActiveOtps(userId, OtpChannel.SMS);
        changedChannels.push(OtpChannel.SMS);
      }
    }

    if (!user.emailVerified && !user.phoneVerified && user.accountStatus === AccountStatus.ACTIVE) {
      user.accountStatus = AccountStatus.PENDING_VERIFICATION;
    }
    user.updatedAt = new Date().toISOString();

    if (changedChannels.length > 0) {
      this.store.recordAudit({
        actorId: userId,
        action: 'CONTACT_UPDATED_REVERIFICATION_REQUIRED',
        entityType: 'User',
        entityId: userId,
        afterJson: { changedChannels },
      });
    }

    return {
      changedChannels,
      verificationStatus: this.getVerificationStatus(userId),
    };
  }
}
