import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { OtpChannel } from '@cmp/types';
import { CryptoService } from '../../common/crypto.service';
import {
  MarketplaceStoreService,
  type AccountOtpEntity,
} from '../../database/store.service';

export const ACCOUNT_OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
export const ACCOUNT_OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const ACCOUNT_OTP_MAX_ATTEMPTS = 5;
export const ACCOUNT_OTP_HOURLY_LIMIT = 10;

@Injectable()
export class OtpService {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
  ) {}

  getCooldownRemainingSeconds(userId: string, channel: OtpChannel, nowMs = Date.now()): number {
    const latest = this.findLatestOtp(userId, channel);
    if (!latest || latest.invalidatedAt || latest.usedAt) return 0;
    const diff = latest.cooldownUntil - nowMs;
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  private findLatestOtp(userId: string, channel: OtpChannel): AccountOtpEntity | undefined {
    for (let i = this.store.accountOtps.length - 1; i >= 0; i--) {
      const rec = this.store.accountOtps[i];
      if (rec.userId === userId && rec.channel === channel) {
        return rec;
      }
    }
    return undefined;
  }

  /**
   * Invalidates all active OTP codes for a user/channel (e.g. on resend or contact change).
   */
  invalidateActiveOtps(userId: string, channel: OtpChannel): void {
    const now = Date.now();
    for (const rec of this.store.accountOtps) {
      if (rec.userId === userId && rec.channel === channel && !rec.usedAt && !rec.invalidatedAt) {
        rec.invalidatedAt = now;
      }
    }
  }

  /**
   * Issues a new 6-digit CSPRNG OTP, enforcing 60s cooldown, hourly rate limit,
   * invalidating prior codes, and storing ONLY the salted HMAC-SHA256 hash.
   */
  issueOtp(userId: string, channel: OtpChannel, targetContact: string): {
    record: AccountOtpEntity;
    plaintextCode: string;
  } {
    const now = Date.now();

    // Enforce 60-second resend cooldown
    const cooldownSec = this.getCooldownRemainingSeconds(userId, channel, now);
    if (cooldownSec > 0) {
      throw new HttpException(
        {
          code: 'OTP_COOLDOWN_ACTIVE',
          message: `Please wait ${cooldownSec} seconds before requesting another ${channel.toLowerCase()} verification code.`,
          details: { retryAfterSeconds: cooldownSec },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Enforce hourly abuse prevention rate limit
    const oneHourAgo = now - 60 * 60 * 1000;
    const recentCount = this.store.accountOtps.filter(
      (r) => r.userId === userId && r.channel === channel && r.createdAt >= oneHourAgo,
    ).length;
    if (recentCount >= ACCOUNT_OTP_HOURLY_LIMIT) {
      throw new HttpException(
        {
          code: 'OTP_RATE_LIMITED',
          message: 'Too many verification code requests. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Invalidate any previously issued unused codes for this channel
    this.invalidateActiveOtps(userId, channel);

    const plaintextCode = this.crypto.generateNumericOtp(6);
    const { hash, salt } = this.crypto.hashOtp(plaintextCode);

    const record: AccountOtpEntity = {
      id: crypto.randomUUID(),
      userId,
      channel,
      targetContact,
      otpHash: hash,
      otpSalt: salt,
      expiresAt: now + ACCOUNT_OTP_EXPIRY_MS,
      cooldownUntil: now + ACCOUNT_OTP_COOLDOWN_MS,
      attemptsCount: 0,
      maxAttempts: ACCOUNT_OTP_MAX_ATTEMPTS,
      createdAt: now,
    };

    this.store.accountOtps.push(record);
    return { record, plaintextCode };
  }

  /**
   * Removes an OTP if the external Email/SMS provider fails to deliver it,
   * preventing users from being locked into a 60s cooldown on provider outage.
   */
  rollbackFailedIssue(otpId: string): void {
    const idx = this.store.accountOtps.findIndex((r) => r.id === otpId);
    if (idx >= 0) {
      this.store.accountOtps.splice(idx, 1);
    }
  }

  /**
   * Validates an OTP code: enforces 5-min expiry, max 5 attempts, contact match,
   * replay prevention (single-use), and invalidation of previous codes.
   */
  verifyOtp(userId: string, channel: OtpChannel, targetContact: string, submittedCode: string): AccountOtpEntity {
    const cleaned = (submittedCode || '').trim();
    if (!/^\d{6}$/.test(cleaned)) {
      throw new BadRequestException({
        code: 'INVALID_OTP_FORMAT',
        message: 'Verification code must be a 6-digit number.',
      });
    }

    const latest = this.findLatestOtp(userId, channel);
    if (!latest) {
      throw new BadRequestException({
        code: 'OTP_NOT_FOUND',
        message: 'No active verification code found. Request a new code.',
      });
    }

    if (latest.usedAt) {
      throw new BadRequestException({
        code: 'OTP_ALREADY_USED',
        message: 'This verification code has already been used.',
      });
    }

    if (latest.invalidatedAt || latest.targetContact !== targetContact) {
      throw new BadRequestException({
        code: 'OTP_INVALIDATED',
        message: 'This verification code is no longer valid. Please request a new code.',
      });
    }

    if (Date.now() > latest.expiresAt) {
      latest.invalidatedAt = Date.now();
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'Verification code has expired. Please request a new code.',
      });
    }

    if (latest.attemptsCount >= latest.maxAttempts) {
      latest.invalidatedAt = Date.now();
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        message: 'Maximum verification attempts reached. Please request a new code.',
      });
    }

    latest.attemptsCount += 1;
    const valid = this.crypto.verifyOtpHash(cleaned, latest.otpSalt, latest.otpHash);

    if (!valid) {
      const remaining = Math.max(0, latest.maxAttempts - latest.attemptsCount);
      if (remaining === 0) {
        latest.invalidatedAt = Date.now();
        throw new BadRequestException({
          code: 'OTP_MAX_ATTEMPTS_EXCEEDED',
          message: 'Too many incorrect attempts. This code has been invalidated; please request a new code.',
        });
      }
      throw new BadRequestException({
        code: 'INVALID_OTP',
        message: `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        details: { attemptsRemaining: remaining },
      });
    }

    latest.usedAt = Date.now();
    return latest;
  }
}
