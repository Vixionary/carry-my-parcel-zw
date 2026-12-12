import { ForbiddenException, Injectable } from '@nestjs/common';
import { OtpChannel } from '@cmp/types';
import { loadConfig } from '../../../config/env';

interface DevOtpEntry {
  userId: string;
  channel: OtpChannel;
  targetContact: string;
  code: string;
  capturedAt: string;
}

/**
 * Strictly development/test-only OTP inspection store.
 * Disabled completely in production so plaintext OTPs are NEVER accessible in prod,
 * and OTPs are NEVER logged to stdout or returned in production API responses.
 */
@Injectable()
export class DevOtpVaultService {
  private readonly entries = new Map<string, DevOtpEntry>();

  private isEnabled(): boolean {
    const cfg = loadConfig();
    return cfg.nodeEnv === 'development' || cfg.nodeEnv === 'test';
  }

  capture(userId: string, channel: OtpChannel, targetContact: string, code: string): void {
    if (!this.isEnabled()) return;
    this.entries.set(`${userId}:${channel}`, {
      userId,
      channel,
      targetContact,
      code,
      capturedAt: new Date().toISOString(),
    });
  }

  getLatest(userId: string, channel: OtpChannel): DevOtpEntry | null {
    if (!this.isEnabled()) {
      throw new ForbiddenException({
        code: 'DEV_OTP_DISABLED',
        message: 'Development test OTP inspection is disabled in production.',
      });
    }
    return this.entries.get(`${userId}:${channel}`) ?? null;
  }

  clear(userId: string, channel: OtpChannel): void {
    this.entries.delete(`${userId}:${channel}`);
  }
}
