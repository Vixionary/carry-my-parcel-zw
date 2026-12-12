import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AccountStatus, OtpChannel } from '@cmp/types';
import { MarketplaceStoreService } from '../../database/store.service';
import { EmailProviderService } from './providers/email-provider.adapter';
import { ACCOUNT_OTP_COOLDOWN_MS, ACCOUNT_OTP_EXPIRY_MS, OtpService } from './otp.service';

@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly otpService: OtpService,
    private readonly emailProvider: EmailProviderService,
  ) {}

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return email;
    const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
    return `${visible}***@${domain}`;
  }

  async sendEmailOtp(userId: string) {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    const { record, plaintextCode } = this.otpService.issueOtp(
      userId,
      OtpChannel.EMAIL,
      user.email,
    );

    try {
      const delivery = await this.emailProvider.sendVerificationOtp({
        userId,
        toEmail: user.email,
        fullName: `${user.firstName} ${user.lastName}`.trim(),
        code: plaintextCode,
        expiresMinutes: Math.round(ACCOUNT_OTP_EXPIRY_MS / 60000),
      });

      this.store.recordAudit({
        actorId: userId,
        action: 'EMAIL_OTP_SENT',
        entityType: 'User',
        entityId: userId,
        afterJson: { provider: delivery.provider },
      });

      // NEVER return plaintext OTP in API responses!
      return {
        sent: true,
        channel: OtpChannel.EMAIL,
        destinationMasked: this.maskEmail(user.email),
        expiresInSeconds: Math.round(ACCOUNT_OTP_EXPIRY_MS / 1000),
        resendCooldownSeconds: Math.round(ACCOUNT_OTP_COOLDOWN_MS / 1000),
        provider: delivery.provider,
      };
    } catch (err) {
      this.otpService.rollbackFailedIssue(record.id);
      throw err;
    }
  }

  verifyEmailOtp(userId: string, otp: string) {
    const user = this.store.users.get(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'Account not found.' });
    }

    this.otpService.verifyOtp(userId, OtpChannel.EMAIL, user.email, otp);

    const nowIso = new Date().toISOString();
    user.emailVerified = true;
    user.emailVerifiedAt = nowIso;
    if (user.accountStatus === AccountStatus.PENDING_VERIFICATION) {
      user.accountStatus = AccountStatus.ACTIVE;
    }
    user.updatedAt = nowIso;

    this.store.recordAudit({
      actorId: userId,
      action: 'EMAIL_VERIFIED',
      entityType: 'User',
      entityId: userId,
    });

    return {
      verified: true,
      channel: OtpChannel.EMAIL,
      emailVerified: true,
      emailVerifiedAt: nowIso,
      phoneVerified: user.phoneVerified,
      accountStatus: user.accountStatus,
      bothVerified: user.emailVerified && user.phoneVerified,
      recommendedNextChannel: user.phoneVerified ? null : OtpChannel.SMS,
    };
  }
}
