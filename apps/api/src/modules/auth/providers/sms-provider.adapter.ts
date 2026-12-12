import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { OtpChannel } from '@cmp/types';
import { loadConfig } from '../../../config/env';
import { DevOtpVaultService } from './dev-otp-vault.service';

export interface SendSmsOtpParams {
  userId: string;
  toPhoneE164: string;
  code: string;
  expiresMinutes: number;
}

export interface SmsProviderDeliveryResult {
  delivered: boolean;
  provider: string;
  messageId?: string;
}

export interface SmsProviderAdapter {
  readonly providerName: string;
  sendVerificationOtp(params: SendSmsOtpParams): Promise<SmsProviderDeliveryResult>;
}

/**
 * Configurable SMS provider adapter (Africa's Talking / Twilio / Local ZW Aggregator / Dev Sandbox).
 * Allows swapping Zimbabwe SMS gateways without modifying auth logic.
 * Never logs plaintext OTP codes and never fabricates live delivery in production.
 */
@Injectable()
export class SmsProviderService implements SmsProviderAdapter {
  /** Test-only hook for deterministic provider outage simulation */
  public simulateFailure = false;

  constructor(private readonly devVault: DevOtpVaultService) {}

  get providerName(): string {
    return (process.env.SMS_PROVIDER || 'dev_sandbox').toLowerCase();
  }

  async sendVerificationOtp(params: SendSmsOtpParams): Promise<SmsProviderDeliveryResult> {
    const cfg = loadConfig();

    if (this.simulateFailure) {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNAVAILABLE',
        message: 'Unable to send verification SMS right now. Please retry or verify via Email instead.',
      });
    }

    const provider = this.providerName;
    const apiKey = process.env.SMS_API_KEY;
    const senderId = (process.env.SMS_SENDER_ID || '').trim();

    if (provider === 'africastalking' && apiKey && process.env.SMS_USERNAME) {
      try {
        const username = process.env.SMS_USERNAME.trim();
        const isAtSandbox = username.toLowerCase() === 'sandbox';
        const endpoint = isAtSandbox
          ? 'https://api.sandbox.africastalking.com/version1/messaging'
          : 'https://api.africastalking.com/version1/messaging';

        const payload: Record<string, string> = {
          username,
          to: params.toPhoneE164,
          message: `Carry My Parcel ZW: Your verification code is ${params.code}. Expires in ${params.expiresMinutes} min. Do not share this code.`,
        };
        if (senderId && !isAtSandbox) {
          payload.from = senderId;
        }

        const body = new URLSearchParams(payload);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            apiKey,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`Africa's Talking HTTP ${res.status}`);
        const json = (await res.json().catch(() => ({}))) as {
          SMSMessageData?: { Recipients?: Array<{ status?: string; messageId?: string }> };
        };
        const firstRecipient = json.SMSMessageData?.Recipients?.[0];
        if (firstRecipient?.status && !/success|sent/i.test(firstRecipient.status)) {
          throw new Error(`Africa's Talking recipient status: ${firstRecipient.status}`);
        }
        return {
          delivered: true,
          provider: isAtSandbox ? 'africastalking_sandbox' : 'africastalking',
          messageId: firstRecipient?.messageId || `at-${Date.now()}`,
        };
      } catch {
        throw new ServiceUnavailableException({
          code: 'SMS_PROVIDER_UNAVAILABLE',
          message: 'SMS delivery failed. Please retry or use Email verification.',
        });
      }
    }

    if (cfg.nodeEnv === 'production') {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        message: 'Live SMS gateway credentials are not configured. Contact platform support.',
      });
    }

    // Development / Test sandbox: capture into dev-only vault (never logged!)
    this.devVault.capture(params.userId, OtpChannel.SMS, params.toPhoneE164, params.code);
    return {
      delivered: true,
      provider: 'dev_sandbox',
      messageId: `dev-sms-${Date.now()}`,
    };
  }
}
