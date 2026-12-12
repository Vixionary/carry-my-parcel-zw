import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentProvider } from '@cmp/types';
import { loadConfig } from '../../config/env';
import { CryptoService } from '../../common/crypto.service';

export interface InitiatePaymentResult {
  providerReference: string;
  checkoutUrl?: string;
  ussdPromptSent?: boolean;
  instructions: string;
}

export interface PaymentProviderAdapter {
  readonly provider: PaymentProvider;
  readonly isSandbox: boolean;
  isConfigured(): boolean;
  initiate(params: {
    amount: number;
    currency: 'USD' | 'ZiG';
    bookingRef: string;
    payerPhone?: string;
    payerEmail?: string;
    idempotencyKey: string;
  }): Promise<InitiatePaymentResult>;
  getWebhookSecret(): string;
}

@Injectable()
export class PaymentGatewayRegistry {
  private readonly cfg = loadConfig();
  private readonly adapters = new Map<PaymentProvider, PaymentProviderAdapter>();

  constructor(private readonly crypto: CryptoService) {
    this.registerAdapters();
  }

  private registerAdapters() {
    // 1. Built-in Sandbox Provider (always available in dev/staging/test)
    this.adapters.set(PaymentProvider.SANDBOX, {
      provider: PaymentProvider.SANDBOX,
      isSandbox: true,
      isConfigured: () => true,
      initiate: async ({ bookingRef }) => {
        const ref = this.crypto.generateReference('SBX');
        return {
          providerReference: ref,
          checkoutUrl: `${this.cfg.webAppUrl}/sandbox-checkout?ref=${ref}&booking=${bookingRef}`,
          instructions: 'Sandbox payment initiated. Trigger webhook simulator to confirm or fail.',
        };
      },
      getWebhookSecret: () => this.cfg.sandboxWebhookSecret,
    });

    // 2. EcoCash Zimbabwe Merchant Adapter (requires live credentials + ENABLE_LIVE_PAYMENTS=true)
    this.adapters.set(PaymentProvider.ECOCASH, {
      provider: PaymentProvider.ECOCASH,
      isSandbox: false,
      isConfigured: () =>
        Boolean(process.env.ECOCASH_MERCHANT_CODE && process.env.ECOCASH_API_KEY && this.cfg.enableLivePayments),
      initiate: async ({ bookingRef, payerPhone }) => {
        if (!this.cfg.enableLivePayments || !process.env.ECOCASH_API_KEY) {
          throw new BadRequestException({
            code: 'PROVIDER_NOT_CONFIGURED',
            message:
              'EcoCash live payments require merchant onboarding, regulatory sign-off, and ENABLE_LIVE_PAYMENTS=true. Use SANDBOX in dev/staging.',
          });
        }
        return {
          providerReference: this.crypto.generateReference('ECO'),
          ussdPromptSent: true,
          instructions: `Approve EcoCash USSD prompt on ${payerPhone || 'your EcoCash line'} for ${bookingRef}.`,
        };
      },
      getWebhookSecret: () => process.env.ECOCASH_WEBHOOK_SECRET || '',
    });

    // 3. OneMoney Adapter
    this.adapters.set(PaymentProvider.ONEMONEY, {
      provider: PaymentProvider.ONEMONEY,
      isSandbox: false,
      isConfigured: () =>
        Boolean(process.env.ONEMONEY_MERCHANT_ID && process.env.ONEMONEY_API_KEY && this.cfg.enableLivePayments),
      initiate: async ({ bookingRef }) => {
        if (!this.cfg.enableLivePayments || !process.env.ONEMONEY_API_KEY) {
          throw new BadRequestException({
            code: 'PROVIDER_NOT_CONFIGURED',
            message: 'OneMoney live payments are awaiting NetOne merchant credentials and regulatory approval.',
          });
        }
        return {
          providerReference: this.crypto.generateReference('ONE'),
          ussdPromptSent: true,
          instructions: `Approve OneMoney mobile prompt for ${bookingRef}.`,
        };
      },
      getWebhookSecret: () => process.env.ONEMONEY_WEBHOOK_SECRET || '',
    });

    // 4. InnBucks Adapter (subject to merchant API availability)
    this.adapters.set(PaymentProvider.INNBUCKS, {
      provider: PaymentProvider.INNBUCKS,
      isSandbox: false,
      isConfigured: () =>
        Boolean(process.env.INNBUCKS_CLIENT_ID && process.env.INNBUCKS_CLIENT_SECRET && this.cfg.enableLivePayments),
      initiate: async () => {
        throw new BadRequestException({
          code: 'PROVIDER_NOT_CONFIGURED',
          message: 'InnBucks integration is subject to merchant API availability and regulatory approval.',
        });
      },
      getWebhookSecret: () => process.env.INNBUCKS_WEBHOOK_SECRET || '',
    });

    // 5. Tokenized Card (Visa / Mastercard — NEVER stores raw PANs)
    for (const cardProvider of [PaymentProvider.VISA, PaymentProvider.MASTERCARD]) {
      this.adapters.set(cardProvider, {
        provider: cardProvider,
        isSandbox: false,
        isConfigured: () => Boolean(process.env.CARD_GATEWAY_API_KEY && this.cfg.enableLivePayments),
        initiate: async () => {
          throw new BadRequestException({
            code: 'PROVIDER_NOT_CONFIGURED',
            message: `${cardProvider} hosted checkout requires acquiring gateway credentials and ENABLE_LIVE_PAYMENTS=true.`,
          });
        },
        getWebhookSecret: () => process.env.CARD_GATEWAY_WEBHOOK_SECRET || '',
      });
    }

    // 6. Bank Transfer (RTGS / Nostro USD reference)
    this.adapters.set(PaymentProvider.BANK_TRANSFER, {
      provider: PaymentProvider.BANK_TRANSFER,
      isSandbox: false,
      isConfigured: () => this.cfg.enableLivePayments,
      initiate: async ({ bookingRef }) => {
        if (!this.cfg.enableLivePayments) {
          throw new BadRequestException({
            code: 'PROVIDER_NOT_CONFIGURED',
            message: 'Live bank transfer reconciliation is disabled until launch approval.',
          });
        }
        return {
          providerReference: this.crypto.generateReference('BNK'),
          instructions: `Transfer exact amount referencing ${bookingRef} to QuvaQa settlement account.`,
        };
      },
      getWebhookSecret: () => process.env.CARD_GATEWAY_WEBHOOK_SECRET || '',
    });
  }

  listProviders() {
    return Array.from(this.adapters.values()).map((a) => ({
      provider: a.provider,
      isSandbox: a.isSandbox,
      enabled: a.isConfigured(),
      liveMoneyGateEnabled: this.cfg.enableLivePayments,
    }));
  }

  getAdapter(provider: PaymentProvider): PaymentProviderAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_PAYMENT_PROVIDER',
        message: `Unsupported payment provider: ${provider}`,
      });
    }
    return adapter;
  }
}
