import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PlatformRole } from '@cmp/types';
import {
  CurrentUser,
  JwtAuthGuard,
  RequireMfa,
  Roles,
  type AuthUserPayload,
} from '../../common/auth.guard';
import { DeliveryTrackingService } from './delivery-tracking.service';

class StopTrackingDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class PublishGpsUpdateDto {
  @IsString()
  sessionId: string;

  @IsNumber()
  latitude: number;

  @IsNumber()
  longitude: number;

  @IsNumber()
  accuracy: number;

  @IsOptional()
  @IsNumber()
  speed?: number | null;

  @IsOptional()
  @IsNumber()
  heading?: number | null;

  @IsNumber()
  timestamp: number;

  @IsInt()
  @Min(1)
  sequence: number;
}

class OfflineBatchGpsDto {
  @IsString()
  sessionId: string;

  @IsArray()
  points: Array<{
    latitude: number;
    longitude: number;
    accuracy: number;
    speed?: number | null;
    heading?: number | null;
    timestamp: number;
    sequence: number;
  }>;
}

@ApiTags('Real-Time Delivery Tracking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class DeliveryTrackingController {
  constructor(private readonly trackingService: DeliveryTrackingService) {}

  @Post('deliveries/:id/tracking/start')
  startTracking(@CurrentUser() auth: AuthUserPayload, @Param('id') deliveryId: string) {
    return this.trackingService.startTrackingSession(deliveryId, auth.sub);
  }

  @Post('deliveries/:id/tracking/stop')
  stopTracking(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') deliveryId: string,
    @Body() dto: StopTrackingDto,
  ) {
    return this.trackingService.stopTrackingSession(deliveryId, auth.sub, auth.roles, dto?.reason);
  }

  @Post('deliveries/:id/tracking/location')
  publishLocation(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') deliveryId: string,
    @Body() dto: PublishGpsUpdateDto,
  ) {
    return this.trackingService.ingestLocationUpdate(deliveryId, auth.sub, dto);
  }

  @Post('deliveries/:id/tracking/locations/batch')
  syncOfflineBatch(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') deliveryId: string,
    @Body() dto: OfflineBatchGpsDto,
  ) {
    return this.trackingService.ingestOfflineBatch(deliveryId, auth.sub, dto.sessionId, dto.points);
  }

  @Get('deliveries/:id/tracking')
  getTracking(@CurrentUser() auth: AuthUserPayload, @Param('id') deliveryId: string) {
    return this.trackingService.getDeliveryTracking(deliveryId, auth.sub, auth.roles);
  }

  @Get('deliveries/:id/tracking/route')
  getRoute(@CurrentUser() auth: AuthUserPayload, @Param('id') deliveryId: string) {
    return this.trackingService.getDeliveryRoute(deliveryId, auth.sub, auth.roles);
  }

  @Get('deliveries/:id/tracking/history')
  getHistory(@CurrentUser() auth: AuthUserPayload, @Param('id') deliveryId: string) {
    return this.trackingService.getDeliveryHistory(deliveryId, auth.sub, auth.roles);
  }

  @Get('admin/tracking/active')
  @Roles(
    PlatformRole.SUPER_ADMIN,
    PlatformRole.OPS_ADMIN,
    PlatformRole.SUPPORT_ADMIN,
    PlatformRole.COMPLIANCE_ADMIN,
  )
  @RequireMfa()
  getAdminActiveDeliveries(
    @Query('courierId') courierId?: string,
    @Query('status') status?: string,
    @Query('date') date?: string,
  ) {
    return this.trackingService.listAdminActiveDeliveries({ courierId, status, date });
  }
}
