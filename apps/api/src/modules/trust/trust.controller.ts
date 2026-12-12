import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import crypto from 'node:crypto';
import { BookingStatus } from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { CryptoService } from '../../common/crypto.service';
import { MarketplaceStoreService } from '../../database/store.service';
import { BookingsService } from '../bookings/bookings.service';

class CreateReviewDto {
  @IsString()
  bookingId: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsOptional()
  @IsString()
  comment?: string;
}

class CreateDisputeDto {
  @IsString()
  bookingId: string;

  @IsString()
  reasonCode: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsArray()
  evidenceUrls?: string[];
}

class CreateTicketDto {
  @IsOptional()
  @IsString()
  bookingId?: string;

  @IsString()
  subject: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
}

class CreateIncidentDto {
  @IsOptional()
  @IsString()
  bookingId?: string;

  @IsIn(['PROHIBITED_ITEM', 'DAMAGE', 'SAFETY', 'FRAUD', 'REFUSAL'])
  incidentType: 'PROHIBITED_ITEM' | 'DAMAGE' | 'SAFETY' | 'FRAUD' | 'REFUSAL';

  @IsString()
  description: string;

  @IsOptional()
  @IsArray()
  evidenceUrls?: string[];
}

@ApiTags('Reviews, Disputes, Support & Incidents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class TrustController {
  constructor(
    private readonly store: MarketplaceStoreService,
    private readonly crypto: CryptoService,
    private readonly bookingsService: BookingsService,
  ) {}

  @Post('reviews')
  createReview(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateReviewDto) {
    const booking = this.store.bookings.get(dto.bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.status !== BookingStatus.COMPLETED && booking.status !== BookingStatus.DELIVERED) {
      throw new BadRequestException('Reviews can only be submitted after delivery.');
    }
    if (booking.senderId !== auth.sub && booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Only booking participants can leave a review.');
    }

    const already = this.store.reviews.find(
      (r) => r.bookingId === dto.bookingId && r.reviewerId === auth.sub,
    );
    if (already) throw new BadRequestException('You have already reviewed this booking.');

    const revieweeId = booking.senderId === auth.sub ? booking.travellerId : booking.senderId;
    const review = {
      id: crypto.randomUUID(),
      bookingId: dto.bookingId,
      reviewerId: auth.sub,
      revieweeId,
      rating: dto.rating,
      comment: dto.comment?.trim(),
      createdAt: new Date().toISOString(),
    };
    this.store.reviews.push(review);

    // Recalculate reviewee average rating
    const received = this.store.reviews.filter((r) => r.revieweeId === revieweeId);
    const reviewee = this.store.users.get(revieweeId);
    if (reviewee) {
      reviewee.ratingCount = received.length;
      reviewee.ratingAvg = Number(
        (received.reduce((s, r) => s + r.rating, 0) / received.length).toFixed(2),
      );
    }

    return review;
  }

  @Post('disputes')
  openDispute(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateDisputeDto) {
    const booking = this.store.bookings.get(dto.bookingId);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.senderId !== auth.sub && booking.travellerId !== auth.sub) {
      throw new ForbiddenException('Only booking participants can open a dispute.');
    }

    const actor = booking.senderId === auth.sub ? 'SENDER' : 'TRAVELLER';
    if (booking.status !== BookingStatus.DISPUTED) {
      this.bookingsService.transitionStatus({
        booking,
        to: BookingStatus.DISPUTED,
        actor,
        actorId: auth.sub,
        reason: dto.reasonCode,
      });
    }

    const dispute = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      openedById: auth.sub,
      reasonCode: dto.reasonCode,
      description: dto.description,
      evidenceUrls: dto.evidenceUrls ?? [],
      status: 'OPEN' as const,
      createdAt: new Date().toISOString(),
    };
    this.store.disputes.set(dispute.id, dispute);
    return dispute;
  }

  @Post('support/tickets')
  openTicket(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateTicketDto) {
    const ticket = {
      id: crypto.randomUUID(),
      ticketRef: this.crypto.generateReference('SUP-ZW'),
      userId: auth.sub,
      bookingId: dto.bookingId,
      subject: dto.subject,
      description: dto.description,
      priority: dto.priority ?? 'NORMAL',
      status: 'OPEN' as const,
      createdAt: new Date().toISOString(),
    };
    this.store.supportTickets.set(ticket.id, ticket);
    return ticket;
  }

  @Get('support/tickets')
  myTickets(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.supportTickets.values()).filter((t) => t.userId === auth.sub);
  }

  @Post('incidents')
  reportIncident(@CurrentUser() auth: AuthUserPayload, @Body() dto: CreateIncidentDto) {
    const incident = {
      id: crypto.randomUUID(),
      bookingId: dto.bookingId,
      reporterId: auth.sub,
      incidentType: dto.incidentType,
      severity: dto.incidentType === 'PROHIBITED_ITEM' || dto.incidentType === 'SAFETY' ? ('CRITICAL' as const) : ('HIGH' as const),
      description: dto.description,
      evidenceUrls: dto.evidenceUrls ?? [],
      status: 'OPEN' as const,
      createdAt: new Date().toISOString(),
    };
    this.store.incidentReports.set(incident.id, incident);
    return incident;
  }
}
