import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import {
  AccountStatus,
  BookingStatus,
  BusinessRole,
  CustomerTrackingState,
  DEFAULT_MATCHING_WEIGHTS,
  LedgerEntryType,
  NotificationChannel,
  OtpChannel,
  ParcelStatus,
  PaymentProvider,
  PaymentStatus,
  PlatformRole,
  TrackingSessionStatus,
  TripStatus,
  UrgencyLevel,
  VerificationStatus,
  type AccountIntent,
  type GeoPoint,
  type MatchingWeights,
  type PricingRuleConfig,
} from '@cmp/types';
import {
  DEFAULT_PROHIBITED_KEYWORDS,
  DEFAULT_ZW_PRICING_RULE,
  ZIMBABWE_HUBS,
} from '@cmp/shared';

export interface UserEntity {
  id: string;
  email: string;
  phoneE164: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  preferredCurrency: 'USD' | 'ZiG';
  phoneVerified: boolean;
  emailVerified: boolean;
  phoneVerifiedAt?: string;
  emailVerifiedAt?: string;
  accountStatus: AccountStatus;
  accountIntent: AccountIntent;
  travellerStatus: VerificationStatus;
  roles: PlatformRole[];
  isSuspended: boolean;
  suspensionReason?: string;
  mfaEnabled: boolean;
  mfaSecretEncrypted?: string;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionEntity {
  id: string;
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  expiresAt: string;
  revokedAt?: string;
  createdAt: string;
}

export interface RefreshTokenEntity {
  id: string;
  userId: string;
  sessionId: string;
  tokenHash: string;
  tokenFamily: string;
  expiresAt: string;
  usedAt?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface AccountOtpEntity {
  id: string;
  userId: string;
  channel: OtpChannel;
  targetContact: string;
  otpHash: string;
  otpSalt: string;
  expiresAt: number;
  cooldownUntil: number;
  attemptsCount: number;
  maxAttempts: number;
  invalidatedAt?: number;
  usedAt?: number;
  createdAt: number;
}

export interface VerificationCheckEntity {
  id: string;
  userId: string;
  checkType: 'NATIONAL_ID' | 'DRIVING_LICENCE' | 'SELFIE';
  documentNumber: string;
  documentUrl: string;
  status: VerificationStatus;
  reviewerId?: string;
  reviewNotes?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface VehicleDocumentEntity {
  id: string;
  documentType: 'REGISTRATION_BOOK' | 'INSURANCE' | 'ROADWORTHINESS' | 'OWNER_AUTHORIZATION' | 'PHOTO';
  storageKey: string;
  mimeType: string;
  status: VerificationStatus;
  expiresAt?: string;
  uploadedAt: string;
}

export interface VehicleEntity {
  id: string;
  ownerId: string;
  make: string;
  model: string;
  year: number;
  color: string;
  vehicleType: string;
  registrationNumber: string;
  maxWeightKg: number;
  maxVolumeCm3: number;
  isOwnerAuthorized: boolean;
  insuranceExpiresAt?: string;
  roadworthyExpiresAt?: string;
  verificationStatus: VerificationStatus;
  isActive: boolean;
  documents: VehicleDocumentEntity[];
  verificationHistory: Array<{
    fromStatus: VerificationStatus;
    toStatus: VerificationStatus;
    reviewerId: string;
    notes?: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface BusinessEntity {
  id: string;
  name: string;
  registrationNumber?: string;
  vatNumber?: string;
  industry?: string;
  billingEmail: string;
  phoneE164: string;
  address: string;
  city: string;
  verificationStatus: VerificationStatus;
  discountPct: number;
  apiIntegrationReady: boolean;
  createdAt: string;
}

export interface BusinessMemberEntity {
  id: string;
  businessId: string;
  userId: string;
  role: BusinessRole;
  isActive: boolean;
  joinedAt: string;
}

export interface BusinessInvitationEntity {
  id: string;
  businessId: string;
  email: string;
  role: BusinessRole;
  tokenHash: string;
  invitedBy: string;
  expiresAt: string;
  acceptedAt?: string;
  createdAt: string;
}

export interface ParcelCategoryEntity {
  id: string;
  code: string;
  name: string;
  description: string;
  priceMultiplier: number;
  isPermitted: boolean;
  requiresReview: boolean;
}

export interface ProhibitedItemEntity {
  id: string;
  name: string;
  keyword: string;
  reason: string;
  severity: 'BLOCK' | 'MANUAL_REVIEW';
  isActive: boolean;
}

export interface TripStopEntity {
  id: string;
  tripId: string;
  kind: 'ORIGIN' | 'WAYPOINT' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';
  location: GeoPoint;
  parcelId?: string;
  sequenceOrder: number;
  etaAt?: string;
  arrivedAt?: string;
}

export interface TripEntity {
  id: string;
  travellerId: string;
  vehicleId: string;
  origin: GeoPoint;
  destination: GeoPoint;
  intermediateStops: GeoPoint[];
  waypoints: GeoPoint[];
  baseDistanceKm: number;
  departureTime: string;
  estimatedArrivalTime: string;
  availableWeightKg: number;
  availableVolumeCm3: number;
  maxDetourKm: number;
  acceptedCategoryIds: string[];
  pickupPreferences?: string;
  deliveryPreferences?: string;
  status: TripStatus;
  stops: TripStopEntity[];
  createdAt: string;
}

export interface CapacityReservationEntity {
  id: string;
  tripId: string;
  bookingId: string;
  parcelId: string;
  reservedWeightKg: number;
  reservedVolumeCm3: number;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  status: 'HELD' | 'COMMITTED' | 'RELEASED';
  createdAt: string;
}

export interface ParcelEntity {
  id: string;
  trackingCode: string;
  senderId: string;
  businessId?: string;
  categoryId: string;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  recipient: {
    fullName: string;
    phoneE164: string;
    alternatePhone?: string;
    email?: string;
    deliveryNotes?: string;
  };
  title: string;
  description: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  volumeCm3: number;
  declaredValueUsd: number;
  urgency: UrgencyLevel;
  preferredDeliveryDate: string;
  pickupInstructions?: string;
  deliveryInstructions?: string;
  declarationAccepted: boolean;
  imageUrls: string[];
  status: ParcelStatus;
  createdAt: string;
}

export interface BookingHistoryEntity {
  id: string;
  bookingId: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  actorId?: string;
  actorRole: string;
  reason?: string;
  createdAt: string;
}

export interface BookingEntity {
  id: string;
  bookingRef: string;
  parcelId: string;
  tripId: string;
  senderId: string;
  travellerId: string;
  currency: 'USD' | 'ZiG';
  suggestedPrice: number;
  proposedPrice?: number;
  agreedPrice: number;
  minAllowedOffer: number;
  maxAllowedOffer: number;
  platformCommission: number;
  travellerNetPayout: number;
  commissionRate: number;
  priceAcceptedBySender: boolean;
  pricingSnapshot: Record<string, unknown>;
  status: BookingStatus;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OtpConfirmationEntity {
  id: string;
  bookingId: string;
  otpHash: string;
  otpSalt: string;
  expiresAt: number;
  attemptsCount: number;
  maxAttempts: number;
  usedAt?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  evidenceUrl?: string;
  recipientNameSigned?: string;
  confirmedLat?: number;
  confirmedLng?: number;
  confirmedBy?: string;
  createdAt: string;
}

export interface PaymentEntity {
  id: string;
  bookingId: string;
  payerId: string;
  provider: PaymentProvider;
  amount: number;
  currency: 'USD' | 'ZiG';
  status: PaymentStatus;
  idempotencyKey: string;
  providerReference: string;
  checkoutUrl?: string;
  failureReason?: string;
  confirmedAt?: string;
  createdAt: string;
}

export interface PaymentWebhookEntity {
  id: string;
  paymentId?: string;
  provider: PaymentProvider;
  providerEventId: string;
  signatureValid: boolean;
  payload: Record<string, unknown>;
  processingStatus: 'PROCESSED' | 'DUPLICATE_IGNORED' | 'FAILED';
  receivedAt: string;
}

export interface RefundEntity {
  id: string;
  paymentId: string;
  bookingId: string;
  amount: number;
  currency: 'USD' | 'ZiG';
  reason: string;
  status: 'REQUESTED' | 'COMPLETED' | 'REJECTED';
  idempotencyKey: string;
  requestedBy: string;
  approvedBy?: string;
  processedAt?: string;
  createdAt: string;
}

export interface PayoutEntity {
  id: string;
  travellerId: string;
  amount: number;
  currency: 'USD' | 'ZiG';
  provider: PaymentProvider;
  destinationEncrypted: string;
  status: 'REQUESTED' | 'PAID' | 'REJECTED';
  idempotencyKey: string;
  approvedBy?: string;
  paidAt?: string;
  createdAt: string;
}

export interface LedgerEntryEntity {
  id: string;
  bookingId?: string;
  userId?: string;
  entryType: LedgerEntryType;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  currency: 'USD' | 'ZiG';
  idempotencyKey: string;
  referenceId?: string;
  description: string;
  createdAt: string;
}

export interface TrackingEventEntity {
  id: string;
  bookingId: string;
  tripId?: string;
  eventType: 'STATUS_UPDATE' | 'LOCATION_PING' | 'STOP_ARRIVAL' | 'SESSION_STARTED' | 'SESSION_STOPPED';
  description: string;
  metadata?: Record<string, unknown>;
  latitude?: number;
  longitude?: number;
  recordedAt: string;
}

export interface DeliveryTrackingSessionEntity {
  id: string;
  bookingId: string;
  courierId: string;
  startedAt: string;
  endedAt: string | null;
  lastSeenAt: string | null;
  lastSequence: number;
  status: TrackingSessionStatus;
  createdAt: string;
}

export interface DeliveryLocationHistoryEntity {
  id: string;
  trackingSessionId: string;
  bookingId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  sequence: number;
  recordedAt: string;
  timestampMs: number;
}

export interface TrackingSyncOutboxEntity {
  id: string;
  deliveryId: string;
  operation: 'SYNC_ACCESS' | 'SYNC_LIVE_POINT' | 'STOP_SESSION';
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  retryCount: number;
  lastError?: string;
  processedAt?: string;
  createdAt: string;
}

export interface CachedTrackingRouteEntity {
  deliveryId: string;
  origin: GeoPoint;
  destination: GeoPoint;
  distanceKm: number;
  durationMinutes: number;
  polyline: GeoPoint[];
  providerUsed: 'google-routes' | 'mapbox' | 'fallback';
  calculatedAtMs: number;
}

export interface NotificationEntity {
  id: string;
  userId: string;
  channel: NotificationChannel;
  eventType: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
  deliveryStatus: 'SENT' | 'QUEUED' | 'FAILED';
  readAt?: string;
  createdAt: string;
}

export interface NotificationPreferenceEntity {
  userId: string;
  pushEnabled: boolean;
  smsEnabled: boolean;
  emailEnabled: boolean;
  marketingOptIn: boolean;
}

export interface ConversationEntity {
  id: string;
  bookingId: string;
  participants: string[];
  createdAt: string;
}

export interface MessageEntity {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface ReviewEntity {
  id: string;
  bookingId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  comment?: string;
  createdAt: string;
}

export interface DisputeEntity {
  id: string;
  bookingId: string;
  openedById: string;
  reasonCode: string;
  description: string;
  evidenceUrls: string[];
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_REFUND' | 'RESOLVED_RELEASE_PAYOUT' | 'CLOSED';
  resolution?: string;
  resolvedById?: string;
  resolvedAt?: string;
  createdAt: string;
}

export interface SupportTicketEntity {
  id: string;
  ticketRef: string;
  userId: string;
  bookingId?: string;
  subject: string;
  description: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  createdAt: string;
}

export interface IncidentReportEntity {
  id: string;
  bookingId?: string;
  reporterId: string;
  incidentType: 'PROHIBITED_ITEM' | 'DAMAGE' | 'SAFETY' | 'FRAUD' | 'REFUSAL';
  severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  evidenceUrls: string[];
  status: 'OPEN' | 'INVESTIGATING' | 'CLOSED';
  createdAt: string;
}

export interface AuditLogEntity {
  id: string;
  actorId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  createdAt: string;
}

@Injectable()
export class MarketplaceStoreService {
  readonly users = new Map<string, UserEntity>();
  readonly sessions = new Map<string, SessionEntity>();
  readonly refreshTokens = new Map<string, RefreshTokenEntity>();
  readonly accountOtps: AccountOtpEntity[] = [];
  readonly verificationChecks = new Map<string, VerificationCheckEntity>();
  readonly vehicles = new Map<string, VehicleEntity>();
  readonly businesses = new Map<string, BusinessEntity>();
  readonly businessMembers = new Map<string, BusinessMemberEntity>();
  readonly businessInvitations = new Map<string, BusinessInvitationEntity>();
  readonly categories = new Map<string, ParcelCategoryEntity>();
  readonly prohibitedItems = new Map<string, ProhibitedItemEntity>();
  readonly trips = new Map<string, TripEntity>();
  readonly capacityReservations = new Map<string, CapacityReservationEntity>();
  readonly parcels = new Map<string, ParcelEntity>();
  readonly bookings = new Map<string, BookingEntity>();
  readonly bookingHistory: BookingHistoryEntity[] = [];
  readonly pickupConfirmations = new Map<string, OtpConfirmationEntity>();
  readonly deliveryConfirmations = new Map<string, OtpConfirmationEntity>();
  readonly pricingRules = new Map<string, PricingRuleConfig>();
  readonly payments = new Map<string, PaymentEntity>();
  readonly paymentWebhooks = new Map<string, PaymentWebhookEntity>();
  readonly refunds = new Map<string, RefundEntity>();
  readonly payouts = new Map<string, PayoutEntity>();
  readonly ledgerEntries: LedgerEntryEntity[] = [];
  readonly trackingEvents: TrackingEventEntity[] = [];
  readonly trackingSessions = new Map<string, DeliveryTrackingSessionEntity>();
  readonly locationHistory: DeliveryLocationHistoryEntity[] = [];
  readonly trackingOutbox: TrackingSyncOutboxEntity[] = [];
  readonly routeCache = new Map<string, CachedTrackingRouteEntity>();
  readonly notifications: NotificationEntity[] = [];
  readonly notificationPreferences = new Map<string, NotificationPreferenceEntity>();
  readonly conversations = new Map<string, ConversationEntity>();
  readonly messages: MessageEntity[] = [];
  readonly reviews: ReviewEntity[] = [];
  readonly disputes = new Map<string, DisputeEntity>();
  readonly supportTickets = new Map<string, SupportTicketEntity>();
  readonly incidentReports = new Map<string, IncidentReportEntity>();
  readonly auditLogs: AuditLogEntity[] = [];
  readonly idempotencyCache = new Map<string, unknown>();

  matchingWeights: MatchingWeights = { ...DEFAULT_MATCHING_WEIGHTS };

  /** Per-trip async mutex preventing concurrent capacity overbooking */
  private readonly tripLocks = new Map<string, Promise<void>>();

  constructor() {
    this.seedCoreReferenceData();
  }

  seedCoreReferenceData(): void {
    const defaultCategories: Array<Omit<ParcelCategoryEntity, 'id'>> = [
      { code: 'DOCUMENTS', name: 'Documents & Envelopes', description: 'Contracts, certificates, printed matter', priceMultiplier: 0.9, isPermitted: true, requiresReview: false },
      { code: 'CLOTHING', name: 'Clothing & Textiles', description: 'Apparel, footwear, fabrics', priceMultiplier: 1.0, isPermitted: true, requiresReview: false },
      { code: 'ELECTRONICS', name: 'Electronics & Accessories', description: 'Phones, laptops, solar & inverters', priceMultiplier: 1.2, isPermitted: true, requiresReview: false },
      { code: 'RETAIL', name: 'Retail Products', description: 'Packaged consumer & e-commerce goods', priceMultiplier: 1.0, isPermitted: true, requiresReview: false },
      { code: 'HOUSEHOLD', name: 'Household Goods', description: 'Small appliances & home goods', priceMultiplier: 1.05, isPermitted: true, requiresReview: false },
      { code: 'BUSINESS_SUPPLIES', name: 'Business Supplies', description: 'Commercial stock, spare parts, stationery', priceMultiplier: 1.0, isPermitted: true, requiresReview: false },
      { code: 'BOOKS', name: 'Books & Educational Materials', description: 'Textbooks & educational kits', priceMultiplier: 0.95, isPermitted: true, requiresReview: false },
      { code: 'OTHER_APPROVED', name: 'Other Approved Goods', description: 'Other legal non-restricted goods', priceMultiplier: 1.0, isPermitted: true, requiresReview: false },
    ];

    for (const c of defaultCategories) {
      const id = `cat-${c.code.toLowerCase()}`;
      if (!this.categories.has(id)) {
        this.categories.set(id, { id, ...c });
      }
    }

    for (const kw of DEFAULT_PROHIBITED_KEYWORDS) {
      const id = `proh-${kw.replace(/\s+/g, '-')}`;
      if (!this.prohibitedItems.has(id)) {
        this.prohibitedItems.set(id, {
          id,
          name: kw.toUpperCase(),
          keyword: kw,
          reason: 'Prohibited under Carry My Parcel ZW Safety Policy & Zimbabwe law.',
          severity: 'BLOCK',
          isActive: true,
        });
      }
    }

    if (!this.pricingRules.has(DEFAULT_ZW_PRICING_RULE.id)) {
      this.pricingRules.set(DEFAULT_ZW_PRICING_RULE.id, { ...DEFAULT_ZW_PRICING_RULE });
    }
  }

  getActivePricingRule(): PricingRuleConfig {
    return (
      this.pricingRules.get(DEFAULT_ZW_PRICING_RULE.id) ||
      Array.from(this.pricingRules.values())[0] ||
      DEFAULT_ZW_PRICING_RULE
    );
  }

  getZimbabweHubs() {
    return ZIMBABWE_HUBS;
  }

  recordAudit(entry: Omit<AuditLogEntity, 'id' | 'createdAt'>): AuditLogEntity {
    const full: AuditLogEntity = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...entry,
    };
    this.auditLogs.push(full);
    return full;
  }

  /**
   * Serializes critical sections per tripId (equivalent to PostgreSQL SELECT ... FOR UPDATE on trips).
   */
  async withTripLock<T>(tripId: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = this.tripLocks.get(tripId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    this.tripLocks.set(tripId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.tripLocks.get(tripId) === chained) {
        this.tripLocks.delete(tripId);
      }
    }
  }
}
