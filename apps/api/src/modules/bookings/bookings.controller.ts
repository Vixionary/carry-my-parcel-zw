import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { BookingStatus, PlatformRole } from '@cmp/types';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService } from '../../database/store.service';
import { BookingsService } from './bookings.service';

class CreateBookingDto {
  @IsString()
  parcelId: string;

  @IsString()
  tripId: string;
}

class CounterOfferDto {
  @IsNumber()
  @Min(1)
  proposedPrice: number;
}

class ReasonDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class AdvanceStatusDto {
  @IsEnum(BookingStatus)
  status: BookingStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}

@ApiTags('Bookings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly store: MarketplaceStoreService,
  ) {}

  private isAdmin(auth: AuthUserPayload): boolean {
    return auth.roles.some((r) =>
      [PlatformRole.SUPER_ADMIN, PlatformRole.OPS_ADMIN, PlatformRole.SUPPORT_ADMIN].includes(r),
    );
  }

  @Post()
  create(
    @CurrentUser() auth: AuthUserPayload,
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.bookingsService.requestBooking(auth.sub, dto.parcelId, dto.tripId, idempotencyKey);
  }

  @Get()
  list(@CurrentUser() auth: AuthUserPayload, @Query('role') role?: 'sender' | 'traveller') {
    const all = Array.from(this.store.bookings.values());
    return all
      .filter((b) => {
        if (role === 'sender') return b.senderId === auth.sub;
        if (role === 'traveller') return b.travellerId === auth.sub;
        return b.senderId === auth.sub || b.travellerId === auth.sub;
      })
      .map((b) => ({
        ...b,
        parcel: this.store.parcels.get(b.parcelId),
        trip: this.store.trips.get(b.tripId),
      }));
  }

  @Get(':id')
  getOne(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const booking = this.store.bookings.get(id);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (booking.senderId !== auth.sub && booking.travellerId !== auth.sub && !this.isAdmin(auth)) {
      throw new ForbiddenException('Not authorized to view this booking.');
    }

    return {
      ...booking,
      parcel: this.store.parcels.get(booking.parcelId),
      trip: this.store.trips.get(booking.tripId),
      history: this.store.bookingHistory.filter((h) => h.bookingId === id),
      pickupConfirmed: Boolean(this.store.pickupConfirmations.get(id)?.usedAt),
      deliveryConfirmed: Boolean(this.store.deliveryConfirmations.get(id)?.usedAt),
    };
  }

  @Post(':id/counter-offer')
  counterOffer(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CounterOfferDto,
  ) {
    return this.bookingsService.proposeCounterOffer(auth.sub, id, dto.proposedPrice);
  }

  @Post(':id/accept-offer')
  acceptOffer(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    return this.bookingsService.acceptCounterOffer(auth.sub, id);
  }

  @Post(':id/accept')
  accept(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    return this.bookingsService.acceptBooking(auth.sub, id);
  }

  @Post(':id/reject')
  reject(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.bookingsService.rejectBooking(auth.sub, id, dto.reason);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.bookingsService.cancelBooking(auth.sub, id, this.isAdmin(auth), dto.reason);
  }

  @Post(':id/status')
  advanceStatus(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: AdvanceStatusDto,
  ) {
    return this.bookingsService.advanceOperationalStatus(
      auth.sub,
      id,
      dto.status,
      this.isAdmin(auth),
      dto.reason,
    );
  }
}
