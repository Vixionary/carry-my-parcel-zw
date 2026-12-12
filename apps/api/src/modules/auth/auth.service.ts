import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import {
  AccountStatus,
  OtpChannel,
  VerificationStatus,
} from '@cmp/types';
import { normalizeZimbabwePhone } from '@cmp/shared';
import { loadConfig } from '../../config/env';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService, type UserEntity } from '../../database/store.service';
import { RegistrationService, type RegisterAccountInput } from './registration.service';
import { EmailVerificationService } from './email-verification.service';
import { SmsVerificationService } from './sms-verification.service';
import { AccountVerificationService } from './account-verification.service';
import { DevOtpVaultService } from './providers/dev-otp-vault.service';

@Injectable()
export class AuthService {
  private readonly cfg = loadConfig();

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly registration: RegistrationService,
    private readonly emailVerification: EmailVerificationService,
    private readonly smsVerification: SmsVerificationService,
    private readonly accountVerification: AccountVerificationService,
    private readonly devOtpVault: DevOtpVaultService,
  ) {}

  private sanitizeUser(u: UserEntity) {
    return {
      id: u.id,
      email: u.email,
      phoneE164: u.phoneE164,
      firstName: u.firstName,
      lastName: u.lastName,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      avatarUrl: u.avatarUrl,
      preferredCurrency: u.preferredCurrency,
      phoneVerified: u.phoneVerified,
      emailVerified: u.emailVerified,
      phoneVerifiedAt: u.phoneVerifiedAt ?? null,
      emailVerifiedAt: u.emailVerifiedAt ?? null,
      accountStatus: u.isSuspended ? AccountStatus.SUSPENDED : u.accountStatus,
      accountIntent: u.accountIntent,
      travellerStatus: u.travellerStatus,
      roles: u.roles,
      isSuspended: u.isSuspended,
      mfaEnabled: u.mfaEnabled,
      ratingAvg: u.ratingAvg,
      ratingCount: u.ratingCount,
      createdAt: u.createdAt,
    };
  }

  private issueTokenPair(user: UserEntity, existingFamily?: string, mfaVerified = false) {
    const now = new Date();
    const sessionId = crypto.randomUUID();
    const refreshExpires = new Date(
      now.getTime() + this.cfg.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
    );

    this.store.sessions.set(sessionId, {
      id: sessionId,
      userId: user.id,
      expiresAt: refreshExpires.toISOString(),
      createdAt: now.toISOString(),
    });

    const accessToken = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        roles: user.roles,
        mfaVerified,
        sessionId,
      },
      this.cfg.jwtAccessSecret,
      { expiresIn: this.cfg.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'] },
    );

    const rawRefresh = `${crypto.randomUUID()}.${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = this.crypto.sha256(rawRefresh);
    const tokenFamily = existingFamily ?? crypto.randomUUID();

    this.store.refreshTokens.set(tokenHash, {
      id: crypto.randomUUID(),
      userId: user.id,
      sessionId,
      tokenHash,
      tokenFamily,
      expiresAt: refreshExpires.toISOString(),
      createdAt: now.toISOString(),
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresIn: this.cfg.jwtAccessExpiresIn,
      sessionId,
    };
  }

  register(input: RegisterAccountInput) {
    const { user, verificationOptions } = this.registration.registerUser(input);
    const tokens = this.issueTokenPair(user);
    return {
      user: this.sanitizeUser(user),
      verificationOptions,
      ...tokens,
    };
  }

  login(input: { identifier: string; password: string; mfaCode?: string }) {
    const rawId = input.identifier.trim().toLowerCase();
    const normalizedPhone = normalizeZimbabwePhone(input.identifier);

    const user = Array.from(this.store.users.values()).find(
      (u) => u.email === rawId || u.phoneE164 === normalizedPhone,
    );

    if (!user || !this.crypto.verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/phone or password.',
      });
    }

    if (user.isSuspended) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_SUSPENDED',
        message: `Account suspended: ${user.suspensionReason || 'Contact Carry My Parcel ZW support.'}`,
      });
    }

    let mfaVerified = false;
    if (user.mfaEnabled && user.mfaSecretEncrypted) {
      if (!input.mfaCode) {
        return {
          mfaRequired: true,
          message: 'Please provide your 6-digit authenticator code.',
        };
      }
      const secret = this.crypto.decrypt(user.mfaSecretEncrypted);
      if (!this.crypto.verifyTotpCode(secret, input.mfaCode)) {
        throw new UnauthorizedException({
          code: 'INVALID_MFA_CODE',
          message: 'Invalid TOTP authenticator code.',
        });
      }
      mfaVerified = true;
    }

    const tokens = this.issueTokenPair(user, undefined, mfaVerified);
    return { user: this.sanitizeUser(user), ...tokens };
  }

  sendOtp(userId: string, channel: OtpChannel) {
    if (channel === OtpChannel.EMAIL) {
      return this.emailVerification.sendEmailOtp(userId);
    }
    return this.smsVerification.sendSmsOtp(userId);
  }

  verifyOtp(userId: string, channel: OtpChannel, otp: string) {
    if (channel === OtpChannel.EMAIL) {
      return this.emailVerification.verifyEmailOtp(userId, otp);
    }
    return this.smsVerification.verifySmsOtp(userId, otp);
  }

  verifyEmail(userId: string, otp: string) {
    return this.emailVerification.verifyEmailOtp(userId, otp);
  }

  verifyPhone(userId: string, otp: string) {
    return this.smsVerification.verifySmsOtp(userId, otp);
  }

  getVerificationStatus(userId: string) {
    return this.accountVerification.getVerificationStatus(userId);
  }

  updateContact(userId: string, input: { email?: string; phone?: string }) {
    return this.accountVerification.updateContact(userId, input);
  }

  getDevTestOtp(userId: string, channel: OtpChannel) {
    return this.devOtpVault.getLatest(userId, channel);
  }

  refreshTokens(rawRefreshToken: string) {
    const tokenHash = this.crypto.sha256(rawRefreshToken);
    const stored = this.store.refreshTokens.get(tokenHash);
    if (!stored) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token invalid.' });
    }

    if (stored.usedAt || stored.revokedAt) {
      for (const t of this.store.refreshTokens.values()) {
        if (t.tokenFamily === stored.tokenFamily) {
          t.revokedAt = new Date().toISOString();
        }
      }
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSE_DETECTED',
        message: 'Security alert: refresh token reuse detected. All sessions in this family have been revoked.',
      });
    }

    if (new Date(stored.expiresAt).getTime() < Date.now()) {
      throw new UnauthorizedException({ code: 'REFRESH_TOKEN_EXPIRED', message: 'Refresh token expired.' });
    }

    const user = this.store.users.get(stored.userId);
    if (!user || user.isSuspended) {
      throw new UnauthorizedException({ code: 'ACCOUNT_UNAVAILABLE', message: 'Account unavailable.' });
    }

    stored.usedAt = new Date().toISOString();
    const tokens = this.issueTokenPair(user, stored.tokenFamily);
    return { user: this.sanitizeUser(user), ...tokens };
  }

  logout(userId: string, sessionId?: string) {
    const now = new Date().toISOString();
    if (sessionId) {
      const s = this.store.sessions.get(sessionId);
      if (s && s.userId === userId) s.revokedAt = now;
    }
    for (const rt of this.store.refreshTokens.values()) {
      if (rt.userId === userId && (!sessionId || rt.sessionId === sessionId)) {
        rt.revokedAt = now;
      }
    }
    return { loggedOut: true };
  }

  setupMfa(userId: string) {
    const user = this.store.users.get(userId);
    if (!user) throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found.' });
    const secret = this.crypto.generateTotpSecret();
    user.mfaSecretEncrypted = this.crypto.encrypt(secret);
    return {
      secretHex: secret,
      issuer: 'CarryMyParcelZW',
      account: user.email,
      currentCodeForDev: this.cfg.nodeEnv !== 'production' ? this.crypto.computeTotpCode(secret) : undefined,
    };
  }

  confirmMfa(userId: string, code: string) {
    const user = this.store.users.get(userId);
    if (!user || !user.mfaSecretEncrypted) {
      throw new BadRequestException({ code: 'MFA_NOT_INITIALIZED', message: 'Call /auth/mfa/setup first.' });
    }
    const secret = this.crypto.decrypt(user.mfaSecretEncrypted);
    if (!this.crypto.verifyTotpCode(secret, code)) {
      throw new BadRequestException({ code: 'INVALID_MFA_CODE', message: 'Invalid TOTP code.' });
    }
    user.mfaEnabled = true;
    user.updatedAt = new Date().toISOString();
    return { mfaEnabled: true };
  }

  getMe(userId: string) {
    const user = this.store.users.get(userId);
    if (!user) throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found.' });
    const businesses = Array.from(this.store.businessMembers.values())
      .filter((m) => m.userId === userId && m.isActive)
      .map((m) => ({
        role: m.role,
        business: this.store.businesses.get(m.businessId),
      }));
    const vehicles = Array.from(this.store.vehicles.values()).filter((v) => v.ownerId === userId);
    return {
      ...this.sanitizeUser(user),
      businesses,
      vehicleCount: vehicles.length,
      approvedVehicleCount: vehicles.filter((v) => v.verificationStatus === VerificationStatus.APPROVED).length,
    };
  }
}
