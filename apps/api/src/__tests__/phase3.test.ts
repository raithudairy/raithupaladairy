import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OTP_EXPIRY_MINUTES,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  getIstDate,
  getIstMonth,
  type UserRole,
} from '@raithupaladairy/shared';
import { createApp } from '../app.js';
import { BillModel } from '../models/Bill.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { EmailQueueModel } from '../models/EmailQueue.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { NotificationModel } from '../models/Notification.js';
import { OtpCodeModel } from '../models/OtpCode.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { generateBulkBills } from '../services/billingService.js';
import {
  sendTransactionalEmail,
  setEmailSenderForTests,
  type OutgoingEmail,
} from '../services/emailClient.js';
import {
  getNextIstMidnightUtc,
  processEmailQueueBatch,
} from '../services/emailQueueService.js';
import { issueOtpForUser, verifyOtpForUser } from '../services/otpService.js';
import { hashPassword } from '../utils/auth.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertSafeTestMongoUri(uri: string): string {
  if (!uri || typeof uri !== 'string') {
    throw new Error('TEST_MONGODB_URI is empty. Refusing to run tests.');
  }
  const parsed = new URL(uri);
  if (parsed.protocol !== 'mongodb:') {
    throw new Error(
      `Refusing to run tests against protocol "${parsed.protocol}" (Atlas forbidden). Use local mongodb://.`,
    );
  }
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Refusing to run tests against non-local host "${parsed.hostname}".`);
  }
  const dbName = parsed.pathname.replace(/^\//, '').split('/')[0] ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Test database name "${dbName}" must end with "_test".`);
  }
  return uri;
}

const TEST_MONGO_URI = assertSafeTestMongoUri(
  process.env.TEST_MONGODB_URI ||
    'mongodb://127.0.0.1:27017/raithupaladairy_test?replicaSet=rs0',
);

const DEFAULT_PW = 'DairyPass#2026';

async function clearDb() {
  await Promise.all([
    UserModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
    LoginLockoutModel.deleteMany({}),
    MilkPriceModel.deleteMany({}),
    CustomerMilkEntryModel.deleteMany({}),
    BillModel.deleteMany({}),
    CustomerPaymentModel.deleteMany({}),
    CustomerLedgerModel.deleteMany({}),
    FinancialAuditLogModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    EmailQueueModel.deleteMany({}),
    OtpCodeModel.deleteMany({}),
  ]);
}

async function createAccount(params: {
  name: string;
  phone: string;
  role: UserRole;
  email?: string | null;
  emailVerified?: boolean;
  isActive?: boolean;
  password?: string;
}) {
  const passwordHash = await hashPassword(params.password ?? DEFAULT_PW);
  const doc = await UserModel.create({
    name: params.name,
    phone: params.phone,
    role: params.role,
    email: params.email ?? null,
    emailVerified: params.emailVerified ?? false,
    isActive: params.isActive ?? true,
    passwordHash,
    mustChangePassword: false,
    preferredLanguage: 'en',
    tokenVersion: 0,
  });
  return doc;
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  phone: string,
  password = DEFAULT_PW,
): Promise<string> {
  const res = await request(app).post('/auth/login').send({ phone, password });
  expect(res.status).toBe(200);
  return res.body.accessToken as string;
}

const TEST_APP = createApp({
  disableRequestLogging: true,
  rateLimit: {
    windowMs: 60_000,
    loginMax: 100,
    registerMax: 100,
    refreshMax: 100,
    overallMax: 500,
    otpMax: 100,
    forgotMax: 100,
  },
});

