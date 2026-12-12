import { describe, it, expect } from 'vitest';
import { BookingStatus, TripStatus, UrgencyLevel, VerificationStatus } from '@cmp/types';
import {
  ZIMBABWE_HUBS,
  normalizeZimbabwePhone,
  isValidZimbabwePhone,
  sequenceMultiParcelJourney,
  evaluateParcelTripMatch,
  rankTripsForParcel,
  calculateSuggestedPrice,
  calculateCommissionSplit,
  isCounterOfferWithinBounds,
  canTransitionBookingStatus,
  screenParcelForProhibitedItems,
} from './index';

const hub = (code: string) => {
  const found = ZIMBABWE_HUBS.find((h) => h.code === code);
  if (!found) throw new Error(`Missing hub ${code}`);
  return found;
};

describe('Zimbabwe Corridor & Phone Validation', () => {
  it('normalizes and validates Zimbabwean mobile numbers', () => {
    expect(normalizeZimbabwePhone('0772 123 456')).toBe('+263772123456');
    expect(isValidZimbabwePhone('0772123456')).toBe(true);
    expect(isValidZimbabwePhone('+263783555444')).toBe(true);
    expect(isValidZimbabwePhone('+263712000111')).toBe(true);
    expect(isValidZimbabwePhone('+447700900123')).toBe(false);
  });
});

describe('Multi-Parcel Journey Sequencing & Capacity', () => {
  const hreByoRoute = [hub('HRE'), hub('CGT'), hub('KDM'), hub('KKW'), hub('GWR'), hub('BYO')];

  it('sequences Harare->Chegutu, Harare->Bulawayo, and Kadoma->Gweru parcels while reusing freed capacity', () => {
    // Max vehicle weight = 40kg.
    // P1: Harare -> Chegutu (25kg)
    // P2: Harare -> Bulawayo (15kg) => Combined Harare->Chegutu = 40kg (fits!)
    // At Chegutu, P1 (25kg) is delivered => remaining load drops to 15kg.
    // At Kadoma, P3: Kadoma -> Gweru (20kg) is picked up => load becomes 35kg (fits <= 40kg!)
    const res = sequenceMultiParcelJourney({
      baseWaypoints: hreByoRoute,
      maxWeightKg: 40,
      maxVolumeCm3: 200000,
      maxAggregateDetourKm: 40,
      parcels: [
        { parcelId: 'p1', pickup: hub('HRE'), dropoff: hub('CGT'), weightKg: 25, volumeCm3: 40000 },
        { parcelId: 'p2', pickup: hub('HRE'), dropoff: hub('BYO'), weightKg: 15, volumeCm3: 30000 },
        { parcelId: 'p3', pickup: hub('KDM'), dropoff: hub('GWR'), weightKg: 20, volumeCm3: 35000 },
      ],
    });

    expect(res.feasible).toBe(true);
    expect(res.peakWeightKg).toBe(40);
    // Verify every pickup occurs strictly before its dropoff
    for (const id of ['p1', 'p2', 'p3']) {
      const pIdx = res.stops.findIndex((s) => s.parcelId === id && s.kind === 'PICKUP');
      const dIdx = res.stops.findIndex((s) => s.parcelId === id && s.kind === 'DROPOFF');
      expect(pIdx).toBeGreaterThan(-1);
      expect(dIdx).toBeGreaterThan(pIdx);
    }
  });

  it('rejects parcels travelling in the opposite direction (Bulawayo -> Harare on Harare -> Bulawayo trip)', () => {
    const res = sequenceMultiParcelJourney({
      baseWaypoints: hreByoRoute,
      maxWeightKg: 50,
      maxVolumeCm3: 200000,
      parcels: [
        { parcelId: 'reverse', pickup: hub('BYO'), dropoff: hub('HRE'), weightKg: 5, volumeCm3: 5000 },
      ],
    });

    expect(res.feasible).toBe(false);
    expect(res.reason).toMatch(/direction is incompatible/i);
  });

  it('rejects when vehicle weight capacity is exceeded on overlapping segments', () => {
    const res = sequenceMultiParcelJourney({
      baseWaypoints: hreByoRoute,
      maxWeightKg: 30,
      maxVolumeCm3: 200000,
      parcels: [
        { parcelId: 'p1', pickup: hub('HRE'), dropoff: hub('GWR'), weightKg: 20, volumeCm3: 20000 },
        { parcelId: 'p2', pickup: hub('CGT'), dropoff: hub('BYO'), weightKg: 15, volumeCm3: 20000 },
      ],
    });

    expect(res.feasible).toBe(false);
    expect(res.reason).toMatch(/Weight capacity exceeded/i);
  });

  it('rejects parcels far off the route corridor (Mutare on Harare->Bulawayo)', () => {
    const res = sequenceMultiParcelJourney({
      baseWaypoints: hreByoRoute,
      maxWeightKg: 50,
      maxVolumeCm3: 200000,
      maxPerStopCorridorKm: 35,
      parcels: [
        { parcelId: 'mutare', pickup: hub('HRE'), dropoff: hub('MTR'), weightKg: 5, volumeCm3: 5000 },
      ],
    });

    expect(res.feasible).toBe(false);
    expect(res.reason).toMatch(/off route/i);
  });
});

