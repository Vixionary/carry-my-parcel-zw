import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsArray, IsNumber } from 'class-validator';
import type { GeoPoint } from '@cmp/types';
import { RoutingService } from './routing.provider';

class ReverseGeocodeDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;
}

class RoutePreviewDto {
  @IsArray()
  waypoints: GeoPoint[];
}

@ApiTags('Locations & Routing')
@Controller('locations')
export class LocationsController {
  constructor(private readonly routing: RoutingService) {}

  @Get('search')
  search(@Query('q') q = '') {
    return this.routing.searchLocations(q);
  }

  @Post('reverse')
  reverse(@Body() dto: ReverseGeocodeDto) {
    return this.routing.reverseGeocode(dto.lat, dto.lng);
  }

  @Post('route-preview')
  preview(@Body() dto: RoutePreviewDto) {
    return this.routing.computeRoute(dto.waypoints);
  }
}
