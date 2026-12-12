import {
  UrgencyLevel,
  type PriceBreakdown,
  type PricingRuleConfig,
} from '@cmp/types';

export const DEFAULT_ZW_PRICING_RULE: PricingRuleConfig = {
  id: 'default-zw-usd-v1',
  name: 'Zimbabwe Pilot Standard Corridor Pricing (USD)',
  currency: 'USD',
  baseFee: 3.5,
  perKmRate: 0.035,
  perKgRate: 0.45,
  volumetricDivisor: 5000, // Standard cm3 / 5000 = volumetric kg
  detourPerKmRate: 0.35,
  expressMultiplier: 1.25,
  sameDayMultiplier: 1.45,
  demandMultiplier: 1.0,
  minPrice: 5.0,
  maxPrice: 250.0,
  commissionRate: 0.15, // 15% configurable platform commission
  maxCounterOfferDeviationPct: 25, // Traveller can adjust +/- 25% within min/max caps
};

export interface PricingQuoteInput {
  distanceKm: number;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  detourKm?: number;
  urgency?: UrgencyLevel;
  categoryMultiplier?: number;
  routeDemandMultiplier?: number;
  businessDiscountPct?: number;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateVolumeCm3(lengthCm: number, widthCm: number, heightCm: number): number {
  return Math.max(1, Math.round(lengthCm * widthCm * heightCm));
}

export function calculateSuggestedPrice(
  input: PricingQuoteInput,
  rule: PricingRuleConfig = DEFAULT_ZW_PRICING_RULE,
): PriceBreakdown {
  const volumeCm3 = calculateVolumeCm3(input.lengthCm, input.widthCm, input.heightCm);
  const volumetricWeightKg = volumeCm3 / Math.max(1, rule.volumetricDivisor);
  const billableWeightKg = roundMoney(Math.max(input.weightKg, volumetricWeightKg));

  const baseFee = roundMoney(rule.baseFee);
  const distanceFee = roundMoney(Math.max(0, input.distanceKm) * rule.perKmRate);
  const weightFee = roundMoney(billableWeightKg * rule.perKgRate);
  const detourFee = roundMoney(Math.max(0, input.detourKm ?? 0) * rule.detourPerKmRate);

  const preSurcharge = baseFee + distanceFee + weightFee + detourFee;

  let urgencyMult = 1.0;
  if (input.urgency === UrgencyLevel.EXPRESS) urgencyMult = rule.expressMultiplier;
  if (input.urgency === UrgencyLevel.SAME_DAY) urgencyMult = rule.sameDayMultiplier;

  const urgencySurcharge = roundMoney(preSurcharge * (urgencyMult - 1));
  const effectiveDemand = input.routeDemandMultiplier ?? rule.demandMultiplier;
  const demandAdjustment = roundMoney((preSurcharge + urgencySurcharge) * (effectiveDemand - 1));

  const categoryMultiplier = input.categoryMultiplier ?? 1.0;
  let subtotal = roundMoney(
    (preSurcharge + urgencySurcharge + demandAdjustment) * categoryMultiplier,
  );

  if (input.businessDiscountPct && input.businessDiscountPct > 0) {
    const discountFactor = 1 - Math.min(30, input.businessDiscountPct) / 100;
    subtotal = roundMoney(subtotal * discountFactor);
  }

  const suggestedTotal = roundMoney(
    Math.min(rule.maxPrice, Math.max(rule.minPrice, subtotal)),
  );

  const deviation = rule.maxCounterOfferDeviationPct / 100;
  const minAllowedOffer = roundMoney(Math.max(rule.minPrice, suggestedTotal * (1 - deviation)));
  const maxAllowedOffer = roundMoney(Math.min(rule.maxPrice, suggestedTotal * (1 + deviation)));

  const platformCommission = roundMoney(suggestedTotal * rule.commissionRate);
  const travellerNetPayout = roundMoney(suggestedTotal - platformCommission);

  return {
    currency: rule.currency,
    baseFee,
    distanceFee,
    weightFee,
    detourFee,
    urgencySurcharge,
    demandAdjustment,
    categoryMultiplier,
    subtotal,
    suggestedTotal,
    minAllowedOffer,
    maxAllowedOffer,
    platformCommission,
    travellerNetPayout,
    billableWeightKg,
  };
}

export function calculateCommissionSplit(
  agreedPrice: number,
  commissionRate: number,
): { platformCommission: number; travellerNetPayout: number } {
  const safeRate = Math.max(0, Math.min(0.5, commissionRate));
  const platformCommission = roundMoney(agreedPrice * safeRate);
  const travellerNetPayout = roundMoney(agreedPrice - platformCommission);
  return { platformCommission, travellerNetPayout };
}

export function isCounterOfferWithinBounds(
  proposedPrice: number,
  minAllowedOffer: number,
  maxAllowedOffer: number,
): boolean {
  return proposedPrice >= minAllowedOffer && proposedPrice <= maxAllowedOffer;
}
