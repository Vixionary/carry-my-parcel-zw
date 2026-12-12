import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';
import { UrgencyLevel, type GeoPoint } from '@cmp/types';
import { calculateSuggestedPrice, estimateRoadDistanceKm } from '@cmp/shared';
import { MarketplaceStoreService } from '../../database/store.service';

class QuoteRequestDto {
  @IsOptional()
  @IsObject()
  pickup?: GeoPoint;

  @IsOptional()
  @IsObject()
  dropoff?: GeoPoint;

  @IsOptional()
  @IsNumber()
  @Min(1)
  distanceKm?: number;

  @IsNumber()
  @Min(0.1)
  weightKg: number;

  @IsNumber()
  @Min(1)
  lengthCm: number;

  @IsNumber()
  @Min(1)
  widthCm: number;

  @IsNumber()
  @Min(1)
  heightCm: number;

  @IsOptional()
  @IsNumber()
  detourKm?: number;

  @IsOptional()
  @IsEnum(UrgencyLevel)
  urgency?: UrgencyLevel;

  @IsOptional()
  @IsString()
  categoryId?: string;
}

@ApiTags('Pricing Engine')
@Controller('pricing')
export class PricingController {
  constructor(private readonly store: MarketplaceStoreService) {}

  @Post('quote')
  quote(@Body() dto: QuoteRequestDto) {
    const distanceKm =
      dto.distanceKm ??
      (dto.pickup && dto.dropoff ? estimateRoadDistanceKm(dto.pickup, dto.dropoff) : 100);
    const category = dto.categoryId ? this.store.categories.get(dto.categoryId) : undefined;
    const rule = this.store.getActivePricingRule();

    return {
      distanceKm,
      ruleName: rule.name,
      breakdown: calculateSuggestedPrice(
        {
          distanceKm,
          weightKg: dto.weightKg,
          lengthCm: dto.lengthCm,
          widthCm: dto.widthCm,
          heightCm: dto.heightCm,
          detourKm: dto.detourKm ?? 0,
          urgency: dto.urgency ?? UrgencyLevel.STANDARD,
          categoryMultiplier: category?.priceMultiplier ?? 1.0,
        },
        rule,
      ),
    };
  }
}
