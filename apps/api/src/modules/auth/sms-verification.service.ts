import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AccountStatus, OtpChannel } from '@cmp/types';
import { isValidZimbabwePhone, normalizeZimbabwePhone } from '@cmp/shared';
import { MarketplaceStoreService } from '../../database/store.service';
import { SmsProviderService } from './providers/sms-provider.adapter';
import { ACCOUNT_OTP_COOLDOWN_MS, ACCOUNT_OTP_EXPIRY_MS, OtpService } from './otp.service';

@Injectable()
export class SmsVerificationService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly otpService: OtpService,
    private readonly smsProvider: SmsProviderService,
  ) {}

  private maskPhone(phoneE164: string): string {
    return phoneE164.replace(/(\+263\d{2})\d{4}(\d{3})/, '$1****$2');
  }

  async sendSmsOtp(userId: string) {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    const normalized = normalizeZimbabwePhone(user.phoneE164);
    if (!isValidZimbabwePhone(normalized)) {
      throw new BadRequestException({
        code: 'INVALID_ZW_PHONE',
        message: 'A valid Zimbabwean E.164 mobile number (+263...) is required for SMS verification.',
      });
    }
    user.phoneE164 = normalized;

    const { record, plaintextCode } = this.otpService.issueOtp(
      userId,
      OtpChannel.SMS,
      user.phoneE164,
    );

    try {
      const delivery = await this.smsProvider.sendVerificationOtp({
        userId,
        toPhoneE164: user.phoneE164,
        code: plaintextCode,
        expiresMinutes: Math.round(ACCOUNT_OTP_EXPIRY_MS / 60000),
      });

      this.store.recordAudit({
        actorId: userId,
        action: 'SMS_OTP_SENT',
        entityType: 'User',
        entityId: userId,
        afterJson: { provider: delivery.provider },
      });

      // NEVER return plaintext OTP in API responses!
      return {
        sent: true,
        channel: OtpChannel.SMS,
        destinationMasked: this.maskPhone(user.phoneE164),
        expiresInSeconds: Math.round(ACCOUNT_OTP_EXPIRY_MS / 1000),
        resendCooldownSeconds: Math.round(ACCOUNT_OTP_COOLDOWN_MS / 1000),
        provider: delivery.provider,
      };
    } catch (err) {
      this.otpService.rollbackFailedIssue(record.id);
      throw err;
    }
  }

  verifySmsOtp(userId: string, otp: string) {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    this.otpService.verifyOtp(userId, OtpChannel.SMS, user.phoneE164, otp);

    const nowIso = new Date().toISOString();
    user.phoneVerified = true;
    user.phoneVerifiedAt = nowIso;
    if (user.accountStatus === AccountStatus.PENDING_VERIFICATION) {
      user.accountStatus = AccountStatus.ACTIVE;
    }
    user.updatedAt = nowIso;

    this.store.recordAudit({
      actorId: userId,
      action: 'PHONE_VERIFIED',
      entityType: 'User',
      entityId: userId,
    });

    return {
      verified: true,
      channel: OtpChannel.SMS,
      phoneVerified: true,
      phoneVerifiedAt: nowIso,
      emailVerified: user.emailVerified,
      accountStatus: user.accountStatus,
      bothVerified: user.emailVerified && user.phoneVerified,
      recommendedNextChannel: user.emailVerified ? null : OtpChannel.EMAIL,
    };
  }
}
