import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import crypto from 'node:crypto';
import {
  BookingStatus,
  LedgerEntryType,
  NotificationChannel,
  PaymentProvider,
  PaymentStatus,
  PlatformRole,
} from '@cmp/types';
import { loadConfig } from '../../config/env';
import { CurrentUser, JwtAuthGuard, Roles, type AuthUserPayload } from '../../common/auth.guard';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService } from '../../database/store.service';
import { BookingsService } from '../bookings/bookings.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { PaymentGatewayRegistry } from './payment-provider.adapter';

class InitiatePaymentDto {
  @IsString()
  bookingId: string;

  @IsEnum(PaymentProvider)
  provider: PaymentProvider;

  @IsOptional()
  @IsString()
  payerPhone?: string;
}

class SimulateSandboxDto {
  @IsEnum(['SUCCEEDED', 'FAILED'])
  outcome: 'SUCCEEDED' | 'FAILED';

  @IsOptional()
  @IsString()
  eventId?: string;
}

class WebhookPayloadDto {
  @IsString()
  eventId: string;

  @IsString()
  providerReference: string;

  @IsEnum(['SUCCEEDED', 'FAILED'])
  status: 'SUCCEEDED' | 'FAILED';

  @IsOptional()
  @IsString()
  failureReason?: string;
}

class RequestRefundDto {
  @IsString()
  paymentId: string;

  @IsString()
  reason: string;
}

class RequestPayoutDto {
  @IsNumber()
  @Min(1)
  amount: number;

  @IsEnum(PaymentProvider)
  provider: PaymentProvider;

  @IsString()
  destinationAccount: string;
}

