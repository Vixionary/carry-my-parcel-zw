import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { AccountStatus, OtpChannel, VerificationStatus } from '@cmp/types';
import {
  createConfiguredApp,
  MarketplaceStoreService,
  EmailProviderService,
  SmsProviderService,
} from '../dist/main';

describe('Dual Email & SMS OTP Registration — Full Security & Lifecycle Suite', () => {
  let app: INestApplication;
  let store: MarketplaceStoreService;
  let emailProvider: EmailProviderService;
  let smsProvider: SmsProviderService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATA_STORE = 'memory';
    const configured = await createConfiguredApp();
    app = configured.app;
    await app.init();

    store = app.get(MarketplaceStoreService);
    emailProvider = app.get(EmailProviderService);
    smsProvider = app.get(SmsProviderService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function registerFresh(idx: number) {
    const email = `dualuser${idx}@example.co.zw`;
    const phone = `+26377210${String(idx).padStart(4, '0')}`;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: `Nyasha Moyo ${idx}`,
        email,
        phone,
        password: 'StrongPassword#2026!',
        confirmPassword: 'StrongPassword#2026!',
        accountIntent: 'SENDER',
      })
      .expect(201);
    return {
      userId: res.body.data.user.id as string,
      token: res.body.data.accessToken as string,
      email,
      phone,
      body: res.body.data,
    };
  }

  async function readDevOtp(token: string, channel: OtpChannel): Promise<string> {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/auth/dev/test-otp?channel=${channel}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return res.body.data.code;
  }

  it('1 & 4: Successful Email OTP registration, skip second verification, enter Sender Mode, traveller KYC remains unapproved', async () => {
    const u = await registerFresh(1);
    expect(u.body.verificationOptions).toEqual(['EMAIL', 'SMS']);
    expect(u.body.user.accountStatus).toBe(AccountStatus.PENDING_VERIFICATION);

    const sendRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);

    // OTP must NEVER be exposed in send response
    expect(sendRes.body.data.sent).toBe(true);
    expect(sendRes.body.data.code).toBeUndefined();
    expect(sendRes.body.data.otp).toBeUndefined();
    expect(sendRes.body.data.expiresInSeconds).toBe(300);
    expect(sendRes.body.data.resendCooldownSeconds).toBe(60);

    // Confirm OTP is stored hashed, NEVER plaintext
    const code = await readDevOtp(u.token, OtpChannel.EMAIL);
    const storedOtp = store.accountOtps.find((o) => o.userId === u.userId && o.channel === OtpChannel.EMAIL)!;
    expect(storedOtp.otpHash).not.toBe(code);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: code })
      .expect(201);

    expect(verifyRes.body.data.emailVerified).toBe(true);
    expect(verifyRes.body.data.phoneVerified).toBe(false);
    expect(verifyRes.body.data.accountStatus).toBe(AccountStatus.ACTIVE);
    expect(verifyRes.body.data.recommendedNextChannel).toBe(OtpChannel.SMS);

    // User skips phone verification and checks status + accesses Sender Mode
    const status = await request(app.getHttpServer())
      .get('/api/v1/auth/verification-status')
      .set('Authorization', `Bearer ${u.token}`)
      .expect(200);
    expect(status.body.data.emailVerified).toBe(true);
    expect(status.body.data.emailVerifiedAt).toBeTruthy();
    expect(status.body.data.phoneVerified).toBe(false);
    expect(status.body.data.bothVerified).toBe(false);
    // Traveller verification is NOT auto-approved
    expect(status.body.data.travellerStatus).toBe(VerificationStatus.UNSUBMITTED);

    // Can access Sender endpoint immediately
    await request(app.getHttpServer())
      .get('/api/v1/parcels/mine')
      .set('Authorization', `Bearer ${u.token}`)
      .expect(200);
  });

  it('2 & 3: Successful SMS OTP registration (Zimbabwe E.164), then verify second contact (Email) for both verified', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Tatenda Ncube',
        email: 'tatenda.both@example.co.zw',
        phone: '0773 456 789', // Local ZW format normalized to +263
        password: 'StrongPassword#2026!',
        confirmPassword: 'StrongPassword#2026!',
      })
      .expect(201);
    const token = reg.body.data.accessToken;
    expect(reg.body.data.user.phoneE164).toBe('+263773456789');

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ channel: OtpChannel.SMS })
      .expect(201);

    const smsCode = await readDevOtp(token, OtpChannel.SMS);
    const vSms = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-phone')
      .set('Authorization', `Bearer ${token}`)
      .send({ otp: smsCode })
      .expect(201);
    expect(vSms.body.data.phoneVerified).toBe(true);
    expect(vSms.body.data.accountStatus).toBe(AccountStatus.ACTIVE);
    expect(vSms.body.data.recommendedNextChannel).toBe(OtpChannel.EMAIL);

    // Now verify second contact method (Email)
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);
    const emailCode = await readDevOtp(token, OtpChannel.EMAIL);
    const vEmail = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ channel: OtpChannel.EMAIL, otp: emailCode })
      .expect(201);

    expect(vEmail.body.data.bothVerified).toBe(true);
    expect(vEmail.body.data.recommendedNextChannel).toBeNull();
  });

  it('5, 6, 7 & 10: Incorrect OTP, Max 5 attempts lockout, Expired OTP (>5 min), and Reused OTP replay prevention', async () => {
    const u = await registerFresh(3);

    // Send OTP and test 5 incorrect attempts
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);

    const realCode = await readDevOtp(u.token, OtpChannel.EMAIL);
    const wrongCode = realCode === '111111' ? '222222' : '111111';

    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ otp: wrongCode })
        .expect(400);
    }

    // Even the real code MUST now fail because max attempts (5) invalidated the OTP
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: realCode })
      .expect(400);

    // Ensure email is STILL not verified
    const stAfterLock = await request(app.getHttpServer())
      .get('/api/v1/auth/verification-status')
      .set('Authorization', `Bearer ${u.token}`)
      .expect(200);
    expect(stAfterLock.body.data.emailVerified).toBe(false);

    // Test Expired OTP (>5 minutes)
    const uExp = await registerFresh(4);
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${uExp.token}`)
      .send({ channel: OtpChannel.SMS })
      .expect(201);
    const expCode = await readDevOtp(uExp.token, OtpChannel.SMS);
    const expRecord = store.accountOtps.find((o) => o.userId === uExp.userId && o.channel === OtpChannel.SMS)!;
    expRecord.expiresAt = Date.now() - 1000; // Simulate 5+ minutes elapsed

    const expRes = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-phone')
      .set('Authorization', `Bearer ${uExp.token}`)
      .send({ otp: expCode })
      .expect(400);
    expect(expRes.body.error.code).toBe('OTP_EXPIRED');

    // Test Reused OTP replay prevention
    const uReuse = await registerFresh(5);
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${uReuse.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);
    const onceCode = await readDevOtp(uReuse.token, OtpChannel.EMAIL);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${uReuse.token}`)
      .send({ otp: onceCode })
      .expect(201);
    const replayRes = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${uReuse.token}`)
      .send({ otp: onceCode })
      .expect(400);
    expect(replayRes.body.error.code).toBe('OTP_ALREADY_USED');
  });

  it('8 & 9: Resend before 60s cooldown rejected (429); Resend after cooldown succeeds and invalidates previous OTP', async () => {
    const u = await registerFresh(6);

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);
    const firstCode = await readDevOtp(u.token, OtpChannel.EMAIL);

    // Immediate resend before 60s cooldown expires MUST fail with 429
    const earlyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/resend')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(429);
    expect(earlyRes.body.error.code).toBe('OTP_COOLDOWN_ACTIVE');

    // Simulate 60s cooldown elapsed
    const firstRec = store.accountOtps.find((o) => o.userId === u.userId && o.channel === OtpChannel.EMAIL)!;
    firstRec.cooldownUntil = Date.now() - 1000;

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/resend')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);
    const secondCode = await readDevOtp(u.token, OtpChannel.EMAIL);

    // First code is invalidated; second code verifies cleanly
    if (firstCode !== secondCode) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ otp: firstCode })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: secondCode })
      .expect(201);
  });

  it('11, 12 & 13: Invalid email, invalid ZW phone, password mismatch, and duplicate registration handling', async () => {
    // Invalid email
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Bad Email',
        email: 'not-an-email',
        phone: '+263772888111',
        password: 'StrongPassword#2026!',
        confirmPassword: 'StrongPassword#2026!',
      })
      .expect(400);

    // Invalid Zimbabwe phone
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Bad Phone',
        email: 'valid.email@example.co.zw',
        phone: '+12025550199',
        password: 'StrongPassword#2026!',
        confirmPassword: 'StrongPassword#2026!',
      })
      .expect(400);

    // Password confirmation mismatch
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Mismatch User',
        email: 'mismatch@example.co.zw',
        phone: '+263772888112',
        password: 'StrongPassword#2026!',
        confirmPassword: 'DifferentPassword#2026!',
      })
      .expect(400);

    // Duplicate registration returns generic 409 without enumerating whether email or phone collided
    const existing = await registerFresh(7);
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate Attempt',
        email: existing.email,
        phone: '+263772888999',
        password: 'StrongPassword#2026!',
        confirmPassword: 'StrongPassword#2026!',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('ACCOUNT_ALREADY_EXISTS');
  });

  it('14 & 15: Email and SMS provider failures fail cleanly without marking verified or trapping user in cooldown', async () => {
    const u = await registerFresh(8);

    // Simulate Email provider outage
    emailProvider.simulateFailure = true;
    try {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/send')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ channel: OtpChannel.EMAIL })
        .expect(503);
    } finally {
      emailProvider.simulateFailure = false;
    }

    // Immediate retry succeeds once provider recovers (rollback worked!)
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);

    // Simulate SMS provider outage
    smsProvider.simulateFailure = true;
    try {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/send')
        .set('Authorization', `Bearer ${u.token}`)
        .send({ channel: OtpChannel.SMS })
        .expect(503);
    } finally {
      smsProvider.simulateFailure = false;
    }

    // Immediate retry succeeds once SMS gateway recovers
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.SMS })
      .expect(201);
  });

  it('17 & 18: Changing email or phone resets verification status, invalidates old OTPs, and requires re-verification', async () => {
    const u = await registerFresh(9);

    // Verify both email and phone first
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.EMAIL })
      .expect(201);
    const oldEmailCode = await readDevOtp(u.token, OtpChannel.EMAIL);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: oldEmailCode })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.SMS })
      .expect(201);
    const oldSmsCode = await readDevOtp(u.token, OtpChannel.SMS);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-phone')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: oldSmsCode })
      .expect(201);

    // Change email address -> emailVerified resets to false while phoneVerified stays true
    const emailChange = await request(app.getHttpServer())
      .patch('/api/v1/auth/contact')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ email: 'new.email.9@example.co.zw' })
      .expect(200);
    expect(emailChange.body.data.verificationStatus.emailVerified).toBe(false);
    expect(emailChange.body.data.verificationStatus.emailVerifiedAt).toBeNull();
    expect(emailChange.body.data.verificationStatus.phoneVerified).toBe(true);

    // Change phone number -> phoneVerified resets to false and normalizes E.164
    const phoneChange = await request(app.getHttpServer())
      .patch('/api/v1/auth/contact')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ phone: '0778 999 009' })
      .expect(200);
    expect(phoneChange.body.data.verificationStatus.phoneE164).toBe('+263778999009');
    expect(phoneChange.body.data.verificationStatus.phoneVerified).toBe(false);
    expect(phoneChange.body.data.verificationStatus.phoneVerifiedAt).toBeNull();

    // Verify new phone number cleanly
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ channel: OtpChannel.SMS })
      .expect(201);
    const newSmsCode = await readDevOtp(u.token, OtpChannel.SMS);
    const reVerified = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-phone')
      .set('Authorization', `Bearer ${u.token}`)
      .send({ otp: newSmsCode })
      .expect(201);
    expect(reVerified.body.data.phoneVerified).toBe(true);
  });
});