describe('Route-Aware Marketplace Matching Engine', () => {
  const futureDeparture = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const futureArrival = new Date(futureDeparture.getTime() + 6 * 60 * 60 * 1000);

  const baseTrip = {
    id: 'trip-1',
    travellerId: 'traveller-1',
    travellerVerificationStatus: VerificationStatus.APPROVED,
    vehicleVerificationStatus: VerificationStatus.APPROVED,
    status: TripStatus.PUBLISHED,
    waypoints: [hub('HRE'), hub('CGT'), hub('KDM'), hub('KKW'), hub('GWR'), hub('BYO')],
    departureTime: futureDeparture,
    estimatedArrivalTime: futureArrival,
    maxWeightKg: 50,
    maxVolumeCm3: 300000,
    acceptedCategoryIds: ['cat-docs', 'cat-electronics'],
    maxAggregateDetourKm: 50,
    existingAcceptedParcels: [],
  };

  const baseParcel = {
    id: 'parcel-1',
    senderId: 'sender-1',
    pickup: hub('HRE'),
    dropoff: hub('GWR'),
    weightKg: 6,
    volumeCm3: 15000,
    categoryId: 'cat-electronics',
    preferredDeliveryDate: futureDeparture,
  };

  it('scores compatible route matches accurately and ranks better fits higher', () => {
    const exactMatch = evaluateParcelTripMatch(baseParcel, baseTrip);
    expect(exactMatch.compatible).toBe(true);
    expect(exactMatch.totalScore).toBeGreaterThan(85);

    const heavierLoadedTrip = {
      ...baseTrip,
      id: 'trip-2',
      departureTime: new Date(futureDeparture.getTime() + 20 * 60 * 60 * 1000),
      existingAcceptedParcels: [
        { parcelId: 'existing', pickup: hub('HRE'), dropoff: hub('BYO'), weightKg: 40, volumeCm3: 150000 },
      ],
    };

    const ranked = rankTripsForParcel(baseParcel, [heavierLoadedTrip, baseTrip]);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].tripId).toBe('trip-1');
    expect(ranked[0].totalScore).toBeGreaterThan(ranked[1].totalScore);
  });

  it('enforces hard constraints: unverified traveller, unsupported category, prohibited items, self-booking', () => {
    expect(
      evaluateParcelTripMatch(baseParcel, {
        ...baseTrip,
        travellerVerificationStatus: VerificationStatus.PENDING,
      }).compatible,
    ).toBe(false);

    expect(
      evaluateParcelTripMatch({ ...baseParcel, categoryId: 'cat-household' }, baseTrip).compatible,
    ).toBe(false);

    expect(
      evaluateParcelTripMatch({ ...baseParcel, isProhibited: true }, baseTrip).compatible,
    ).toBe(false);

    expect(
      evaluateParcelTripMatch({ ...baseParcel, senderId: 'traveller-1' }, baseTrip).compatible,
    ).toBe(false);
  });
});

describe('Configurable Hybrid Pricing Engine', () => {
  it('calculates suggested price, volumetric weight, counter-offer bounds, and commission split', () => {
    const quote = calculateSuggestedPrice({
      distanceKm: 439, // Harare -> Bulawayo
      weightKg: 5,
      lengthCm: 50,
      widthCm: 40,
      heightCm: 30, // 60,000 cm3 / 5000 = 12 kg volumetric (> 5kg actual)
      detourKm: 6,
      urgency: UrgencyLevel.EXPRESS,
    });

    expect(quote.billableWeightKg).toBe(12);
    expect(quote.suggestedTotal).toBeGreaterThan(quote.baseFee);
    expect(quote.platformCommission + quote.travellerNetPayout).toBeCloseTo(quote.suggestedTotal, 2);
    expect(isCounterOfferWithinBounds(quote.suggestedTotal, quote.minAllowedOffer, quote.maxAllowedOffer)).toBe(true);
    expect(isCounterOfferWithinBounds(quote.maxAllowedOffer + 5, quote.minAllowedOffer, quote.maxAllowedOffer)).toBe(false);

    const split = calculateCommissionSplit(40, 0.15);
    expect(split.platformCommission).toBe(6);
    expect(split.travellerNetPayout).toBe(34);
  });
});

describe('Booking 18-State Lifecycle State Machine', () => {
  it('enforces valid progression and blocks unauthorized or invalid transitions', () => {
    expect(
      canTransitionBookingStatus(BookingStatus.REQUESTED, BookingStatus.ACCEPTED, 'TRAVELLER').allowed,
    ).toBe(true);

    // Sender cannot accept their own booking on behalf of traveller
    expect(
      canTransitionBookingStatus(BookingStatus.REQUESTED, BookingStatus.ACCEPTED, 'SENDER').allowed,
    ).toBe(false);

    // Cannot jump straight from REQUESTED to DELIVERED
    expect(
      canTransitionBookingStatus(BookingStatus.REQUESTED, BookingStatus.DELIVERED, 'ADMIN').allowed,
    ).toBe(false);

    // System confirms payment, traveller confirms pickup & delivery
    expect(
      canTransitionBookingStatus(BookingStatus.PAYMENT_PENDING, BookingStatus.PAYMENT_CONFIRMED, 'SYSTEM').allowed,
    ).toBe(true);
    expect(
      canTransitionBookingStatus(BookingStatus.PAYMENT_CONFIRMED, BookingStatus.PICKUP_CONFIRMED, 'TRAVELLER').allowed,
    ).toBe(true);
    expect(
      canTransitionBookingStatus(BookingStatus.ARRIVED, BookingStatus.DELIVERED, 'TRAVELLER').allowed,
    ).toBe(true);
  });
});

describe('Prohibited Goods Screening', () => {
  it('blocks restricted/dangerous descriptions and allows safe parcels', () => {
    expect(screenParcelForProhibitedItems('Box of solar inverters and cables').allowed).toBe(true);
    const flagged = screenParcelForProhibitedItems('20L jerrycan of petrol and ammunition');
    expect(flagged.allowed).toBe(false);
    expect(flagged.matchedTerms).toContain('petrol');
    expect(flagged.matchedTerms).toContain('ammunition');
  });
});
