export type AccountIntent = 'SENDER' | 'TRAVELLER' | 'BOTH';

export enum AccountStatus {
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DEACTIVATED = 'DEACTIVATED',
}

export enum OtpChannel {
  EMAIL = 'EMAIL',
  SMS = 'SMS',
}

export interface AccountVerificationStatusDto {
  email: string;
  phoneE164: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  accountStatus: AccountStatus;
  bothVerified: boolean;
  recommendedNextChannel: OtpChannel | null;
  cooldownRemainingSeconds: {
    EMAIL: number;
    SMS: number;
  };
  travellerStatus: VerificationStatus;
}

export enum PlatformRole {
  USER = 'USER',
  TRAVELLER = 'TRAVELLER',
  BUSINESS_USER = 'BUSINESS_USER',
  SUPPORT_ADMIN = 'SUPPORT_ADMIN',
  COMPLIANCE_ADMIN = 'COMPLIANCE_ADMIN',
  FINANCE_ADMIN = 'FINANCE_ADMIN',
  OPS_ADMIN = 'OPS_ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum BusinessRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  OPERATIONS_MANAGER = 'OPERATIONS_MANAGER',
  DISPATCH_OFFICER = 'DISPATCH_OFFICER',
  FINANCE_OFFICER = 'FINANCE_OFFICER',
  READ_ONLY = 'READ_ONLY',
}

export enum VerificationStatus {
  UNSUBMITTED = 'UNSUBMITTED',
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  SUSPENDED = 'SUSPENDED',
}

export enum TripStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ParcelStatus {
  OPEN = 'OPEN',
  MATCHED = 'MATCHED',
  BOOKED = 'BOOKED',
  IN_TRANSIT = 'IN_TRANSIT',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  PROHIBITED_FLAGGED = 'PROHIBITED_FLAGGED',
}

export enum BookingStatus {
  REQUESTED = 'REQUESTED',
  MATCHED = 'MATCHED',
  ACCEPTED = 'ACCEPTED',
  PAYMENT_PENDING = 'PAYMENT_PENDING',
  PAYMENT_CONFIRMED = 'PAYMENT_CONFIRMED',
  PICKUP_CONFIRMED = 'PICKUP_CONFIRMED',
  IN_TRANSIT = 'IN_TRANSIT',
  ARRIVED = 'ARRIVED',
  DELIVERED = 'DELIVERED',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED',
  DELIVERY_FAILED = 'DELIVERY_FAILED',
  DISPUTED = 'DISPUTED',
  RETURN_IN_PROGRESS = 'RETURN_IN_PROGRESS',
  REFUND_PENDING = 'REFUND_PENDING',
  REFUNDED = 'REFUNDED',
}

export enum PaymentProvider {
  SANDBOX = 'SANDBOX',
  ECOCASH = 'ECOCASH',
  ONEMONEY = 'ONEMONEY',
  INNBUCKS = 'INNBUCKS',
  VISA = 'VISA',
  MASTERCARD = 'MASTERCARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
}

export enum PaymentStatus {
  INITIATED = 'INITIATED',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED',
}

export enum LedgerEntryType {
  CUSTOMER_PAYMENT = 'CUSTOMER_PAYMENT',
  PLATFORM_COMMISSION = 'PLATFORM_COMMISSION',
  TRAVELLER_EARNING = 'TRAVELLER_EARNING',
  REFUND = 'REFUND',
  PAYOUT = 'PAYOUT',
  ADJUSTMENT = 'ADJUSTMENT',
}

export enum UrgencyLevel {
  STANDARD = 'STANDARD',
  EXPRESS = 'EXPRESS',
  SAME_DAY = 'SAME_DAY',
}

export enum NotificationChannel {
  PUSH = 'PUSH',
  SMS = 'SMS',
  EMAIL = 'EMAIL',
  IN_APP = 'IN_APP',
}

export enum TrackingSessionStatus {
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  ENDED = 'ENDED',
  TERMINATED = 'TERMINATED',
}

export enum TrackingConnectionStatus {
  LIVE = 'LIVE',
  DELAYED = 'DELAYED',
  UNSTABLE = 'UNSTABLE',
  UNAVAILABLE = 'UNAVAILABLE',
}

export enum CustomerTrackingState {
  WAITING_FOR_COURIER = 'WAITING_FOR_COURIER',
  COURIER_ASSIGNED = 'COURIER_ASSIGNED',
  COURIER_HEADING_TO_PICKUP = 'COURIER_HEADING_TO_PICKUP',
  PARCEL_COLLECTED = 'PARCEL_COLLECTED',
  PARCEL_IN_TRANSIT = 'PARCEL_IN_TRANSIT',
  APPROACHING_DESTINATION = 'APPROACHING_DESTINATION',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  TRACKING_UNAVAILABLE = 'TRACKING_UNAVAILABLE',
}

export interface LiveGpsUpdatePayload {
  deliveryId: string;
  courierId: string;
  sessionId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  sequence: number;
  status: CustomerTrackingState;
}

export interface DeliveryTrackingSnapshot {
  deliveryId: string;
  bookingRef: string;
  bookingStatus: BookingStatus;
  trackingState: CustomerTrackingState;
  connectionStatus: TrackingConnectionStatus;
  firebasePath: string;
  firebaseConfigured: boolean;
  session: {
    id: string;
    status: TrackingSessionStatus;
    startedAt: string;
    endedAt: string | null;
    lastSeenAt: string | null;
    lastSequence: number;
  } | null;
  courier: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
    ratingAvg: number;
    vehicleSummary: string | null;
    canContactInApp: boolean;
  };
  pickup: GeoPoint;
  destination: GeoPoint;
  currentLocation: LiveGpsUpdatePayload | null;
  remainingDistanceKm: number | null;
  etaMinutes: number | null;
  lastUpdatedAt: string | null;
}

export interface AdminActiveDeliveryTrackingItem extends DeliveryTrackingSnapshot {
  senderName: string;
  parcelTitle: string;
  isStale: boolean;
  secondsSinceLastUpdate: number | null;
  createdAt: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  label?: string;
  city?: string;
  province?: string;
}

export interface MatchingWeights {
  routeCompatibility: number;
  detourScore: number;
  timeCompatibility: number;
  capacityAvailability: number;
  categoryCompatibility: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  routeCompatibility: 0.35,
  detourScore: 0.25,
  timeCompatibility: 0.15,
  capacityAvailability: 0.15,
  categoryCompatibility: 0.1,
};

export interface PricingRuleConfig {
  id: string;
  name: string;
  currency: 'USD' | 'ZiG';
  baseFee: number;
  perKmRate: number;
  perKgRate: number;
  volumetricDivisor: number;
  detourPerKmRate: number;
  expressMultiplier: number;
  sameDayMultiplier: number;
  demandMultiplier: number;
  minPrice: number;
  maxPrice: number;
  commissionRate: number;
  maxCounterOfferDeviationPct: number;
}

export interface PriceBreakdown {
  currency: 'USD' | 'ZiG';
  baseFee: number;
  distanceFee: number;
  weightFee: number;
  detourFee: number;
  urgencySurcharge: number;
  demandAdjustment: number;
  categoryMultiplier: number;
  subtotal: number;
  suggestedTotal: number;
  minAllowedOffer: number;
  maxAllowedOffer: number;
  platformCommission: number;
  travellerNetPayout: number;
  billableWeightKg: number;
}

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  requestId?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
