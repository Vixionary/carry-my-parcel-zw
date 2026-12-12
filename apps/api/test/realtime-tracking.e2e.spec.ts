import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import {
  BookingStatus,
  CustomerTrackingState,
  PaymentProvider,
  PlatformRole,
  TrackingConnectionStatus,
  TrackingSessionStatus,
  VerificationStatus,
} from '@cmp/types';
import {
  ZIMBABWE_HUBS,
  computeTrackingConnectionStatus,
  shouldRecalculateTrackingRoute,
} from '@cmp/shared';
import {
  createConfiguredApp,
  MarketplaceStoreService,
  FirebaseRealtimeService,
  TrackingOutboxService,
} from '../dist/main';

const hub = (code: string) => ZIMBABWE_HUBS.find((h) => h.code === code)!;

describe('Real-Time Courier Tracking — Sessions, GPS Validation, Firebase Outbox & Admin Fleet', () => {
  let app: INestApplication;
  let store: MarketplaceStoreService;
  let firebaseSvc: FirebaseRealtimeService;
  let outboxSvc: TrackingOutboxService;

  let adminToken: string;
  let senderToken: string;
  let courierToken: string;
  let bystanderToken: string;
  let courierId: string;
  let tripId: string;
  let deliveryId1: string;
  let deliveryId2: string;
  let sessionId1: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATA_STORE = 'memory';
    const configured = await createConfiguredApp();
    app = configured.app;
    await app.init();

    store = app.get(MarketplaceStoreService);
    firebaseSvc = app.get(FirebaseRealtimeService);
    outboxSvc = app.get(TrackingOutboxService);

    // 1. Register Admin
    const regAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Ops Admin',
        email: 'tracking.admin@carrymyparcel.co.zw',
        phone: '+263771800001',
        password: 'AdminPassword#2026!',
        confirmPassword: 'AdminPassword#2026!',
      })
      .expect(201);
    store.users.get(regAdmin.body.data.user.id)!.roles = [PlatformRole.SUPER_ADMIN, PlatformRole.USER];
    const loginAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'tracking.admin@carrymyparcel.co.zw', password: 'AdminPassword#2026!' })
      .expect(201);
    adminToken = loginAdmin.body.data.accessToken;

    // 2. Register Sender, Courier & Unauthorised Bystander
    const regSender = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Rudo Sender',
        email: 'tracking.sender@example.co.zw',
        phone: '+263772800002',
        password: 'SenderPassword#2026!',
        confirmPassword: 'SenderPassword#2026!',
      })
      .expect(201);
    senderToken = regSender.body.data.accessToken;

    const regCourier = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Tendai Courier',
        email: 'tracking.courier@example.co.zw',
        phone: '+263773800003',
        password: 'CourierPassword#2026!',
        confirmPassword: 'CourierPassword#2026!',
        accountIntent: 'TRAVELLER',
      })
      .expect(201);
    courierToken = regCourier.body.data.accessToken;
    courierId = regCourier.body.data.user.id;

    const regBystander = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Unauthorised Outsider',
        email: 'tracking.outsider@example.co.zw',
        phone: '+263774800004',
        password: 'OutsiderPassword#2026!',
        confirmPassword: 'OutsiderPassword#2026!',
      })
      .expect(201);
    bystanderToken = regBystander.body.data.accessToken;

    // Approve courier + vehicle
    const veh = await request(app.getHttpServer())
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        make: 'Toyota',
        model: 'Hilux',
        year: 2022,
        color: 'White',
        vehicleType: 'PICKUP',
        registrationNumber: 'AGF-9001',
        maxWeightKg: 100,
        maxVolumeCm3: 500000,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/verifications/travellers/${courierId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VerificationStatus.APPROVED })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vehicles/${veh.body.data.id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VerificationStatus.APPROVED })
      .expect(201);

    // Publish Harare -> Bulawayo journey
    const tripRes = await request(app.getHttpServer())
      .post('/api/v1/journeys')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        vehicleId: veh.body.data.id,
        origin: hub('HRE'),
        destination: hub('BYO'),
        intermediateStops: [hub('CGT'), hub('KDM'), hub('KKW'), hub('GWR')],
        departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        availableWeightKg: 80,
        availableVolumeCm3: 400000,
      })
      .expect(201);
    tripId = tripRes.body.data.trip.id;

    // Create & pay two deliveries on this journey
    const createPaidDelivery = async (title: string, destCode: string) => {
      const p = await request(app.getHttpServer())
        .post('/api/v1/parcels')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({
          categoryId: 'cat-electronics',
          pickup: hub('HRE'),
          dropoff: hub(destCode),
          recipient: { fullName: 'Recipient', phone: '+263775111222' },
          title,
          description: 'Tracked delivery test',
          weightKg: 6,
          lengthCm: 30,
          widthCm: 25,
          heightCm: 20,
          declaredValueUsd: 150,
          preferredDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          declarationAccepted: true,
        })
        .expect(201);

      const b = await request(app.getHttpServer())
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({ parcelId: p.body.data.parcel.id, tripId })
        .expect(201);
      const bId = b.body.data.id;

      await request(app.getHttpServer())
        .post(`/api/v1/bookings/${bId}/accept`)
        .set('Authorization', `Bearer ${courierToken}`)
        .expect(201);

      const pay = await request(app.getHttpServer())
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${senderToken}`)
        .send({ bookingId: bId, provider: PaymentProvider.SANDBOX })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/payments/sandbox/${pay.body.data.payment.id}/simulate`)
        .set('Authorization', `Bearer ${senderToken}`)
        .send({ outcome: 'SUCCEEDED' })
        .expect(201);

      return bId as string;
    };

    deliveryId1 = await createPaidDelivery('Solar Controller', 'GWR');
    deliveryId2 = await createPaidDelivery('Medical Textbooks', 'BYO');
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Mints Firebase token response with verified server-side admin claims (never trusts client)', async () => {
    const adminFb = await request(app.getHttpServer())
      .post('/api/v1/auth/firebase-token')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(adminFb.body.data.claims.isAdmin).toBe(true);

    const customerFb = await request(app.getHttpServer())
      .post('/api/v1/auth/firebase-token')
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(201);
    expect(customerFb.body.data.claims.isAdmin).toBe(false);
  });

  it('2. Courier starts tracking session, blocks duplicate simultaneous session, blocks non-assigned users', async () => {
    // Non-assigned bystander cannot start tracking
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/start`)
      .set('Authorization', `Bearer ${bystanderToken}`)
      .expect(403);

    const startRes = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/start`)
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(201);
    sessionId1 = startRes.body.data.session.id;
    expect(startRes.body.data.session.status).toBe(TrackingSessionStatus.ACTIVE);
    expect(firebaseSvc.mirrorTrackingAccess.get(deliveryId1)?.courierUid).toBe(courierId);

    // Duplicate simultaneous active session MUST be rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/start`)
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(409);
  });

  it('3. Validates GPS accuracy, monotonic sequence, spoofed jumps, offline batch sync, and freshness thresholds', async () => {
    const now = Date.now();

    // Valid point #1 (Harare CBD)
    const pt1 = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        latitude: -17.8292,
        longitude: 31.0522,
        accuracy: 12,
        speed: 18.5,
        heading: 240,
        timestamp: now - 15_000,
        sequence: 1,
      })
      .expect(201);
    expect(pt1.body.data.accepted).toBe(true);

    // Replayed sequence #1 rejected
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        latitude: -17.83,
        longitude: 31.05,
        accuracy: 10,
        timestamp: now - 10_000,
        sequence: 1,
      })
      .expect(400);

    // Wildly inaccurate GPS (500m) rejected
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        latitude: -17.835,
        longitude: 31.045,
        accuracy: 500,
        timestamp: now - 10_000,
        sequence: 2,
      })
      .expect(400);

    // Implausible GPS teleport jump (Harare -> Bulawayo in 5 seconds) rejected
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        latitude: -20.1325,
        longitude: 28.6265,
        accuracy: 10,
        timestamp: now - 10_000,
        sequence: 2,
      })
      .expect(400);

    // Offline queued batch flush (sequences 2 & 3 arriving in order)
    const batch = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/locations/batch`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        points: [
          {
            latitude: -17.8301,
            longitude: 31.0505,
            accuracy: 14,
            speed: 19,
            heading: 245,
            timestamp: now - 8_000,
            sequence: 2,
          },
          {
            latitude: -17.8312,
            longitude: 31.0488,
            accuracy: 11,
            speed: 20,
            heading: 248,
            timestamp: now - 2_000,
            sequence: 3,
          },
        ],
      })
      .expect(201);
    expect(batch.body.data.acceptedCount).toBe(2);

    // Verify LIVE / DELAYED / UNSTABLE / UNAVAILABLE thresholds
    expect(computeTrackingConnectionStatus(now - 5_000, now).status).toBe(TrackingConnectionStatus.LIVE);
    expect(computeTrackingConnectionStatus(now - 15_000, now).status).toBe(TrackingConnectionStatus.DELAYED);
    expect(computeTrackingConnectionStatus(now - 40_000, now).status).toBe(TrackingConnectionStatus.UNSTABLE);
    expect(computeTrackingConnectionStatus(now - 90_000, now).status).toBe(TrackingConnectionStatus.UNAVAILABLE);
  });

  it('4. Customer sees live tracking & cached route; unauthorised user blocked; Admin monitors multiple deliveries', async () => {
    // Unauthorised outsider blocked
    await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId1}/tracking`)
      .set('Authorization', `Bearer ${bystanderToken}`)
      .expect(403);

    // Authorised customer gets full live tracking snapshot
    const snap = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId1}/tracking`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(snap.body.data.connectionStatus).toBe(TrackingConnectionStatus.LIVE);
    expect(snap.body.data.trackingState).toBe(CustomerTrackingState.COURIER_HEADING_TO_PICKUP);
    expect(snap.body.data.courier.fullName).toBe('Tendai Courier');
    expect(snap.body.data.currentLocation.sequence).toBe(3);

    // Route endpoint caches calculations so routes aren't recalculated every 5 seconds
    const r1 = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId1}/tracking/route`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(r1.body.data.fromCache).toBe(false);

    const r2 = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId1}/tracking/route`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(r2.body.data.fromCache).toBe(true);

    expect(
      shouldRecalculateTrackingRoute({
        lastCalculatedAtMs: Date.now() - 5000,
        lastOrigin: { lat: -17.83, lng: 31.05 },
        currentPosition: { lat: -17.8302, lng: 31.0501 },
      }),
    ).toBe(false);

    // Start second delivery tracking to verify Admin monitors multiple concurrent deliveries
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId2}/tracking/start`)
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(201);

    // Non-admin blocked from admin tracking fleet view
    await request(app.getHttpServer())
      .get('/api/v1/admin/tracking/active')
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(403);

    const fleet = await request(app.getHttpServer())
      .get(`/api/v1/admin/tracking/active?courierId=${courierId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(fleet.body.data.totalActive).toBeGreaterThanOrEqual(2);
    expect(fleet.body.data.staleCount).toBeGreaterThanOrEqual(1); // deliveryId2 has no GPS point yet -> stale!
  });

  it('5. Outbox handles Firebase write failures & reconciles cleanly; cancelling/completing delivery auto-stops tracking', async () => {
    // Simulate Firebase RTDB transient failure and verify outbox catches & reconciles it
    firebaseSvc.simulateSyncFailure = true;
    try {
      await request(app.getHttpServer())
        .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
        .set('Authorization', `Bearer ${courierToken}`)
        .send({
          sessionId: sessionId1,
          latitude: -17.832,
          longitude: 31.047,
          accuracy: 10,
          timestamp: Date.now(),
          sequence: 4,
        })
        .expect(201);
    } finally {
      firebaseSvc.simulateSyncFailure = false;
    }

    const pendingBefore = store.trackingOutbox.filter((e) => e.status === 'PENDING').length;
    expect(pendingBefore).toBeGreaterThanOrEqual(1);

    const recon = await outboxSvc.reconcilePending();
    expect(recon.succeeded).toBeGreaterThanOrEqual(1);
    expect(recon.remaining).toBe(0);

    // Cancel deliveryId2 -> active tracking session MUST automatically terminate!
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${deliveryId2}/cancel`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ reason: 'Sender cancelled test' })
      .expect(201);

    const snapCancelled = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId2}/tracking`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(snapCancelled.body.data.trackingState).toBe(CustomerTrackingState.CANCELLED);
    expect(snapCancelled.body.data.session.status).toBe(TrackingSessionStatus.TERMINATED);

    // History returns recorded GPS points
    const hist = await request(app.getHttpServer())
      .get(`/api/v1/deliveries/${deliveryId1}/tracking/history`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(hist.body.data.locationHistoryCount).toBe(4);

    // Courier manually stops deliveryId1 session -> subsequent GPS update rejected
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/stop`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ reason: 'Completed shift' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId1}/tracking/location`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        sessionId: sessionId1,
        latitude: -17.833,
        longitude: 31.046,
        accuracy: 10,
        timestamp: Date.now(),
        sequence: 5,
      })
      .expect(400);
  });
});
