import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import {
  BookingStatus,
  BusinessRole,
  PaymentProvider,
  PlatformRole,
  VerificationStatus,
} from '@cmp/types';
import { ZIMBABWE_HUBS } from '@cmp/shared';
import { createConfiguredApp, MarketplaceStoreService } from '../dist/main';

const hub = (code: string) => ZIMBABWE_HUBS.find((h) => h.code === code)!;

describe('Carry My Parcel ZW — Full 16-Step E2E & Edge-Case Suite', () => {
  let app: INestApplication;
  let store: MarketplaceStoreService;

  let adminToken: string;
  let senderToken: string;
  let senderRefreshToken: string;
  let travellerToken: string;
  let travellerId: string;
  let bystanderToken: string;
  let vehicleId: string;
  let tripId: string;
  let parcelId: string;
  let bookingId: string;
  let paymentId: string;
  let paymentProviderRef: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATA_STORE = 'memory';
    const configured = await createConfiguredApp();
    app = configured.app;
    await app.init();

    store = app.get(MarketplaceStoreService);

    // Bootstrap test Super Admin account
    const regAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'superadmin@carrymyparcel.co.zw',
        phone: '+263771999000',
        password: 'SuperAdmin#2026!',
        firstName: 'QuvaQa',
        lastName: 'SuperAdmin',
      })
      .expect(201);

    const adminUser = store.users.get(regAdmin.body.data.user.id)!;
    adminUser.roles = [PlatformRole.SUPER_ADMIN, PlatformRole.USER];

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'superadmin@carrymyparcel.co.zw', password: 'SuperAdmin#2026!' })
      .expect(201);
    adminToken = adminLogin.body.data.accessToken;

    // Unrelated bystander user for privacy/security negative tests
    const bystander = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'bystander@example.co.zw',
        phone: '+263778111999',
        password: 'Bystander#2026!',
        firstName: 'Unrelated',
        lastName: 'User',
      })
      .expect(201);
    bystanderToken = bystander.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Step 1: Sender registers account and verifies phone via hashed OTP', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'rudo.sender@example.co.zw',
        phone: '0772 555 101',
        password: 'SenderPass#2026!',
        firstName: 'Rudo',
        lastName: 'Chikwanda',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.user.phoneE164).toBe('+263772555101');
    senderToken = res.body.data.accessToken;
    senderRefreshToken = res.body.data.refreshToken;

    const otpReq = await request(app.getHttpServer())
      .post('/api/v1/auth/phone/request-otp')
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(201);

    // Security requirement: OTP MUST NEVER be exposed in send/request API responses
    expect(otpReq.body.data.devOtp).toBeUndefined();
    expect(otpReq.body.data.otp).toBeUndefined();

    const devOtpRes = await request(app.getHttpServer())
      .get('/api/v1/auth/dev/test-otp?channel=SMS')
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    const devOtp = devOtpRes.body.data.code;
    expect(devOtp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/phone/verify')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ otp: devOtp })
      .expect(201);
    expect(verifyRes.body.data.phoneVerified).toBe(true);
  });

  it('Steps 2 & 3: Traveller registers, submits ID & Licence, adds vehicle & documents', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'tendai.traveller@example.co.zw',
        phone: '+263773888202',
        password: 'TravellerPass#2026!',
        firstName: 'Tendai',
        lastName: 'Moyo',
        accountIntent: 'TRAVELLER',
      })
      .expect(201);

    expect(reg.body.data.user.accountIntent).toBe('TRAVELLER');

    travellerToken = reg.body.data.accessToken;
    travellerId = reg.body.data.user.id;

    await request(app.getHttpServer())
      .post('/api/v1/verifications/identity')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        checkType: 'NATIONAL_ID',
        documentNumber: '63-123456-A-63',
        documentUrl: 'kyc/national-id.jpg',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/verifications/identity')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        checkType: 'DRIVING_LICENCE',
        documentNumber: 'ZW-DL-998877',
        documentUrl: 'kyc/licence.jpg',
      })
      .expect(201);

    const veh = await request(app.getHttpServer())
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        make: 'Toyota',
        model: 'Hilux GD-6',
        year: 2022,
        color: 'White',
        vehicleType: 'PICKUP',
        registrationNumber: 'AGB-7741',
        maxWeightKg: 60,
        maxVolumeCm3: 400000,
      })
      .expect(201);
    vehicleId = veh.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/vehicles/${vehicleId}/documents`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        documentType: 'REGISTRATION_BOOK',
        storageKey: 'vehicle/regbook.pdf',
        mimeType: 'application/pdf',
      })
      .expect(201);

    // Unverified traveller cannot publish a journey yet
    await request(app.getHttpServer())
      .post('/api/v1/journeys')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        vehicleId,
        origin: hub('HRE'),
        destination: hub('BYO'),
        departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        availableWeightKg: 50,
        availableVolumeCm3: 300000,
      })
      .expect(403);
  });

  it('Step 4: Unauthorized user blocked from admin actions; Admin verifies traveller & vehicle', async () => {
    // Non-admin attempt must fail with 403
    await request(app.getHttpServer())
      .post(`/api/v1/admin/verifications/travellers/${travellerId}/decision`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ decision: VerificationStatus.APPROVED })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/verifications/travellers/${travellerId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VerificationStatus.APPROVED, notes: 'ID and Class 4 licence verified.' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vehicles/${vehicleId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VerificationStatus.APPROVED, notes: 'ZINARA & insurance verified.' })
      .expect(201);
  });

  it('Step 5: Verified traveller publishes Harare -> Bulawayo corridor journey', async () => {
    const dep = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const res = await request(app.getHttpServer())
      .post('/api/v1/journeys')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        vehicleId,
        origin: hub('HRE'),
        destination: hub('BYO'),
        intermediateStops: [hub('CGT'), hub('KDM'), hub('KKW'), hub('GWR')],
        departureTime: dep,
        availableWeightKg: 50,
        availableVolumeCm3: 300000,
        maxDetourKm: 45,
        acceptedCategoryIds: ['cat-electronics', 'cat-documents', 'cat-clothing', 'cat-business_supplies'],
      })
      .expect(201);

    tripId = res.body.data.trip.id;
    expect(res.body.data.trip.baseDistanceKm).toBeGreaterThan(350);
  });

  it('Steps 6 & 7: Prohibited item blocked; Sender publishes Harare -> Gweru parcel and gets instant match', async () => {
    // Prohibited item test
    await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({
        categoryId: 'cat-electronics',
        pickup: hub('HRE'),
        dropoff: hub('GWR'),
        recipient: { fullName: 'Tatenda', phone: '+263774222333' },
        title: 'Jerrycan of petrol',
        description: 'Flammable fuel',
        weightKg: 10,
        lengthCm: 30,
        widthCm: 30,
        heightCm: 30,
        declaredValueUsd: 50,
        preferredDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        declarationAccepted: true,
      })
      .expect(400);

    // Valid parcel
    const res = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({
        categoryId: 'cat-electronics',
        pickup: hub('HRE'),
        dropoff: hub('GWR'),
        recipient: { fullName: 'Tatenda Sibanda', phone: '0774 222 333' },
        title: '5kVA Solar Inverter Kit',
        description: 'Sealed solar inverter with cables',
        weightKg: 12,
        lengthCm: 40,
        widthCm: 30,
        heightCm: 20,
        declaredValueUsd: 420,
        preferredDeliveryDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        declarationAccepted: true,
      })
      .expect(201);

    parcelId = res.body.data.parcel.id;
    expect(res.body.data.instantMatchesCount).toBeGreaterThanOrEqual(1);
    expect(res.body.data.instantMatches[0].tripId).toBe(tripId);
    expect(res.body.data.instantMatches[0].totalScore).toBeGreaterThan(75);
  });

  it('Steps 8 & 9: Sender requests booking, traveller proposes counter-offer, sender accepts, traveller accepts & reserves capacity', async () => {
    const reqBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${senderToken}`)
      .set('Idempotency-Key', 'e2e-booking-key-1')
      .send({ parcelId, tripId })
      .expect(201);

    bookingId = reqBooking.body.data.id;
    const suggested = reqBooking.body.data.suggestedPrice;

    // Out-of-bounds counter-offer rejected
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/counter-offer`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ proposedPrice: suggested * 3 })
      .expect(400);

    // Valid counter-offer within +/-25% bounds
    const revised = Number((suggested * 1.1).toFixed(2));
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/counter-offer`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ proposedPrice: revised })
      .expect(201);

    // Traveller cannot accept until sender approves revised price
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/accept-offer`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(201);

    const accepted = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(201);

    expect(accepted.body.data.booking.status).toBe(BookingStatus.ACCEPTED);
    expect(accepted.body.data.booking.agreedPrice).toBe(revised);
    expect(accepted.body.data.peakWeightKg).toBe(12);
  });

  it('Step 10: Sandbox payment completed via signed webhook; duplicate webhook ignored; forged webhook rejected', async () => {
    const init = await request(app.getHttpServer())
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${senderToken}`)
      .set('Idempotency-Key', 'e2e-pay-1')
      .send({ bookingId, provider: PaymentProvider.SANDBOX })
      .expect(201);

    paymentId = init.body.data.payment.id;
    paymentProviderRef = init.body.data.payment.providerReference;

    // Forged webhook signature MUST be rejected (403)
    await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/SANDBOX')
      .set('x-webhook-signature', 'forged-signature')
      .send({
        eventId: 'evt-forged-1',
        providerReference: paymentProviderRef,
        status: 'SUCCEEDED',
      })
      .expect(403);

    // Legitimate sandbox webhook confirmation
    const sim = await request(app.getHttpServer())
      .post(`/api/v1/payments/sandbox/${paymentId}/simulate`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ outcome: 'SUCCEEDED', eventId: 'evt-sbx-unique-1' })
      .expect(201);

    expect(sim.body.data.bookingStatus).toBe(BookingStatus.PAYMENT_CONFIRMED);
    expect(sim.body.data.duplicateIgnored).toBe(false);

    // Duplicate webhook MUST be safely ignored without double ledger posting
    const dup = await request(app.getHttpServer())
      .post(`/api/v1/payments/sandbox/${paymentId}/simulate`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ outcome: 'SUCCEEDED', eventId: 'evt-sbx-unique-1' })
      .expect(201);
    expect(dup.body.data.duplicateIgnored).toBe(true);
  });

  it('Step 11: Pickup OTP generated (hashed), wrong OTP fails, valid OTP confirms pickup, reuse blocked', async () => {
    const gen = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/pickup-otp/generate`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(201);

    const pickupOtp = gen.body.data.otpForSender;
    expect(pickupOtp).toMatch(/^\d{6}$/);

    // Verify stored OTP is NEVER plaintext
    const storedPickup = store.pickupConfirmations.get(bookingId)!;
    expect(storedPickup.otpHash).not.toBe(pickupOtp);

    // Wrong OTP rejected
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/pickup-otp/verify`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ otp: '000000' })
      .expect(400);

    // Valid OTP confirms pickup
    const ver = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/pickup-otp/verify`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ otp: pickupOtp, lat: -17.8292, lng: 31.0522 })
      .expect(201);
    expect(ver.body.data.booking.status).toBe(BookingStatus.PICKUP_CONFIRMED);

    // Reuse of OTP blocked
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/pickup-otp/verify`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ otp: pickupOtp })
      .expect(400);
  });

  it('Step 12: Traveller starts journey & sends GPS tracking; unrelated bystander denied access', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/journeys/${tripId}/start`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tracking/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ lat: -18.3333, lng: 29.9153, note: 'Passing Kadoma tollgate' })
      .expect(201);

    // Bystander MUST be denied access to live tracking
    await request(app.getHttpServer())
      .get(`/api/v1/tracking/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${bystanderToken}`)
      .expect(403);

    const track = await request(app.getHttpServer())
      .get(`/api/v1/tracking/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(track.body.data.liveLocationActive).toBe(true);
    expect(track.body.data.currentLocation.lat).toBeCloseTo(-18.3333, 3);
  });

  it('Steps 13, 14, 15 & 16: Delivery OTP, booking completion, ledger earnings/payout, and sender 5-star review', async () => {
    const genDel = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/delivery-otp/generate`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(201);

    const delOtp = genDel.body.data.devRecipientOtp;

    const verDel = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/delivery-otp/verify`)
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({ otp: delOtp, evidenceUrl: 'evidence/handed-to-recipient.jpg' })
      .expect(201);
    expect(verDel.body.data.booking.status).toBe(BookingStatus.DELIVERED);

    const comp = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/complete`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(201);
    expect(comp.body.data.booking.status).toBe(BookingStatus.COMPLETED);
    expect(comp.body.data.travellerEarningRecorded).toBeGreaterThan(0);

    // Live GPS tracking automatically disabled once completed
    const postTrack = await request(app.getHttpServer())
      .get(`/api/v1/tracking/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${senderToken}`)
      .expect(200);
    expect(postTrack.body.data.liveLocationActive).toBe(false);

    // Traveller checks earnings & requests payout; Admin approves
    const earnings = await request(app.getHttpServer())
      .get('/api/v1/payouts/earnings')
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(200);
    expect(earnings.body.data.availableBalanceUsd).toBe(comp.body.data.travellerEarningRecorded);

    const payoutReq = await request(app.getHttpServer())
      .post('/api/v1/payouts/request')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        amount: earnings.body.data.availableBalanceUsd,
        provider: PaymentProvider.ECOCASH,
        destinationAccount: '+263773888202',
      })
      .expect(201);

    const payoutApproved = await request(app.getHttpServer())
      .post(`/api/v1/payouts/${payoutReq.body.data.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(payoutApproved.body.data.status).toBe('PAID');

    // Sender submits 5-star review
    await request(app.getHttpServer())
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ bookingId, rating: 5, comment: 'Fast and safe delivery to Gweru!' })
      .expect(201);

    const travellerMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${travellerToken}`)
      .expect(200);
    expect(travellerMe.body.data.ratingAvg).toBe(5);
  });

  it('Edge Cases: Concurrent overbooking prevention, Business bulk CSV, Refresh Token replay detection, Pilot Analytics', async () => {
    // 1. Concurrent booking capacity test on a fresh 25kg journey
    const smallTripRes = await request(app.getHttpServer())
      .post('/api/v1/journeys')
      .set('Authorization', `Bearer ${travellerToken}`)
      .send({
        vehicleId,
        origin: hub('HRE'),
        destination: hub('BYO'),
        intermediateStops: [hub('CGT'), hub('KDM'), hub('GWR')],
        departureTime: new Date(Date.now() + 30 * 3600 * 1000).toISOString(),
        availableWeightKg: 25,
        availableVolumeCm3: 200000,
      })
      .expect(201);
    const smallTripId = smallTripRes.body.data.trip.id;

    const pA = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({
        categoryId: 'cat-clothing',
        pickup: hub('HRE'),
        dropoff: hub('BYO'),
        recipient: { fullName: 'Rec A', phone: '+263774000111' },
        title: 'Bale A',
        description: 'Clothing bale A',
        weightKg: 18,
        lengthCm: 40,
        widthCm: 30,
        heightCm: 25,
        declaredValueUsd: 100,
        preferredDeliveryDate: new Date(Date.now() + 30 * 3600 * 1000).toISOString(),
        declarationAccepted: true,
      })
      .expect(201);

    const pB = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({
        categoryId: 'cat-clothing',
        pickup: hub('HRE'),
        dropoff: hub('BYO'),
        recipient: { fullName: 'Rec B', phone: '+263774000222' },
        title: 'Bale B',
        description: 'Clothing bale B',
        weightKg: 18,
        lengthCm: 40,
        widthCm: 30,
        heightCm: 25,
        declaredValueUsd: 100,
        preferredDeliveryDate: new Date(Date.now() + 30 * 3600 * 1000).toISOString(),
        declarationAccepted: true,
      })
      .expect(201);

    const bA = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ parcelId: pA.body.data.parcel.id, tripId: smallTripId })
      .expect(201);

    const bB = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ parcelId: pB.body.data.parcel.id, tripId: smallTripId })
      .expect(201);

    // Fire BOTH accepts concurrently — per-trip lock must accept exactly one and reject the second with 409!
    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/bookings/${bA.body.data.id}/accept`)
        .set('Authorization', `Bearer ${travellerToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/bookings/${bB.body.data.id}/accept`)
        .set('Authorization', `Bearer ${travellerToken}`),
    ]);
    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    // 2. Business Portal: create business, invite employee, bulk CSV import
    const bizRes = await request(app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${senderToken}`)
      .send({
        name: 'ZimSolar Distributors Pvt Ltd',
        billingEmail: 'accounts@zimsolar.co.zw',
        phone: '+263772900800',
        address: '14 Samora Machel Ave',
        city: 'Harare',
      })
      .expect(201);
    const bizId = bizRes.body.data.business.id;

    const invRes = await request(app.getHttpServer())
      .post(`/api/v1/businesses/${bizId}/invitations`)
      .set('Authorization', `Bearer ${senderToken}`)
      .send({ email: 'bystander@example.co.zw', role: BusinessRole.DISPATCH_OFFICER })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/businesses/invitations/accept')
      .set('Authorization', `Bearer ${bystanderToken}`)
      .send({ token: invRes.body.data.invitationToken })
      .expect(201);

    const csv = [
      'title,description,categoryCode,pickupCity,dropoffCity,recipientName,recipientPhone,weightKg,declaredValueUsd',
      'Solar Panels Box,Monocrystalline accessories,ELECTRONICS,Harare,Kadoma,Farai Ndlovu,+263772111000,8,200',
      'Illegal Firearm,Restricted gun,OTHER_APPROVED,Harare,Bulawayo,Bad Actor,+263772111001,2,500',
    ].join('\n');

    const bulk = await request(app.getHttpServer())
      .post(`/api/v1/businesses/${bizId}/parcels/bulk`)
      .set('Authorization', `Bearer ${bystanderToken}`)
      .send({ csvContent: csv })
      .expect(201);
    expect(bulk.body.data.createdCount).toBe(1);
    expect(bulk.body.data.rejectedCount).toBe(1);

    // 3. Refresh token rotation & replay attack detection
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: senderRefreshToken })
      .expect(201);
    expect(rotated.body.data.accessToken).toBeTruthy();

    // Reusing old refresh token MUST fail with 401 and revoke the family!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: senderRefreshToken })
      .expect(401);

    // 4. Pilot Analytics & Admin Audit Logs reflect real transactional activity
    const analytics = await request(app.getHttpServer())
      .get('/api/v1/analytics/pilot')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analytics.body.data.actualMetrics.completedDeliveries).toBeGreaterThanOrEqual(1);
    expect(analytics.body.data.actualMetrics.verifiedTravellers).toBeGreaterThanOrEqual(1);

    const audit = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(audit.body.data.length).toBeGreaterThanOrEqual(3);
  });
});