@ApiTags('Payments, Refunds, Payouts & Ledger')
@Controller()
export class PaymentsController {
  private readonly cfg = loadConfig();

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly gatewayRegistry: PaymentGatewayRegistry,
    private readonly bookingsService: BookingsService,
    private readonly notifications: NotificationDispatcherService,
  ) {}

  @Get('payments/providers')
  listProviders() {
    return this.gatewayRegistry.listProviders();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('payments/initiate')
  async initiatePayment(
    @CurrentUser() auth: AuthUserPayload,
    @Body() dto: InitiatePaymentDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    const idempotencyKey = headerKey || `pay-${dto.bookingId}-${dto.provider}-${Date.now()}`;
    const existing = Array.from(this.store.payments.values()).find(
      (p) => p.idempotencyKey === idempotencyKey,
    );
    if (existing) return existing;

    const booking = this.store.bookings.get(dto.bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.senderId !== auth.sub) {
      throw new ForbiddenException('Only the booking sender can initiate payment.');
    }
    if (booking.status !== BookingStatus.ACCEPTED && booking.status !== BookingStatus.PAYMENT_PENDING) {
      throw new BadRequestException({
        code: 'BOOKING_NOT_PAYABLE',
        message: `Booking in status ${booking.status} cannot be paid. Traveller must accept first.`,
      });
    }

    const adapter = this.gatewayRegistry.getAdapter(dto.provider);
    const sender = this.store.users.get(auth.sub);
    const initiated = await adapter.initiate({
      amount: booking.agreedPrice,
      currency: booking.currency,
      bookingRef: booking.bookingRef,
      payerPhone: dto.payerPhone || sender?.phoneE164,
      payerEmail: sender?.email,
      idempotencyKey,
    });

    if (booking.status === BookingStatus.ACCEPTED) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.PAYMENT_PENDING,
        actor: 'SENDER',
        actorId: auth.sub,
        reason: `Initiated ${dto.provider} payment`,
      });
    }

    const payment = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      payerId: auth.sub,
      provider: dto.provider,
      amount: booking.agreedPrice,
      currency: booking.currency,
      status: PaymentStatus.PENDING,
      idempotencyKey,
      providerReference: initiated.providerReference,
      checkoutUrl: initiated.checkoutUrl,
      createdAt: new Date().toISOString(),
    };
    this.store.payments.set(payment.id, payment);

    return {
      payment,
      instructions: initiated.instructions,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('payments/:id/status')
  getStatus(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const payment = this.store.payments.get(id);
    if (!payment) throw new NotFoundException('Payment not found.');
    const booking = this.store.bookings.get(payment.bookingId);
    const isAdmin = auth.roles.includes(PlatformRole.SUPER_ADMIN) || auth.roles.includes(PlatformRole.FINANCE_ADMIN);
    if (!isAdmin && payment.payerId !== auth.sub && booking?.travellerId !== auth.sub) {
      throw new ForbiddenException('Not authorized.');
    }
    return payment;
  }

  /** Dev/Staging sandbox simulator that produces a genuinely signed webhook call */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('payments/sandbox/:id/simulate')
  simulateSandbox(
    @CurrentUser() _auth: AuthUserPayload,
    @Param('id') paymentId: string,
    @Body() dto: SimulateSandboxDto,
  ) {
    if (this.cfg.nodeEnv === 'production') {
      throw new ForbiddenException('Sandbox payment simulator is strictly disabled in production.');
    }
    const payment = this.store.payments.get(paymentId);
    if (!payment || payment.provider !== PaymentProvider.SANDBOX) {
      throw new NotFoundException('Sandbox payment not found.');
    }

    const payload: WebhookPayloadDto = {
      eventId: dto.eventId || `sbx-evt-${crypto.randomUUID()}`,
      providerReference: payment.providerReference,
      status: dto.outcome,
      failureReason: dto.outcome === 'FAILED' ? 'Simulated insufficient mobile wallet balance' : undefined,
    };
    const signature = this.crypto.signWebhook(
      JSON.stringify(payload),
      this.cfg.sandboxWebhookSecret,
    );

    return this.processWebhook(PaymentProvider.SANDBOX, payload, signature);
  }

  /** Signed, idempotent payment webhook endpoint */
  @Post('payments/webhooks/:provider')
  handleWebhook(
    @Param('provider') providerParam: string,
    @Body() payload: WebhookPayloadDto,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    const provider = providerParam.toUpperCase() as PaymentProvider;
    return this.processWebhook(provider, payload, signature || '');
  }

  private processWebhook(
    provider: PaymentProvider,
    payload: WebhookPayloadDto,
    signature: string,
  ) {
    const adapter = this.gatewayRegistry.getAdapter(provider);
    const secret = adapter.getWebhookSecret();
    const raw = JSON.stringify(payload);
    const signatureValid = this.crypto.verifyWebhookSignature(raw, signature, secret);

    if (!signatureValid) {
      throw new ForbiddenException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Rejected unverified webhook payload.',
      });
    }

    // Duplicate webhook idempotency check
    const existingWebhook = Array.from(this.store.paymentWebhooks.values()).find(
      (w) => w.providerEventId === payload.eventId,
    );
    if (existingWebhook) {
      return {
        acknowledged: true,
        duplicateIgnored: true,
        eventId: payload.eventId,
      };
    }

    const payment = Array.from(this.store.payments.values()).find(
      (p) => p.providerReference === payload.providerReference,
    );
    if (!payment) {
      throw new NotFoundException('Payment reference not found.');
    }

    const now = new Date().toISOString();
    const webhookId = crypto.randomUUID();
    this.store.paymentWebhooks.set(webhookId, {
      id: webhookId,
      paymentId: payment.id,
      provider,
      providerEventId: payload.eventId,
      signatureValid: true,
      payload: payload as unknown as Record<string, unknown>,
      processingStatus: 'PROCESSED',
      receivedAt: now,
    });

    const booking = this.store.bookings.get(payment.bookingId)!;

    if (payload.status === 'SUCCEEDED') {
      if (payment.status !== PaymentStatus.CONFIRMED) {
        payment.status = PaymentStatus.CONFIRMED;
        payment.confirmedAt = now;

        if (booking.status === BookingStatus.PAYMENT_PENDING) {
          this.bookingsService.transitionStatus({
            booking,
            to: BookingStatus.PAYMENT_CONFIRMED,
            actor: 'SYSTEM',
            reason: `Confirmed via ${provider} webhook ${payload.eventId}`,
          });
        }

        const ledgerKey = `ledger:payment:${payment.id}`;
        if (!this.store.ledgerEntries.some((l) => l.idempotencyKey === ledgerKey)) {
          this.store.ledgerEntries.push({
            id: crypto.randomUUID(),
            bookingId: booking.id,
            userId: payment.payerId,
            entryType: LedgerEntryType.CUSTOMER_PAYMENT,
            direction: 'CREDIT',
            amount: payment.amount,
            currency: payment.currency,
            idempotencyKey: ledgerKey,
            referenceId: payment.providerReference,
            description: `Customer payment via ${provider} for ${booking.bookingRef}`,
            createdAt: now,
          });
        }

        this.notifications.send({
          userId: booking.senderId,
          eventType: 'PAYMENT_CONFIRMED',
          title: 'Payment Confirmed',
          body: `Payment of $${payment.amount} ${payment.currency} confirmed for ${booking.bookingRef}. Generate your Pickup OTP when meeting the traveller.`,
          channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH, NotificationChannel.EMAIL],
        });
        this.notifications.send({
          userId: booking.travellerId,
          eventType: 'PAYMENT_CONFIRMED',
          title: 'Booking Paid — Ready for Pickup',
          body: `Sender paid for ${booking.bookingRef}. Proceed to pickup location and request the Pickup OTP.`,
          channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
        });
      }
    } else {
      payment.status = PaymentStatus.FAILED;
      payment.failureReason = payload.failureReason || 'Payment declined by provider';
      this.notifications.send({
        userId: booking.senderId,
        eventType: 'PAYMENT_FAILED',
        title: 'Payment Failed',
        body: `Your payment for ${booking.bookingRef} failed: ${payment.failureReason}. You may retry payment.`,
        channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
      });
    }

    return {
      acknowledged: true,
      duplicateIgnored: false,
      paymentStatus: payment.status,
      bookingStatus: booking.status,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('refunds')
  requestRefund(
    @CurrentUser() auth: AuthUserPayload,
    @Body() dto: RequestRefundDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const payment = this.store.payments.get(dto.paymentId);
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.status !== PaymentStatus.CONFIRMED) {
      throw new BadRequestException('Only confirmed payments can be refunded.');
    }

    const key = idempotencyKey || `refund:${payment.id}`;
    const existing = Array.from(this.store.refunds.values()).find((r) => r.idempotencyKey === key);
    if (existing) return existing;

    const refund = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      bookingId: payment.bookingId,
      amount: payment.amount,
      currency: payment.currency,
      reason: dto.reason,
      status: 'REQUESTED' as const,
      idempotencyKey: key,
      requestedBy: auth.sub,
      createdAt: new Date().toISOString(),
    };
    this.store.refunds.set(refund.id, refund);
    return refund;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(PlatformRole.FINANCE_ADMIN, PlatformRole.SUPER_ADMIN)
  @Post('refunds/:id/process')
  processRefund(@CurrentUser() auth: AuthUserPayload, @Param('id') refundId: string) {
    const refund = this.store.refunds.get(refundId);
    if (!refund) throw new NotFoundException('Refund not found.');
    if (refund.status === 'COMPLETED') return refund;

    const payment = this.store.payments.get(refund.paymentId)!;
    const booking = this.store.bookings.get(refund.bookingId)!;
    const now = new Date().toISOString();

    refund.status = 'COMPLETED';
    refund.approvedBy = auth.sub;
    refund.processedAt = now;
    payment.status = PaymentStatus.REFUNDED;

    if (booking.status !== BookingStatus.REFUND_PENDING && booking.status !== BookingStatus.REFUNDED) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.REFUND_PENDING,
        actor: 'ADMIN',
        actorId: auth.sub,
        reason: refund.reason,
      });
    }
    if (booking.status === BookingStatus.REFUND_PENDING) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.REFUNDED,
        actor: 'ADMIN',
        actorId: auth.sub,
        reason: 'Refund processed',
      });
    }

    this.store.ledgerEntries.push({
      id: crypto.randomUUID(),
      bookingId: booking.id,
      userId: payment.payerId,
      entryType: LedgerEntryType.REFUND,
      direction: 'DEBIT',
      amount: refund.amount,
      currency: refund.currency,
      idempotencyKey: `ledger:refund:${refund.id}`,
      description: `Refund for ${booking.bookingRef}: ${refund.reason}`,
      createdAt: now,
    });

    return refund;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('payouts/earnings')
  getTravellerEarnings(@CurrentUser() auth: AuthUserPayload) {
    const earnings = this.store.ledgerEntries.filter(
      (e) => e.userId === auth.sub && e.entryType === LedgerEntryType.TRAVELLER_EARNING,
    );
    const payouts = Array.from(this.store.payouts.values()).filter(
      (p) => p.travellerId === auth.sub,
    );

    const totalEarned = earnings.reduce((s, e) => s + e.amount, 0);
    const totalPaidOrRequested = payouts
      .filter((p) => p.status !== 'REJECTED')
      .reduce((s, p) => s + p.amount, 0);

    return {
      currency: 'USD',
      totalEarnedUsd: Number(totalEarned.toFixed(2)),
      totalPaidOrRequestedUsd: Number(totalPaidOrRequested.toFixed(2)),
      availableBalanceUsd: Number(Math.max(0, totalEarned - totalPaidOrRequested).toFixed(2)),
      ledgerEntries: earnings,
      payoutHistory: payouts.map(({ destinationEncrypted: _d, ...safe }) => safe),
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('payouts/request')
  requestPayout(
    @CurrentUser() auth: AuthUserPayload,
    @Body() dto: RequestPayoutDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const summary = this.getTravellerEarnings(auth);
    if (dto.amount > summary.availableBalanceUsd) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_EARNINGS_BALANCE',
        message: `Requested payout ($${dto.amount}) exceeds available balance ($${summary.availableBalanceUsd}).`,
      });
    }

    const key = idempotencyKey || `payout:${auth.sub}:${Date.now()}`;
    const existing = Array.from(this.store.payouts.values()).find((p) => p.idempotencyKey === key);
    if (existing) return existing;

    const payout = {
      id: crypto.randomUUID(),
      travellerId: auth.sub,
      amount: dto.amount,
      currency: 'USD' as const,
      provider: dto.provider,
      destinationEncrypted: this.crypto.encrypt(dto.destinationAccount),
      status: 'REQUESTED' as const,
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    };
    this.store.payouts.set(payout.id, payout);
    const { destinationEncrypted: _d, ...safe } = payout;
    return safe;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Roles(PlatformRole.FINANCE_ADMIN, PlatformRole.SUPER_ADMIN)
  @Post('payouts/:id/approve')
  approvePayout(@CurrentUser() auth: AuthUserPayload, @Param('id') payoutId: string) {
    const payout = this.store.payouts.get(payoutId);
    if (!payout) throw new NotFoundException('Payout not found.');
    if (payout.status === 'PAID') return payout;

    const now = new Date().toISOString();
    payout.status = 'PAID';
    payout.approvedBy = auth.sub;
    payout.paidAt = now;

    this.store.ledgerEntries.push({
      id: crypto.randomUUID(),
      userId: payout.travellerId,
      entryType: LedgerEntryType.PAYOUT,
      direction: 'DEBIT',
      amount: payout.amount,
      currency: payout.currency,
      idempotencyKey: `ledger:payout:${payout.id}`,
      description: `Traveller payout via ${payout.provider}`,
      createdAt: now,
    });

    this.notifications.send({
      userId: payout.travellerId,
      eventType: 'PAYOUT_PAID',
      title: 'Payout Disbursed',
      body: `Your payout of $${payout.amount} ${payout.currency} has been approved and processed.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.SMS],
    });

    const { destinationEncrypted: _d, ...safe } = payout;
    return safe;
  }
}
