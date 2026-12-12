import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { OtpChannel } from '@cmp/types';
import { loadConfig } from '../../../config/env';
import { DevOtpVaultService } from './dev-otp-vault.service';

export interface SendEmailOtpParams {
  userId: string;
  toEmail: string;
  fullName: string;
  code: string;
  expiresMinutes: number;
}

export interface EmailProviderDeliveryResult {
  delivered: boolean;
  provider: string;
  messageId?: string;
}

export interface EmailProviderAdapter {
  readonly providerName: string;
  sendVerificationOtp(params: SendEmailOtpParams): Promise<EmailProviderDeliveryResult>;
}

/**
 * Configurable transactional email adapter (Resend / SMTP / Dev Sandbox).
 * Swap providers via EMAIL_PROVIDER env var without changing authentication services.
 * Never logs plaintext OTP codes and never fabricates live delivery in production.
 */
@Injectable()
export class EmailProviderService implements EmailProviderAdapter {
  /** Test-only hook for deterministic provider outage simulation */
  public simulateFailure = false;

  constructor(private readonly devVault: DevOtpVaultService) {}

  get providerName(): string {
    return (process.env.EMAIL_PROVIDER || 'dev_sandbox').toLowerCase();
  }

  async sendVerificationOtp(params: SendEmailOtpParams): Promise<EmailProviderDeliveryResult> {
    const cfg = loadConfig();

    if (this.simulateFailure) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_PROVIDER_UNAVAILABLE',
        message: 'Unable to send verification email right now. Please retry or verify via SMS instead.',
      });
    }

    const provider = this.providerName;
    const apiKey = process.env.EMAIL_API_KEY;
    const from = process.env.EMAIL_FROM || 'no-reply@carrymyparcel.co.zw';

    if (provider === 'resend' && apiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `Carry My Parcel ZW <${from}>`,
            to: [params.toEmail],
            subject: 'Verify your Carry My Parcel ZW email address',
            html: `<p>Hi ${params.fullName},</p><p>Your Carry My Parcel ZW verification code is <strong>${params.code}</strong>. It expires in ${params.expiresMinutes} minutes.</p><p>If you did not request this code, please ignore this email.</p>`,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          throw new Error(`Resend HTTP ${res.status}`);
        }
        const data = (await res.json()) as { id?: string };
        return { delivered: true, provider: 'resend', messageId: data.id };
      } catch {
        throw new ServiceUnavailableException({
          code: 'EMAIL_PROVIDER_UNAVAILABLE',
          message: 'Transactional email delivery failed. Please try again or use SMS verification.',
        });
      }
    }

    if (cfg.nodeEnv === 'production') {
      throw new ServiceUnavailableException({
        code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
        message: 'Live email provider credentials are not configured. Contact platform support.',
      });
    }

    // Development / Test sandbox: capture into dev-only vault (never logged to console!)
    this.devVault.capture(params.userId, OtpChannel.EMAIL, params.toEmail, params.code);
    return {
      delivered: true,
      provider: 'dev_sandbox',
      messageId: `dev-email-${Date.now()}`,
    };
  }
}
