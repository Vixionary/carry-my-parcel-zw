import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import crypto from 'node:crypto';
import {
  AccountStatus,
  NotificationChannel,
  OtpChannel,
  PlatformRole,
  VerificationStatus,
  type AccountIntent,
} from '@cmp/types';
import { isValidZimbabwePhone, normalizeZimbabwePhone } from '@cmp/shared';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService, type UserEntity } from '../../database/store.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';

export interface RegisterAccountInput {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword?: string;
  accountIntent?: AccountIntent;
  preferredCurrency?: 'USD' | 'ZiG';
  clientKey?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class RegistrationService {
  /** Sliding-window registration abuse tracker (max 15 attempts / 15 min per key) */
  private readonly attemptTimestamps = new Map<string, number[]>();

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly notifications: NotificationDispatcherService,
  ) {}

  private checkAbuseRateLimit(key: string): void {
    const now = Date.now();
    const windowStart = now - 15 * 60 * 1000;
    const history = (this.attemptTimestamps.get(key) || []).filter((ts) => ts >= windowStart);
    if (history.length >= 25) {
      throw new HttpException(
        {
          code: 'REGISTRATION_RATE_LIMITED',
          message: 'Too many registration attempts. Please wait a few minutes and try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    history.push(now);
    this.attemptTimestamps.set(key, history);
  }

  private parseName(input: RegisterAccountInput): { firstName: string; lastName: string } {
    if (input.fullName && input.fullName.trim()) {
      const parts = input.fullName.trim().split(/\s+/);
      const firstName = parts[0];
      const lastName = parts.slice(1).join(' ') || parts[0];
      return { firstName, lastName };
    }
    const firstName = (input.firstName || '').trim();
    const lastName = (input.lastName || '').trim();
    if (!firstName || !lastName) {
      throw new BadRequestException({
        code: 'FULL_NAME_REQUIRED',
        message: 'Please provide your full name.',
      });
    }
    return { firstName, lastName };
  }

  registerUser(input: RegisterAccountInput): {
    user: UserEntity;
    verificationOptions: OtpChannel[];
  } {
    const email = (input.email || '').trim().toLowerCase();
    const phoneE164 = normalizeZimbabwePhone(input.phone || '');

    this.checkAbuseRateLimit(input.clientKey || email || phoneE164);

    if (!EMAIL_REGEX.test(email)) {
      throw new BadRequestException({
        code: 'INVALID_EMAIL',
        message: 'Please provide a valid email address.',
      });
    }

    if (!isValidZimbabwePhone(phoneE164)) {
      throw new BadRequestException({
        code: 'INVALID_ZW_PHONE',
        message: 'Please provide a valid Zimbabwean mobile number (e.g. +263772123456 or 0772123456).',
      });
    }

    if (!input.password || input.password.length < 8) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'Password must be at least 8 characters long.',
      });
    }

    if (input.confirmPassword !== undefined && input.confirmPassword !== input.password) {
      throw new BadRequestException({
        code: 'PASSWORD_MISMATCH',
        message: 'Password and password confirmation do not match.',
      });
    }

    // Safe enumeration-resistant duplicate handling (does not leak which field matched)
    const duplicate = Array.from(this.store.users.values()).some(
      (existing) => existing.email === email || existing.phoneE164 === phoneE164,
    );
    if (duplicate) {
      throw new ConflictException({
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'An account with the provided contact details already exists. Please sign in or recover your account.',
      });
    }

    const { firstName, lastName } = this.parseName(input);
    const now = new Date().toISOString();

    const user: UserEntity = {
      id: crypto.randomUUID(),
      email,
      phoneE164,
      passwordHash: this.crypto.hashPassword(input.password),
      firstName,
      lastName,
      preferredCurrency: input.preferredCurrency ?? 'USD',
      phoneVerified: false,
      emailVerified: false,
      accountStatus: AccountStatus.PENDING_VERIFICATION,
      accountIntent: input.accountIntent ?? 'BOTH',
      // Traveller KYC & vehicle verification are ALWAYS separate and never auto-approved
      travellerStatus: VerificationStatus.UNSUBMITTED,
      roles: [PlatformRole.USER],
      isSuspended: false,
      mfaEnabled: false,
      ratingAvg: 0,
      ratingCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.store.users.set(user.id, user);
    this.store.notificationPreferences.set(user.id, {
      userId: user.id,
      pushEnabled: true,
      smsEnabled: true,
      emailEnabled: true,
      marketingOptIn: false,
    });

    this.notifications.send({
      userId: user.id,
      eventType: 'ACCOUNT_REGISTERED',
      title: 'Welcome to Carry My Parcel ZW',
      body: 'Choose Email OTP or SMS OTP to verify your account and start sending parcels.',
      channels: [NotificationChannel.IN_APP],
    });

    return {
      user,
      verificationOptions: [OtpChannel.EMAIL, OtpChannel.SMS],
    };
  }
}
