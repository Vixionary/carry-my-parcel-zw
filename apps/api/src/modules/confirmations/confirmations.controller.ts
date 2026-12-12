import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';
import crypto from 'node:crypto';
import { BookingStatus, LedgerEntryType, NotificationChannel, ParcelStatus, PlatformRole } from '@cmp/types';
import { loadConfig } from '../../config/env';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService } from '../../database/store.service';
import { BookingsService } from '../bookings/bookings.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';

class VerifyOtpDto {
  @IsString()
  otp: string;

  @IsOptional()
  @IsString()
  evidenceUrl?: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;
}

class DeliveryFallbackDto {
  @IsString()
  fallbackReason: string;

  @IsString()
  evidenceUrl: string;

  @IsString()
  recipientNameSigned: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;
}

@ApiTags('Pickup & Delivery OTP Confirmations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('bookings/:bookingId')
export class ConfirmationsController {
  private readonly cfg = loadConfig();

  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly bookingsService: BookingsService,
    private readonly notifications: NotificationDispatcherService,
  ) {}

  @Post('pickup-otp/generate')
  generatePickupOtp(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.senderId !== auth.sub && booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Not a participant in this booking.');
    }
    if (booking.status !== BookingStatus.PAYMENT_CONFIRMED) {
      throw new BadRequestException({
        code: 'PAYMENT_REQUIRED_BEFORE_PICKUP',
        message: 'Pickup OTP can only be generated once payment is confirmed.',
      });
    }

    const otp = this.crypto.generateNumericOtp(6);
    const { hash, salt } = this.crypto.hashOtp(otp);
    const expiresAt = Date.now() + 15 * 60 * 1000;

    // Never store plaintext OTP!
    this.store.pickupConfirmations.set(bookingId, {
      id: crypto.randomUUID(),
      bookingId,
      otpHash: hash,
      otpSalt: salt,
      expiresAt,
      attemptsCount: 0,
      maxAttempts: 5,
      createdAt: new Date().toISOString(),
    });

    this.notifications.send({
      userId: booking.senderId,
      eventType: 'PICKUP_OTP_GENERATED',
      title: 'Pickup Confirmation Code',
      body: `Share your 6-digit Pickup OTP with the traveller ONLY when handing over your parcel (${booking.bookingRef}). Expires in 15 minutes.`,
      channels: [NotificationChannel.SMS, NotificationChannel.IN_APP],
      payload: { bookingId },
    });

    this.store.recordAudit({
      actorId: auth.sub,
      action: 'PICKUP_OTP_GENERATED',
      entityType: 'Booking',
      entityId: bookingId,
    });

    return {
      generated: true,
      expiresAt: new Date(expiresAt).toISOString(),
      // Returned to sender (or in non-prod tests) so sender can share at physical handoff
      ...(auth.sub === booking.senderId || this.cfg.nodeEnv !== 'production' ? { otpForSender: otp } : {}),
    };
  }

  @Post('pickup-otp/verify')
  verifyPickupOtp(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
    @Body() dto: VerifyOtpDto,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Only the assigned traveller can confirm pickup.');
    }

    const record = this.store.pickupConfirmations.get(bookingId);
    if (!record) throw new BadRequestException({ code: 'OTP_NOT_GENERATED', message: 'Pickup OTP has not been generated yet.' });
    if (record.usedAt) throw new BadRequestException({ code: 'OTP_ALREADY_USED', message: 'Pickup OTP has already been used.' });
    if (Date.now() > record.expiresAt) {
      throw new BadRequestException({ code: 'OTP_EXPIRED', message: 'Pickup OTP has expired. Generate a new code.' });
    }
    if (record.attemptsCount >= record.maxAttempts) {
      throw new BadRequestException({ code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Maximum pickup OTP attempts exceeded.' });
    }

    record.attemptsCount += 1;
    if (!this.crypto.verifyOtpHash(dto.otp, record.otpSalt, record.otpHash)) {
      throw new BadRequestException({
        code: 'INVALID_OTP',
        message: `Invalid pickup OTP. Remaining attempts: ${record.maxAttempts - record.attemptsCount}.`,
      });
    }

    record.usedAt = new Date().toISOString();
    record.evidenceUrl = dto.evidenceUrl;
    record.confirmedLat = dto.lat;
    record.confirmedLng = dto.lng;
    record.confirmedBy = auth.sub;

    this.bookingsService.transitionStatus({
      booking,
      to: BookingStatus.PICKUP_CONFIRMED,
      actor: 'TRAVELLER',
      actorId: auth.sub,
      reason: 'Pickup verified via hashed OTP',
    });

    const parcel = this.store.parcels.get(booking.parcelId);
    if (parcel) parcel.status = ParcelStatus.IN_TRANSIT;

    this.notifications.send({
      userId: booking.senderId,
      eventType: 'PICKUP_CONFIRMED',
      title: 'Parcel Picked Up!',
      body: `Your parcel (${booking.bookingRef}) was collected by the traveller and verified with OTP.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH, NotificationChannel.SMS],
    });

    this.store.recordAudit({
      actorId: auth.sub,
      action: 'PICKUP_OTP_VERIFIED',
      entityType: 'Booking',
      entityId: bookingId,
    });

    return { booking, pickupConfirmedAt: record.usedAt };
  }

  @Post('delivery-otp/generate')
  generateDeliveryOtp(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== auth.sub && booking.senderId !== auth.sub) {
      throw new ForbiddenException('Not authorized.');
    }
    if (booking.status !== BookingStatus.ARRIVED && booking.status !== BookingStatus.IN_TRANSIT) {
      throw new BadRequestException({
        code: 'NOT_READY_FOR_DELIVERY',
        message: 'Delivery OTP can only be issued when parcel is IN_TRANSIT or ARRIVED.',
      });
    }

    const otp = this.crypto.generateNumericOtp(6);
    const { hash, salt } = this.crypto.hashOtp(otp);
    const expiresAt = Date.now() + 30 * 60 * 1000;

    this.store.deliveryConfirmations.set(bookingId, {
      id: crypto.randomUUID(),
      bookingId,
      otpHash: hash,
      otpSalt: salt,
      expiresAt,
      attemptsCount: 0,
      maxAttempts: 5,
      createdAt: new Date().toISOString(),
    });

    const parcel = this.store.parcels.get(booking.parcelId);
    this.notifications.send({
      userId: booking.senderId,
      eventType: 'DELIVERY_OTP_SENT_TO_RECIPIENT',
      title: 'Delivery Approaching — Recipient OTP Sent',
      body: `Delivery OTP has been dispatched via SMS to recipient ${parcel?.recipient.fullName || ''} for booking ${booking.bookingRef}.`,
      channels: [NotificationChannel.SMS, NotificationChannel.IN_APP],
    });

    return {
      generated: true,
      recipientPhoneMasked: parcel?.recipient.phoneE164.replace(/(\+263\d{2})\d{4}(\d{3})/, '$1****$2'),
      expiresAt: new Date(expiresAt).toISOString(),
      ...(this.cfg.nodeEnv !== 'production' ? { devRecipientOtp: otp } : {}),
    };
  }

  @Post('delivery-otp/verify')
  verifyDeliveryOtp(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
    @Body() dto: VerifyOtpDto,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Only the assigned traveller can verify delivery.');
    }

    if (booking.status === BookingStatus.IN_TRANSIT) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.ARRIVED,
        actor: 'TRAVELLER',
        actorId: auth.sub,
        reason: 'Traveller arrived at destination',
      });
    }

    const record = this.store.deliveryConfirmations.get(bookingId);
    if (!record) throw new BadRequestException({ code: 'OTP_NOT_GENERATED', message: 'Generate delivery OTP first.' });
    if (record.usedAt) throw new BadRequestException({ code: 'OTP_ALREADY_USED', message: 'Delivery OTP already used.' });
    if (Date.now() > record.expiresAt) {
      throw new BadRequestException({ code: 'OTP_EXPIRED', message: 'Delivery OTP has expired.' });
    }
    if (record.attemptsCount >= record.maxAttempts) {
      throw new BadRequestException({ code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Maximum delivery OTP attempts exceeded.' });
    }

    record.attemptsCount += 1;
    if (!this.crypto.verifyOtpHash(dto.otp, record.otpSalt, record.otpHash)) {
      throw new BadRequestException({
        code: 'INVALID_OTP',
        message: `Incorrect recipient OTP. Remaining attempts: ${record.maxAttempts - record.attemptsCount}.`,
      });
    }

    record.usedAt = new Date().toISOString();
    record.evidenceUrl = dto.evidenceUrl;
    record.confirmedLat = dto.lat;
    record.confirmedLng = dto.lng;
    record.confirmedBy = auth.sub;

    this.bookingsService.transitionStatus({
      booking,
      to: BookingStatus.DELIVERED,
      actor: 'TRAVELLER',
      actorId: auth.sub,
      reason: 'Recipient OTP verified',
    });

    const parcel = this.store.parcels.get(booking.parcelId);
    if (parcel) parcel.status = ParcelStatus.DELIVERED;

    this.notifications.send({
      userId: booking.senderId,
      eventType: 'DELIVERY_CONFIRMED',
      title: 'Parcel Delivered!',
      body: `Booking ${booking.bookingRef} was delivered and verified via Recipient OTP.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH, NotificationChannel.SMS],
    });

    return { booking, deliveredAt: record.usedAt };
  }

  /** Approved alternative delivery confirmation when recipient cannot receive SMS OTP */
  @Post('delivery-fallback')
  confirmDeliveryFallback(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
    @Body() dto: DeliveryFallbackDto,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Only assigned traveller can submit fallback delivery proof.');
    }
    if (!dto.evidenceUrl || !dto.recipientNameSigned) {
      throw new BadRequestException('Photo evidence URL and recipient signed name are mandatory for fallback confirmation.');
    }

    if (booking.status === BookingStatus.IN_TRANSIT) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.ARRIVED,
        actor: 'TRAVELLER',
        actorId: auth.sub,
      });
    }

    const now = new Date().toISOString();
    const { hash, salt } = this.crypto.hashOtp('FALLBACK');
    this.store.deliveryConfirmations.set(bookingId, {
      id: crypto.randomUUID(),
      bookingId,
      otpHash: hash,
      otpSalt: salt,
      expiresAt: Date.now(),
      attemptsCount: 0,
      maxAttempts: 5,
      usedAt: now,
      fallbackUsed: true,
      fallbackReason: dto.fallbackReason,
      evidenceUrl: dto.evidenceUrl,
      recipientNameSigned: dto.recipientNameSigned,
      confirmedLat: dto.lat,
      confirmedLng: dto.lng,
      confirmedBy: auth.sub,
      createdAt: now,
    });

    this.bookingsService.transitionStatus({
      booking,
      to: BookingStatus.DELIVERED,
      actor: 'TRAVELLER',
      actorId: auth.sub,
      reason: `Alternative delivery evidence submitted: ${dto.fallbackReason}`,
    });

    return { booking, fallbackUsed: true, deliveredAt: now };
  }

  /** Completes a DELIVERED booking and posts immutable platform commission + traveller earnings to the ledger */
  @Post('complete')
  completeBooking(
    @CurrentUser() auth: AuthUserPayload,
    @Param('bookingId') bookingId: string,
  ) {
    const booking = this.store.bookings.get(bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');

    const isAdmin = auth.roles.includes(PlatformRole.SUPER_ADMIN) || auth.roles.includes(PlatformRole.OPS_ADMIN);
    if (booking.senderId !== auth.sub && !isAdmin) {
      throw new ForbiddenException('Only the sender or an authorized admin can finalize completion.');
    }

    // Block completion if an open dispute exists
    const openDispute = Array.from(this.store.disputes.values()).find(
      (d) => d.bookingId === bookingId && (d.status === 'OPEN' || d.status === 'UNDER_REVIEW'),
    );
    if (openDispute) {
      throw new BadRequestException({
        code: 'DISPUTE_OPEN',
        message: 'Cannot complete booking or release earnings while a dispute is active.',
      });
    }

    this.bookingsService.transitionStatus({
      booking,
      to: BookingStatus.COMPLETED,
      actor: isAdmin ? 'ADMIN' : 'SENDER',
      actorId: auth.sub,
      reason: 'Delivery confirmed and completed',
    });

    const now = new Date().toISOString();
    const commKey = `ledger:commission:${booking.id}`;
    const earnKey = `ledger:earning:${booking.id}`;

    // Idempotent immutable ledger postings
    if (!this.store.ledgerEntries.some((e) => e.idempotencyKey === commKey)) {
      this.store.ledgerEntries.push({
        id: crypto.randomUUID(),
        bookingId: booking.id,
        entryType: LedgerEntryType.PLATFORM_COMMISSION,
        direction: 'CREDIT',
        amount: booking.platformCommission,
        currency: booking.currency,
        idempotencyKey: commKey,
        description: `Platform commission for booking ${booking.bookingRef}`,
        createdAt: now,
      });
    }

    if (!this.store.ledgerEntries.some((e) => e.idempotencyKey === earnKey)) {
      this.store.ledgerEntries.push({
        id: crypto.randomUUID(),
        bookingId: booking.id,
        userId: booking.travellerId,
        entryType: LedgerEntryType.TRAVELLER_EARNING,
        direction: 'CREDIT',
        amount: booking.travellerNetPayout,
        currency: booking.currency,
        idempotencyKey: earnKey,
        description: `Net traveller earning for completed booking ${booking.bookingRef}`,
        createdAt: now,
      });
    }

    this.notifications.send({
      userId: booking.travellerId,
      eventType: 'EARNINGS_CREDITED',
      title: 'Earnings Recorded!',
      body: `$${booking.travellerNetPayout} ${booking.currency} has been credited to your Carry My Parcel ZW earnings for ${booking.bookingRef}.`,
      channels: [NotificationChannel.IN_APP, NotificationChannel.PUSH],
    });

    return {
      booking,
      commissionRecorded: booking.platformCommission,
      travellerEarningRecorded: booking.travellerNetPayout,
    };
  }
}