describe('Phase 3 — Notifications, Email Queue, OTP & Forgot Password', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([
      UserModel.syncIndexes(),
      NotificationModel.syncIndexes(),
      EmailQueueModel.syncIndexes(),
      OtpCodeModel.syncIndexes(),
      CustomerMilkEntryModel.syncIndexes(),
      BillModel.syncIndexes(),
      CustomerPaymentModel.syncIndexes(),
    ]);
  });

  afterAll(async () => {
    setEmailSenderForTests(null);
    await clearDb();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    setEmailSenderForTests(null);
    await clearDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setEmailSenderForTests(null);
  });

  // ---------------------------------------------------------------------------
  // 1. Email OTP Service: hashing, expiry, attempts, resend limits
  // ---------------------------------------------------------------------------
  describe('OTP service rules', () => {
    function captureOtpCodes() {
      const codesByEmail = new Map<string, string>();
      setEmailSenderForTests(async (mail) => {
        const match = mail.textContent.match(/OTP Code:\s*(\d{6})/);
        if (match?.[1]) {
          codesByEmail.set(mail.to.toLowerCase(), match[1]);
        }
        return { provider: 'console', messageId: `cap-${Date.now()}` };
      });
      return codesByEmail;
    }

    it('sends OTP immediately, stores hashed OTP (never plaintext), scrubs queue payload, and enforces 10-min expiry', async () => {
      const captured = captureOtpCodes();
      const user = await createAccount({
        name: 'OTP Customer',
        phone: '+919800000001',
        role: 'customer',
      });
      const baseNow = new Date('2026-12-19T06:00:00.000Z');

      const issued = await issueOtpForUser({
        userId: user._id,
        recipientName: user.name,
        email: 'otp1@example.com',
        purpose: 'verify_email',
        now: baseNow,
        throwOnRateLimit: true,
      });
      expect(issued.sent).toBe(true);

      // Sent immediately without waiting for any background worker tick
      const plainCode = captured.get('otp1@example.com') ?? '';
      expect(plainCode).toMatch(/^\d{6}$/);

      const queueDoc = await EmailQueueModel.findOne({ template: 'email_otp' }).lean().exec();
      expect(queueDoc!.status).toBe('sent');
      expect(queueDoc!.payload.code).toBeUndefined();

      const otpDoc = await OtpCodeModel.findOne({ userId: user._id }).lean().exec();
      expect(otpDoc!.codeHash).not.toBe(plainCode);
      expect(otpDoc!.codeHash.length).toBe(64);
      expect(otpDoc!.sentAt).not.toBeNull();

      // Expired after 10 min + 1s
      const afterExpiry = new Date(baseNow.getTime() + OTP_EXPIRY_MINUTES * 60_000 + 1000);
      const expiredCheck = await verifyOtpForUser({
        userId: user._id,
        purpose: 'verify_email',
        code: plainCode,
        consume: true,
        now: afterExpiry,
      });
      expect(expiredCheck.ok).toBe(false);
      if (!expiredCheck.ok) {
        expect(expiredCheck.code).toBe('OTP_EXPIRED');
      }
    });

    it('locks out OTP after max invalid attempts', async () => {
      const captured = captureOtpCodes();
      const user = await createAccount({
        name: 'Attempt Customer',
        phone: '+919800000002',
        role: 'customer',
      });
      const now = new Date('2026-12-19T06:00:00.000Z');
      await issueOtpForUser({
        userId: user._id,
        recipientName: user.name,
        email: 'attempts@example.com',
        purpose: 'verify_email',
        now,
      });

      const realCode = captured.get('attempts@example.com')!;
      const wrongCode = realCode === '000000' ? '111111' : '000000';

      for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
        const res = await verifyOtpForUser({
          userId: user._id,
          purpose: 'verify_email',
          code: wrongCode,
          consume: true,
          now,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.code).toBe('OTP_INVALID');
      }

      // Final allowed attempt fails and consumes the OTP
      const lastTry = await verifyOtpForUser({
        userId: user._id,
        purpose: 'verify_email',
        code: wrongCode,
        consume: true,
        now,
      });
      expect(lastTry.ok).toBe(false);
      if (!lastTry.ok) expect(lastTry.code).toBe('OTP_MAX_ATTEMPTS');

      // Even the correct code is rejected now
      const afterLock = await verifyOtpForUser({
        userId: user._id,
        purpose: 'verify_email',
        code: realCode,
        consume: true,
        now,
      });
      expect(afterLock.ok).toBe(false);
      if (!afterLock.ok) expect(afterLock.code).toBe('OTP_MISSING');
    });

    it('enforces resend cooldown (60s) and max 3 sent OTPs per rolling 15-min window with minutes remaining', async () => {
      captureOtpCodes();
      const user = await createAccount({
        name: 'Resend Customer',
        phone: '+919800000003',
        role: 'customer',
      });
      const t0 = new Date('2026-12-19T06:00:00.000Z');

      const first = await issueOtpForUser({
        userId: user._id,
        recipientName: user.name,
        email: 'resend@example.com',
        purpose: 'verify_email',
        now: t0,
        throwOnRateLimit: true,
      });
      expect(first.sent).toBe(true);

      // Within 60s cooldown -> blocked
      await expect(
        issueOtpForUser({
          userId: user._id,
          recipientName: user.name,
          email: 'resend@example.com',
          purpose: 'verify_email',
          now: new Date(t0.getTime() + (OTP_RESEND_COOLDOWN_SECONDS - 10) * 1000),
          throwOnRateLimit: true,
        }),
      ).rejects.toThrow(/wait 10 seconds/i);

      // 2nd send after 65s -> ok
      const t1 = new Date(t0.getTime() + 65_000);
      const second = await issueOtpForUser({
        userId: user._id,
        recipientName: user.name,
        email: 'resend@example.com',
        purpose: 'verify_email',
        now: t1,
        throwOnRateLimit: true,
      });
      expect(second.sent).toBe(true);

      // 3rd send after 130s -> ok
      const t2 = new Date(t0.getTime() + 130_000);
      const third = await issueOtpForUser({
        userId: user._id,
        recipientName: user.name,
        email: 'resend@example.com',
        purpose: 'verify_email',
        now: t2,
        throwOnRateLimit: true,
      });
      expect(third.sent).toBe(true);

      // 4th send at 200s (11 min 40 sec remaining -> rounds up to 12 minutes) -> rejected with minutes remaining
      const t3 = new Date(t0.getTime() + 200_000);
      await expect(
        issueOtpForUser({
          userId: user._id,
          recipientName: user.name,
          email: 'resend@example.com',
          purpose: 'verify_email',
          now: t3,
          throwOnRateLimit: true,
        }),
      ).rejects.toThrow(/try again in 12 minutes\./i);
    });

    it('does NOT count failed OTP sends toward cooldown or 3-per-15-min limit and surfaces clear error', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const user = await createAccount({
        name: 'Retry Customer',
        phone: '+919800000004',
        role: 'customer',
      });
      const token = await loginAs(TEST_APP, user.phone);

      // Simulate Brevo failure on first 4 attempts
      setEmailSenderForTests(async () => {
        throw new Error('Brevo API error (401): Unauthorized sender');
      });

      for (let i = 0; i < 4; i++) {
        const res = await request(TEST_APP)
          .post('/me/email/request-otp')
          .set('Authorization', `Bearer ${token}`)
          .send({ email: 'retry@example.com' });
        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe('OTP_SEND_FAILED');
        expect(res.body.error.message).toBe(
          'We could not send the code. Please try again in a few minutes or contact the admin.',
        );
      }

      // Failed sends were logged to terminal and recorded on email_queue
      expect(errorSpy).toHaveBeenCalled();
      const failedJobs = await EmailQueueModel.find({
        to: 'retry@example.com',
        status: 'failed',
      })
        .lean()
        .exec();
      expect(failedJobs).toHaveLength(4);
      expect(failedJobs[0]!.attempts).toBe(1);
      expect(failedJobs[0]!.lastError).toContain('Brevo API error (401)');
      expect(failedJobs[0]!.payload.code).toBeUndefined();

      // NONE of those failed sends got sentAt or remain verifiable
      const sentOtps = await OtpCodeModel.countDocuments({
        userId: user._id,
        sentAt: { $ne: null },
      });
      expect(sentOtps).toBe(0);

      // Immediately after 4 failures, when Brevo recovers, user can send & verify without lockout!
      const captured = captureOtpCodes();
      const okRes = await request(TEST_APP)
        .post('/me/email/request-otp')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'retry@example.com' });
      expect(okRes.status).toBe(200);

      const verifyRes = await request(TEST_APP)
        .post('/me/email/verify-otp')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: captured.get('retry@example.com') });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.user.emailVerified).toBe(true);
    });

    it('treats daily limit reached during immediate OTP send as failed without locking out user', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      setEmailSenderForTests(async () => ({ provider: 'console', messageId: 'should-not-run' }));
      const user = await createAccount({
        name: 'Daily Limit OTP',
        phone: '+919800000005',
        role: 'customer',
      });
      const now = new Date('2026-12-19T06:00:00.000Z');
      // Exhaust daily limit with 1 sent email when dailyLimit=1
      await EmailQueueModel.create({
        to: 'other@example.com',
        template: 'new_registration',
        subject: 'Used quota',
        payload: {},
        status: 'sent',
        priority: 2,
        attempts: 1,
        maxAttempts: 5,
        nextAttemptAt: now,
        sentAt: now,
        sentDateIst: getIstDate(now),
      });

      await expect(
        issueOtpForUser({
          userId: user._id,
          recipientName: user.name,
          email: 'blocked-otp@example.com',
          purpose: 'verify_email',
          now,
          dailyLimit: 1,
          throwOnSendFailure: true,
        }),
      ).rejects.toThrow(
        'We could not send the code. Please try again in a few minutes or contact the admin.',
      );

      expect(
        await OtpCodeModel.countDocuments({ userId: user._id, sentAt: { $ne: null } }),
      ).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Email uniqueness, customer & admin verification, password change unlock
  // ---------------------------------------------------------------------------
  describe('Email OTP verification & uniqueness', () => {
    it('blocks duplicate emails, unlocks customer password change only after OTP verify, and verifies admin email', async () => {
      await createAccount({
        name: 'Existing Owner',
        phone: '+919800000010',
        role: 'customer',
        email: 'taken@example.com',
        emailVerified: true,
      });
      const customer = await createAccount({
        name: 'New Customer',
        phone: '+919800000011',
        role: 'customer',
      });
      const admin = await createAccount({
        name: 'Admin User',
        phone: '+919800000012',
        role: 'admin',
      });

      const custToken = await loginAs(TEST_APP, customer.phone);
      const adminToken = await loginAs(TEST_APP, admin.phone);

      // Customer CANNOT change password before verifying email
      const blockedPw = await request(TEST_APP)
        .post('/me/password')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ currentPassword: DEFAULT_PW, newPassword: 'NewPassword#99' });
      expect(blockedPw.status).toBe(403);
      expect(blockedPw.body.error.code).toBe('EMAIL_VERIFICATION_REQUIRED');

      // Duplicate email rejected on request-otp
      const dupReq = await request(TEST_APP)
        .post('/me/email/request-otp')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ email: 'taken@example.com' });
      expect(dupReq.status).toBe(409);
      expect(dupReq.body.error.code).toBe('EMAIL_EXISTS');

      const capturedCodes = new Map<string, string>();
      setEmailSenderForTests(async (mail) => {
        const match = mail.textContent.match(/OTP Code:\s*(\d{6})/);
        if (match?.[1]) capturedCodes.set(mail.to.toLowerCase(), match[1]);
        return { provider: 'console', messageId: 'ok-1' };
      });

      // Customer requests OTP for fresh email -> sent immediately
      const okReq = await request(TEST_APP)
        .post('/me/email/request-otp')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ email: 'fresh@example.com' });
      expect(okReq.status).toBe(200);

      // Email is NOT saved on User until verified (prevents squatting)
      const beforeVerify = await UserModel.findById(customer._id).lean().exec();
      expect(beforeVerify!.email).toBeNull();
      expect(beforeVerify!.emailVerified).toBe(false);

      const otpJob = await EmailQueueModel.findOne({ to: 'fresh@example.com' }).lean().exec();
      expect(otpJob!.status).toBe('sent');
      expect(otpJob!.payload.code).toBeUndefined();
      const otpCode = capturedCodes.get('fresh@example.com')!;

      // Verify OTP
      const verifyRes = await request(TEST_APP)
        .post('/me/email/verify-otp')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ code: otpCode });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.user.email).toBe('fresh@example.com');
      expect(verifyRes.body.user.emailVerified).toBe(true);

      // Now password change IS unlocked
      const pwRes = await request(TEST_APP)
        .post('/me/password')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ currentPassword: DEFAULT_PW, newPassword: 'ChangedPass#2027' });
      expect(pwRes.status).toBe(200);
      expect(pwRes.body.accessToken).toBeTruthy();

      // Admin adds and verifies email with the same OTP flow
      const adminOtpReq = await request(TEST_APP)
        .post('/me/email/request-otp')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'admin@example.com' });
      expect(adminOtpReq.status).toBe(200);
      const adminVerify = await request(TEST_APP)
        .post('/me/email/verify-otp')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ code: capturedCodes.get('admin@example.com')! });
      expect(adminVerify.status).toBe(200);
      expect(adminVerify.body.user.emailVerified).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Forgot password: anti-enumeration, OTP flow, rate limits
  // ---------------------------------------------------------------------------
  describe('Forgot password & rate limiting', () => {
    it('returns identical responses for unknown, unverified, worker, deactivated, and eligible phones', async () => {
      const eligible = await createAccount({
        name: 'Verified Customer',
        phone: '+919800000021',
        role: 'customer',
        email: 'recover@example.com',
        emailVerified: true,
      });
      await createAccount({
        name: 'Unverified Customer',
        phone: '+919800000022',
        role: 'customer',
      });
      await createAccount({
        name: 'Delivery Worker',
        phone: '+919800000023',
        role: 'delivery',
        email: 'worker@example.com',
        emailVerified: true,
      });
      await createAccount({
        name: 'Deactivated Customer',
        phone: '+919800000024',
        role: 'customer',
        email: 'dead@example.com',
        emailVerified: true,
        isActive: false,
      });

      const phones = [
        '+919899999999', // unknown
        '+919800000022', // unverified customer
        '+919800000023', // worker (cannot use OTP reset)
        '+919800000024', // deactivated
        eligible.phone, // eligible
      ];

      const capturedCodes = new Map<string, string>();
      setEmailSenderForTests(async (mail) => {
        const match = mail.textContent.match(/OTP Code:\s*(\d{6})/);
        if (match?.[1]) capturedCodes.set(mail.to.toLowerCase(), match[1]);
        return { provider: 'console', messageId: 'reset-ok' };
      });

      const bodies = [];
      for (const phone of phones) {
        const res = await request(TEST_APP)
          .post('/auth/forgot-password/request')
          .send({ phone });
        expect(res.status).toBe(200);
        bodies.push(res.body);
      }

      // Every single response body MUST be byte-for-byte identical
      for (const body of bodies) {
        expect(body).toEqual(bodies[0]);
      }

      // ONLY the eligible customer should have received a sent reset OTP
      const queued = await EmailQueueModel.find({ template: 'email_otp' }).lean().exec();
      expect(queued).toHaveLength(1);
      expect(queued[0]!.to).toBe('recover@example.com');
      expect(queued[0]!.status).toBe('sent');

      const resetCode = capturedCodes.get('recover@example.com')!;
      const oldToken = await loginAs(TEST_APP, eligible.phone);

      // Step 2: verify endpoint succeeds without consuming the OTP
      const verifyStep = await request(TEST_APP)
        .post('/auth/forgot-password/verify')
        .send({ phone: eligible.phone, code: resetCode });
      expect(verifyStep.status).toBe(200);

      // Step 3: confirm sets new password & revokes old sessions
      const confirmStep = await request(TEST_APP)
        .post('/auth/forgot-password/confirm')
        .send({
          phone: eligible.phone,
          code: resetCode,
          newPassword: 'ResetSuccess#2026',
        });
      expect(confirmStep.status, JSON.stringify(confirmStep.body)).toBe(200);

      // Old access token is immediately revoked
      const meOld = await request(TEST_APP)
        .get('/me')
        .set('Authorization', `Bearer ${oldToken}`);
      expect(meOld.status).toBe(401);

      // Same OTP cannot be reused
      const reuse = await request(TEST_APP)
        .post('/auth/forgot-password/confirm')
        .send({
          phone: eligible.phone,
          code: resetCode,
          newPassword: 'AnotherPassword#1',
        });
      expect(reuse.status).toBe(400);

      // New password logs in cleanly
      const newToken = await loginAs(TEST_APP, eligible.phone, 'ResetSuccess#2026');
      expect(newToken).toBeTruthy();
    });

    it('supports forgot-password OTP reset for an admin with a verified email (spec §6.5)', async () => {
      const admin = await createAccount({
        name: 'Recoverable Admin',
        phone: '+919800000029',
        role: 'admin',
        email: 'admin-recover@example.com',
        emailVerified: true,
      });
      const oldToken = await loginAs(TEST_APP, admin.phone);

      const capturedCodes = new Map<string, string>();
      setEmailSenderForTests(async (mail) => {
        const match = mail.textContent.match(/OTP Code:\s*(\d{6})/);
        if (match?.[1]) capturedCodes.set(mail.to.toLowerCase(), match[1]);
        return { provider: 'console', messageId: 'admin-reset-ok' };
      });

      const reqRes = await request(TEST_APP)
        .post('/auth/forgot-password/request')
        .send({ phone: admin.phone });
      expect(reqRes.status).toBe(200);

      const otpJob = await EmailQueueModel.findOne({
        to: 'admin-recover@example.com',
        template: 'email_otp',
      })
        .lean()
        .exec();
      expect(otpJob).not.toBeNull();
      expect(otpJob!.status).toBe('sent');
      const resetCode = capturedCodes.get('admin-recover@example.com')!;

      const verifyRes = await request(TEST_APP)
        .post('/auth/forgot-password/verify')
        .send({ phone: admin.phone, code: resetCode });
      expect(verifyRes.status).toBe(200);

      const confirmRes = await request(TEST_APP)
        .post('/auth/forgot-password/confirm')
        .send({
          phone: admin.phone,
          code: resetCode,
          newPassword: 'AdminNewPass#2026',
        });
      expect(confirmRes.status).toBe(200);

      // Old admin token is revoked
      const oldMe = await request(TEST_APP).get('/me').set('Authorization', `Bearer ${oldToken}`);
      expect(oldMe.status).toBe(401);

      // Login with new password succeeds
      const freshToken = await loginAs(TEST_APP, admin.phone, 'AdminNewPass#2026');
      expect(freshToken).toBeTruthy();
    });

    it('rate-limits forgot-password and OTP endpoints', async () => {
      const strictApp = createApp({
        disableRequestLogging: true,
        rateLimit: {
          windowMs: 60_000,
          loginMax: 50,
          registerMax: 50,
          refreshMax: 50,
          overallMax: 100,
          otpMax: 2,
          forgotMax: 2,
        },
      });

      await request(strictApp).post('/auth/forgot-password/request').send({ phone: '+919876543210' });
      await request(strictApp).post('/auth/forgot-password/request').send({ phone: '+919876543210' });
      const blocked = await request(strictApp)
        .post('/auth/forgot-password/request')
        .send({ phone: '+919876543210' });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Email queue: retries, backoff, failed count, admin retry, daily limit, console fallback
  // ---------------------------------------------------------------------------
  describe('Email queue retry, daily limit & dev console fallback', () => {
    it('retries with backoff, marks failed after maxAttempts, shows failed count, and allows admin retry', async () => {
      const admin = await createAccount({
        name: 'Queue Admin',
        phone: '+919800000031',
        role: 'admin',
      });
      const adminToken = await loginAs(TEST_APP, admin.phone);

      const job = await EmailQueueModel.create({
        to: 'fail@example.com',
        template: 'new_registration',
        subject: 'Retry test',
        payload: { customerName: 'Test', customerPhone: '+919800000099' },
        status: 'pending',
        priority: 2,
        attempts: 0,
        maxAttempts: 3,
        nextAttemptAt: new Date('2026-12-19T06:00:00.000Z'),
      });

      setEmailSenderForTests(async () => {
        throw new Error('Simulated Brevo outage');
      });

      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Attempt 1 -> requeued with 30s backoff
      const t0 = new Date('2026-12-19T06:00:00.000Z');
      const r1 = await processEmailQueueBatch({ now: t0 });
      expect(r1.requeued).toBe(1);
      expect(errSpy).toHaveBeenCalled();
      let doc = await EmailQueueModel.findById(job._id).lean().exec();
      expect(doc!.status).toBe('pending');
      expect(doc!.attempts).toBe(1);
      expect(doc!.nextAttemptAt.getTime()).toBe(t0.getTime() + 30_000);

      // Admin sees retrying item with lastError, attempts & nextAttemptAt immediately
      const midSummary = await request(TEST_APP)
        .get('/admin/email-queue/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(midSummary.status).toBe(200);
      expect(midSummary.body.retryingCount).toBe(1);
      expect(midSummary.body.failedCount).toBe(0);
      expect(midSummary.body.recentFailed[0].status).toBe('pending');
      expect(midSummary.body.recentFailed[0].attempts).toBe(1);
      expect(midSummary.body.recentFailed[0].maxAttempts).toBe(3);
      expect(midSummary.body.recentFailed[0].lastError).toContain('Simulated Brevo outage');
      expect(midSummary.body.recentFailed[0].nextAttemptAt).toBe(
        new Date(t0.getTime() + 30_000).toISOString(),
      );

      // Attempt 2 after 31s -> requeued with 2m backoff
      const t1 = new Date(t0.getTime() + 31_000);
      const r2 = await processEmailQueueBatch({ now: t1 });
      expect(r2.requeued).toBe(1);
      doc = await EmailQueueModel.findById(job._id).lean().exec();
      expect(doc!.attempts).toBe(2);
      expect(doc!.nextAttemptAt.getTime()).toBe(t1.getTime() + 120_000);

      // Attempt 3 after 2m1s -> permanently failed
      const t2 = new Date(t1.getTime() + 121_000);
      const r3 = await processEmailQueueBatch({ now: t2 });
      expect(r3.failed).toBe(1);
      doc = await EmailQueueModel.findById(job._id).lean().exec();
      expect(doc!.status).toBe('failed');
      expect(doc!.lastError).toContain('Simulated Brevo outage');

      // Admin sees failedCount = 1 in summary with status='failed', attempts=3, nextAttemptAt=null
      const summary = await request(TEST_APP)
        .get('/admin/email-queue/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(summary.status).toBe(200);
      expect(summary.body.failedCount).toBe(1);
      expect(summary.body.retryingCount).toBe(0);
      expect(summary.body.recentFailed[0].id).toBe(job._id.toString());
      expect(summary.body.recentFailed[0].status).toBe('failed');
      expect(summary.body.recentFailed[0].attempts).toBe(3);
      expect(summary.body.recentFailed[0].nextAttemptAt).toBeNull();

      // Admin clicks Retry -> resets to pending & succeeds
      const retryRes = await request(TEST_APP)
        .post(`/admin/email-queue/${job._id.toString()}/retry`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(retryRes.status).toBe(200);
      expect(retryRes.body.summary.failedCount).toBe(0);
      expect(retryRes.body.summary.pendingCount).toBe(1);

      setEmailSenderForTests(async () => ({ provider: 'console', messageId: 'recovered' }));
      const r4 = await processEmailQueueBatch({ now: new Date() });
      expect(r4.sent).toBe(1);
    });

    it('enforces daily limit across worker and bulk bill generation, prioritizing OTPs', async () => {
      const admin = await createAccount({
        name: 'Quota Admin',
        phone: '+919800000040',
        role: 'admin',
      });
      const month = getIstMonth();
      const today = getIstDate();
      await MilkPriceModel.create({
        month,
        pricePaisePerLitre: 7000,
        setBy: admin._id,
        setAt: new Date(),
      });

      // Create 3 customers with verified emails and milk entries
      for (let i = 1; i <= 3; i++) {
        const cust = await createAccount({
          name: `Cust ${i}`,
          phone: `+91980000004${i}`,
          role: 'customer',
          email: `cust${i}@example.com`,
          emailVerified: true,
        });
        await CustomerMilkEntryModel.create({
          customerId: cust._id,
          date: today,
          month,
          session: 'morning',
          quantityMl: 1000,
          createdBy: admin._id,
          updatedBy: null,
        });
      }

      const now = new Date('2026-12-19T06:00:00.000Z');
      // Bulk bill generation with dailyLimit=2 schedules 2 for today and defers 1 to next IST midnight
      const bulk = await generateBulkBills({
        month,
        actorId: admin._id,
        now,
        dailyLimit: 2,
      });
      expect(bulk.createdCount).toBe(3);

      const nextMidnight = getNextIstMidnightUtc(now);
      const dueNow = await EmailQueueModel.countDocuments({
        template: 'bill_pdf',
        nextAttemptAt: { $lte: now },
      }).exec();
      const deferred = await EmailQueueModel.countDocuments({
        template: 'bill_pdf',
        nextAttemptAt: nextMidnight,
      }).exec();
      expect(dueNow).toBe(2);
      expect(deferred).toBe(1);

      // Add a priority-1 OTP email — it should jump ahead of priority-3 bill_pdf emails
      await EmailQueueModel.create({
        to: 'urgent@example.com',
        template: 'email_otp',
        subject: 'OTP',
        payload: { recipientName: 'Urgent', code: '123456', purpose: 'verify_email', expiryMinutes: 10 },
        status: 'pending',
        priority: 1,
        nextAttemptAt: now,
      });

      const sentOrder: string[] = [];
      setEmailSenderForTests(async (mail: OutgoingEmail) => {
        sentOrder.push(mail.to);
        return { provider: 'console', messageId: 'ok' };
      });

      const batch = await processEmailQueueBatch({ now, dailyLimit: 2 });
      expect(batch.sent).toBe(2);
      expect(batch.deferredByLimit).toBe(1);
      expect(sentOrder[0]).toBe('urgent@example.com');
    });

    it('logs emails to console in dev/test when BREVO_API_KEY is unset and suppresses OTP codes outside development', async () => {
      const { env } = await import('../config/env.js');
      const prevKey = env.BREVO_API_KEY;
      (env as { BREVO_API_KEY?: string }).BREVO_API_KEY = undefined;
      const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
      try {
        const result = await sendTransactionalEmail({
          to: 'dev@example.com',
          subject: 'Console fallback test',
          htmlContent: '<p>Hello</p>',
          textContent: 'Hello from test',
        });
        expect(result.provider).toBe('console');
        expect(spy).toHaveBeenCalled();
        expect(spy.mock.calls[0]?.[0]).toContain('[email:console]');

        spy.mockClear();
        await sendTransactionalEmail({
          to: 'otp@example.com',
          subject: 'Verify your email',
          htmlContent: '<p>654321</p>',
          textContent: 'OTP Code: 654321',
          isOtp: true,
        });
        const logged = String(spy.mock.calls[0]?.[0] ?? '');
        expect(logged).toContain('[OTP body suppressed outside development]');
        expect(logged).not.toContain('654321');
      } finally {
        (env as { BREVO_API_KEY?: string }).BREVO_API_KEY = prevKey;
      }
    });

    it('logs Brevo HTTP status and error message while redacting API key secrets', async () => {
      const { env } = await import('../config/env.js');
      const prevKey = env.BREVO_API_KEY;
      (env as { BREVO_API_KEY?: string }).BREVO_API_KEY = 'fake-test-secret-key-999';
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('{"message":"Invalid sender fake-test-secret-key-999"}', {
          status: 400,
          statusText: 'Bad Request',
        }),
      );
      try {
        await expect(
          sendTransactionalEmail({
            to: 'bad@example.com',
            subject: 'Brevo fail test',
            htmlContent: '<p>Hi</p>',
            textContent: 'Hi',
          }),
        ).rejects.toThrow(/Brevo API error \(400\)/);

        const logged = String(errSpy.mock.calls[0]?.[0] ?? '');
        expect(logged).toContain('HTTP 400');
        expect(logged).toContain('Invalid sender');
        expect(logged).toContain('[REDACTED]');
        expect(logged).not.toContain('fake-test-secret-key-999');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        (env as { BREVO_API_KEY?: string }).BREVO_API_KEY = prevKey;
        fetchSpy.mockRestore();
      }
    });

    it('configures TTL indexes on notifications (90d read), email_queue (30d sent/failed), and otp_codes (1d)', async () => {
      const [notifIndexes, queueIndexes, otpIndexes] = await Promise.all([
        NotificationModel.collection.indexes(),
        EmailQueueModel.collection.indexes(),
        OtpCodeModel.collection.indexes(),
      ]);

      const notifTtl = notifIndexes.find((i) => i.expireAfterSeconds === 90 * 24 * 60 * 60);
      expect(notifTtl).toBeDefined();
      expect(notifTtl!.partialFilterExpression).toEqual({ isRead: true });

      const queueTtl = queueIndexes.find((i) => i.expireAfterSeconds === 30 * 24 * 60 * 60);
      expect(queueTtl).toBeDefined();
      expect(queueTtl!.partialFilterExpression).toEqual({ status: { $in: ['sent', 'failed'] } });

      const otpConsumedTtl = otpIndexes.find(
        (i) => i.expireAfterSeconds === 24 * 60 * 60 && i.key.consumedAt === 1,
      );
      const otpExpiresTtl = otpIndexes.find(
        (i) => i.expireAfterSeconds === 24 * 60 * 60 && i.key.expiresAt === 1,
      );
      expect(otpConsumedTtl).toBeDefined();
      expect(otpExpiresTtl).toBeDefined();
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Notification creation rules, email triggers, NO edit/delete alerts, ownership
  // ---------------------------------------------------------------------------
  describe('Notification creation, email triggers & ownership', () => {
    it('creates notifications & emails for registration, milk, bill, regenerate, payment — and NONE on edit/delete', async () => {
      const admin = await createAccount({
        name: 'Main Admin',
        phone: '+919800000050',
        role: 'admin',
        email: 'mainadmin@example.com',
        emailVerified: true,
      });
      const delivery = await createAccount({
        name: 'Ravi Delivery',
        phone: '+919800000051',
        role: 'delivery',
      });
      const otherCust = await createAccount({
        name: 'Other Customer',
        phone: '+919800000052',
        role: 'customer',
      });

      const adminToken = await loginAs(TEST_APP, admin.phone);
      const deliveryToken = await loginAs(TEST_APP, delivery.phone);
      const otherToken = await loginAs(TEST_APP, otherCust.phone);

      // 1) New customer self-registration -> admin notification + email
      const regRes = await request(TEST_APP).post('/auth/register').send({
        name: 'Lakshmi Devi',
        phone: '9800000053',
        password: DEFAULT_PW,
      });
      expect(regRes.status).toBe(201);
      const customerId = regRes.body.user.id as string;
      const custToken = regRes.body.accessToken as string;

      // Mark customer email verified so bill & receipt emails trigger
      await UserModel.updateOne(
        { _id: customerId },
        { $set: { email: 'lakshmi@example.com', emailVerified: true } },
      ).exec();

      const adminNotifsAfterReg = await request(TEST_APP)
        .get('/notifications')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminNotifsAfterReg.status).toBe(200);
      expect(adminNotifsAfterReg.body.unreadCount).toBe(1);
      expect(adminNotifsAfterReg.body.items[0].type).toBe('new_customer');

      const regEmail = await EmailQueueModel.findOne({
        template: 'new_registration',
        to: 'mainadmin@example.com',
      }).lean().exec();
      expect(regEmail).not.toBeNull();

      // 2) Delivery adds milk -> customer notification + grouped admin notification
      const addRes = await request(TEST_APP)
        .post('/delivery/milk-entries')
        .set('Authorization', `Bearer ${deliveryToken}`)
        .send({ customerId, session: 'morning', quantityMl: 1000 });
      expect(addRes.status).toBe(201);
      const entryId = addRes.body.entry.id as string;

      // Second delivery entry on same day for another customer -> separate detailed admin notification
      await request(TEST_APP)
        .post('/delivery/milk-entries')
        .set('Authorization', `Bearer ${deliveryToken}`)
        .send({ customerId: otherCust._id.toString(), session: 'morning', quantityMl: 500 });

      const adminMilkNotifs = await NotificationModel.find({
        userId: admin._id,
        type: 'milk_entry',
      })
        .sort({ createdAt: 1 })
        .lean()
        .exec();
      expect(adminMilkNotifs).toHaveLength(2);
      expect(adminMilkNotifs[0]!.message).toMatch(
        /^Milk entry added: 1 L for .+ by Ravi Delivery at .+ IST \(Morning, .+\)\.$/,
      );
      expect(adminMilkNotifs[0]!.link).toBe(`/admin/people/customers/${customerId}`);
      expect(adminMilkNotifs[1]!.message).toMatch(
        /^Milk entry added: ½ L for .+ by Ravi Delivery at .+ IST \(Morning, .+\)\.$/,
      );
      expect(adminMilkNotifs[1]!.link).toBe(`/admin/people/customers/${otherCust._id.toString()}`);

      const custNotifs = await request(TEST_APP)
        .get('/notifications')
        .set('Authorization', `Bearer ${custToken}`);
      expect(custNotifs.body.unreadCount).toBe(1);
      expect(custNotifs.body.items[0].type).toBe('milk_entry');
      const milkNotifId = custNotifs.body.items[0].id as string;

      // Ownership: other customer CANNOT mark Lakshmi's notification as read
      const stealRead = await request(TEST_APP)
        .patch(`/notifications/${milkNotifId}/read`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(stealRead.status).toBe(404);

      // Unread count reflects only own notifications
      const unreadRes = await request(TEST_APP)
        .get('/notifications/unread-count')
        .set('Authorization', `Bearer ${custToken}`);
      expect(unreadRes.status).toBe(200);
      expect(unreadRes.body.unreadCount).toBe(1);

      // 3) Admin edits milk entry -> NO new customer notification
      const editRes = await request(TEST_APP)
        .patch(`/milk-entries/${entryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ quantityMl: 1500 });
      expect(editRes.status).toBe(200);
      expect(await NotificationModel.countDocuments({ userId: customerId })).toBe(1);

      // 4) Set milk price & generate bill -> customer notification + bill_pdf email WITH PDF attached at send time
      const month = getIstMonth();
      await request(TEST_APP)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ month, pricePaisePerLitre: 7000 });

      const genBill = await request(TEST_APP)
        .post(`/customers/${customerId}/bills/generate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ month });
      expect(genBill.status).toBe(201);
      expect(await NotificationModel.countDocuments({ userId: customerId, type: 'bill_generated' })).toBe(1);
      expect(await EmailQueueModel.countDocuments({ to: 'lakshmi@example.com', template: 'bill_pdf' })).toBe(1);

      // 5) Regenerate bill -> queues updated bill_pdf email, NO extra dashboard notification
      const regenRes = await request(TEST_APP)
        .post(`/customers/${customerId}/bills/${month}/regenerate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(regenRes.status).toBe(200);
      expect(await NotificationModel.countDocuments({ userId: customerId, type: 'bill_generated' })).toBe(1);
      expect(await EmailQueueModel.countDocuments({ to: 'lakshmi@example.com', template: 'bill_pdf' })).toBe(2);

      // Capture outgoing bill email to confirm PDF attachment is rendered properly
      const captured: OutgoingEmail[] = [];
      setEmailSenderForTests(async (mail) => {
        captured.push(mail);
        return { provider: 'console', messageId: 'pdf-ok' };
      });
      await processEmailQueueBatch({ maxJobs: 10 });
      const billEmails = captured.filter((m) => m.to === 'lakshmi@example.com');
      expect(billEmails.length).toBe(2);
      expect(billEmails[0]!.attachments?.length).toBe(1);
      expect(billEmails[0]!.attachments![0]!.name).toMatch(/\.pdf$/);
      expect(billEmails[0]!.attachments![0]!.contentBase64.length).toBeGreaterThan(100);

      // 6) Record payment -> customer notification + payment_receipt email
      const payRes = await request(TEST_APP)
        .post(`/customers/${customerId}/payments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          billMonth: month,
          amountPaise: 5000,
          paidOn: getIstDate(),
          method: 'upi',
          reference: 'UTR12345',
        });
      expect(payRes.status).toBe(201);
      const paymentId = payRes.body.payment.id as string;
      expect(await NotificationModel.countDocuments({ userId: customerId, type: 'payment_recorded' })).toBe(1);
      expect(await EmailQueueModel.countDocuments({ to: 'lakshmi@example.com', template: 'payment_receipt' })).toBe(1);

      // 7) Edit & delete payment -> NO extra notification and NO extra email
      const payEdit = await request(TEST_APP)
        .patch(`/customer-payments/${paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amountPaise: 6000 });
      expect(payEdit.status).toBe(200);

      const payDel = await request(TEST_APP)
        .delete(`/customer-payments/${paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(payDel.status).toBe(200);

      expect(await NotificationModel.countDocuments({ userId: customerId, type: 'payment_recorded' })).toBe(1);
      expect(await EmailQueueModel.countDocuments({ to: 'lakshmi@example.com', template: 'payment_receipt' })).toBe(1);

      // 8) Delete milk entry -> NO extra notification
      const beforeDelCount = await NotificationModel.countDocuments({ userId: customerId });
      const delMilk = await request(TEST_APP)
        .delete(`/milk-entries/${entryId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delMilk.status).toBe(200);
      expect(await NotificationModel.countDocuments({ userId: customerId })).toBe(beforeDelCount);

      // 9) Mark all read
      const markAll = await request(TEST_APP)
        .post('/notifications/read-all')
        .set('Authorization', `Bearer ${custToken}`);
      expect(markAll.status).toBe(200);
      expect(markAll.body.unreadCount).toBe(0);
    });
  });
});
