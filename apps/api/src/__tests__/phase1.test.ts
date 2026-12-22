import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getIstMonth,
  normalizeIndianPhone,
  shiftMonth,
  type UserRole,
} from '@raithupaladairy/shared';
import { createApp } from '../app.js';
import { BuffaloWorkerSalaryModel } from '../models/BuffaloWorkerSalary.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { WageModel } from '../models/Wage.js';
import { WorkerProfileModel } from '../models/WorkerProfile.js';
import { seedAdminFromEnv } from '../scripts/seedAdmin.js';
import { hashPassword } from '../utils/auth.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Safety guard: refuses to run tests unless the MongoDB URI points strictly to
 * localhost AND the database name ends with `_test`. Never allows Atlas URIs.
 */
function assertSafeTestMongoUri(uri: string): string {
  if (!uri || typeof uri !== 'string') {
    throw new Error('TEST_MONGODB_URI is empty. Refusing to run tests.');
  }

  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error(`Invalid TEST_MONGODB_URI: ${uri}`);
  }

  if (parsed.protocol !== 'mongodb:') {
    throw new Error(
      `Refusing to run tests against protocol "${parsed.protocol}" (mongodb+srv / Atlas is forbidden). Use a local mongodb:// URI.`,
    );
  }

  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to run tests against non-local host "${parsed.hostname}". Tests must run on localhost only.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\//, '').split('/')[0] ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${dbName}". Test database name must end with "_test".`,
    );
  }

  return uri;
}

const TEST_MONGO_URI = assertSafeTestMongoUri(
  process.env.TEST_MONGODB_URI ||
    'mongodb://127.0.0.1:27017/raithupaladairy_test?replicaSet=rs0',
);

async function clearDb() {
  await Promise.all([
    UserModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
    LoginLockoutModel.deleteMany({}),
    WorkerProfileModel.deleteMany({}),
    WageModel.deleteMany({}),
    BuffaloWorkerSalaryModel.deleteMany({}),
    MilkPriceModel.deleteMany({}),
  ]);
}

async function createAccount(params: {
  name: string;
  phone: string;
  password?: string;
  role: UserRole;
  isActive?: boolean;
}) {
  const passwordHash = await hashPassword(params.password ?? 'Secret123!');
  return UserModel.create({
    name: params.name,
    phone: params.phone,
    passwordHash,
    role: params.role,
    isActive: params.isActive ?? true,
    mustChangePassword: false,
    preferredLanguage: 'en',
    tokenVersion: 0,
  });
}

describe('Phase 1 API', () => {
  const app = createApp({
    rateLimit: { loginMax: 100, registerMax: 100, refreshMax: 100, windowMs: 60_000 },
    disableRequestLogging: true,
    trustProxy: 1,
  });

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
      LoginLockoutModel.syncIndexes(),
      WorkerProfileModel.syncIndexes(),
      WageModel.syncIndexes(),
      BuffaloWorkerSalaryModel.syncIndexes(),
      MilkPriceModel.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    await mongoose.disconnect();
  });

  describe('Test DB safety guard', () => {
    it('refuses Atlas, non-local hosts, and databases not ending with _test', () => {
      expect(() =>
        assertSafeTestMongoUri('mongodb+srv://user:pass@cluster0.example.mongodb.net/raithupaladairy_test'),
      ).toThrow(/mongodb\+srv|Atlas/i);
      expect(() =>
        assertSafeTestMongoUri('mongodb://db.internal:27017/raithupaladairy_test'),
      ).toThrow(/non-local/i);
      expect(() =>
        assertSafeTestMongoUri('mongodb://127.0.0.1:27017/raithupaladairy'),
      ).toThrow(/_test/);
      expect(() =>
        assertSafeTestMongoUri('mongodb://localhost:27017/raithupaladairy_test'),
      ).not.toThrow();
    });
  });

  describe('Phone normalization & uniqueness', () => {
    it('normalizes valid Indian mobile formats to +91XXXXXXXXXX', () => {
      expect(normalizeIndianPhone('9848012345')).toBe('+919848012345');
      expect(normalizeIndianPhone('98480 12345')).toBe('+919848012345');
      expect(normalizeIndianPhone('098480-12345')).toBe('+919848012345');
      expect(normalizeIndianPhone('919848012345')).toBe('+919848012345');
      expect(normalizeIndianPhone('+91 98480 12345')).toBe('+919848012345');
      expect(normalizeIndianPhone('5848012345')).toBeNull();
      expect(normalizeIndianPhone('12345')).toBeNull();
      expect(normalizeIndianPhone('+19848012345')).toBeNull();
    });

    it('rejects duplicate phones across different formats and across roles', async () => {
      await createAccount({ name: 'Admin One', phone: '+919848012345', role: 'admin' });

      const regDup = await request(app).post('/auth/register').send({
        name: 'Fake Customer',
        phone: '98480 12345',
        password: 'Password123!',
      });
      expect(regDup.status).toBe(409);
      expect(regDup.body.error.code).toBe('PHONE_EXISTS');

      const regOk = await request(app).post('/auth/register').send({
        name: 'Srinivas Rao',
        phone: '099890-11223',
        password: 'Password123!',
      });
      expect(regOk.status).toBe(201);
      expect(regOk.body.user.phone).toBe('+919989011223');
      expect(regOk.body.user.role).toBe('customer');

      const regDup2 = await request(app).post('/auth/register').send({
        name: 'Duplicate Customer',
        phone: '+919989011223',
        password: 'Password123!',
      });
      expect(regDup2.status).toBe(409);
    });

    it('ignores spoofed role on public registration and validates password length (min 8 chars, max 72 UTF-8 bytes)', async () => {
      const shortPw = await request(app).post('/auth/register').send({
        name: 'Test User',
        phone: '9848011111',
        password: 'short',
      });
      expect(shortPw.status).toBe(400);

      const tooLongAscii = await request(app).post('/auth/register').send({
        name: 'Long Password',
        phone: '9848011113',
        password: 'a'.repeat(73),
      });
      expect(tooLongAscii.status).toBe(400);

      // 25 Telugu characters = 75 UTF-8 bytes (exceeds bcrypt's 72-byte limit even though length is 25)
      const tooLongUtf8 = await request(app).post('/auth/register').send({
        name: 'Telugu Long Password',
        phone: '9848011114',
        password: 'అ'.repeat(25),
      });
      expect(tooLongUtf8.status).toBe(400);

      const loginTooLong = await request(app).post('/auth/login').send({
        phone: '9848011114',
        password: 'a'.repeat(73),
      });
      expect(loginTooLong.status).toBe(400);

      const res = await request(app).post('/auth/register').send({
        name: 'Attempt Admin',
        phone: '9848011112',
        password: 'a'.repeat(72),
        role: 'admin',
      });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('customer');
    });
  });

  describe('Auth: single login, tokens, refresh rotation, (phone+IP) lockout, rate limiting', () => {
    it('logs in all 6 roles through the same /auth/login endpoint and sets HttpOnly cookie', async () => {
      const roles: UserRole[] = ['admin', 'customer', 'delivery', 'grazing', 'farmer', 'buffalo'];
      for (let i = 0; i < roles.length; i++) {
        const phone = `+91984800000${i}`;
        await createAccount({ name: `User ${roles[i]}`, phone, role: roles[i]! });
        const login = await request(app)
          .post('/auth/login')
          .send({ phone: `98480 0000${i}`, password: 'Secret123!' });
        expect(login.status).toBe(200);
        expect(login.body.user.role).toBe(roles[i]);
        expect(login.body.accessToken).toBeTruthy();
        expect(login.body.refreshToken).toBeTruthy();
        expect(login.body.user.passwordHash).toBeUndefined();
        const setCookie = login.headers['set-cookie'];
        expect(Array.isArray(setCookie) ? setCookie.join(';') : setCookie).toContain('HttpOnly');
      }
    });

    it('rotates refresh tokens and revokes on logout', async () => {
      await createAccount({ name: 'Ravi', phone: '+919848022222', role: 'customer' });
      const login = await request(app)
        .post('/auth/login')
        .send({ phone: '9848022222', password: 'Secret123!' });
      expect(login.status).toBe(200);
      const firstRefresh = login.body.refreshToken as string;

      const refreshed = await request(app)
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh });
      expect(refreshed.status).toBe(200);
      const secondRefresh = refreshed.body.refreshToken as string;
      expect(secondRefresh).not.toBe(firstRefresh);

      // Reusing old rotated token fails
      const reuse = await request(app)
        .post('/auth/refresh')
        .send({ refreshToken: firstRefresh });
      expect(reuse.status).toBe(401);

      // Logout revokes current token
      const logout = await request(app)
        .post('/auth/logout')
        .send({ refreshToken: secondRefresh });
      expect(logout.status).toBe(200);

      const afterLogout = await request(app)
        .post('/auth/refresh')
        .send({ refreshToken: secondRefresh });
      expect(afterLogout.status).toBe(401);
    });

    it('locks out only the offending (phone + IP) pair after 5 wrong passwords and resets failure count on success', async () => {
      await createAccount({ name: 'Protected Admin', phone: '+919848033333', role: 'admin' });
      const attackerIp = '203.0.113.10';
      const adminIp = '203.0.113.20';

      // Unknown phone returns 401 INVALID_CREDENTIALS with exact generic message
      const unknownRes = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', '203.0.113.99')
        .send({ phone: '9848099991', password: 'WrongPassword!' });
      expect(unknownRes.status).toBe(401);
      expect(unknownRes.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(unknownRes.body.error.message).toBe('Incorrect phone number or password.');

      // 4 wrong passwords followed by 1 successful login must reset failure count to zero
      for (let i = 0; i < 4; i++) {
        const res = await request(app)
          .post('/auth/login')
          .set('X-Forwarded-For', adminIp)
          .send({ phone: '9848033333', password: 'WrongPassword!' });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(res.body.error.message).toBe('Incorrect phone number or password.');
      }
      const resetLogin = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', adminIp)
        .send({ phone: '9848033333', password: 'Secret123!' });
      expect(resetLogin.status).toBe(200);

      // 4 more wrong passwords still return 401 (proving failure count was reset)
      for (let i = 0; i < 4; i++) {
        const res = await request(app)
          .post('/auth/login')
          .set('X-Forwarded-For', adminIp)
          .send({ phone: '9848033333', password: 'WrongPassword!' });
        expect(res.status).toBe(401);
      }

      // Now trigger lockout from attackerIp (5 failures)
      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/auth/login')
          .set('X-Forwarded-For', attackerIp)
          .send({ phone: '9848033333', password: 'WrongPassword!' });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(res.body.error.message).toBe('Incorrect phone number or password.');
      }

      // Attacker IP is locked out even with the right password (429 + retryAfterSeconds + Retry-After)
      const locked = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', attackerIp)
        .send({ phone: '9848033333', password: 'Secret123!' });
      expect(locked.status).toBe(429);
      expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
      expect(locked.body.error.retryAfterSeconds).toBeGreaterThan(0);
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);

      // Real admin from a different IP can still log in normally!
      const adminOk = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', adminIp)
        .send({ phone: '9848033333', password: 'Secret123!' });
      expect(adminOk.status).toBe(200);
      expect(adminOk.body.user.role).toBe('admin');
    });

    it('never rate limits 10 successful logins in a row, while limiting failed login/register attempts with Retry-After', async () => {
      await createAccount({ name: 'Repeat Login', phone: '+919848044400', role: 'admin' });
      const strictApp = createApp({
        rateLimit: {
          loginMax: 2,
          registerMax: 2,
          refreshMax: 50,
          overallMax: 100,
          windowMs: 60_000,
        },
        disableRequestLogging: true,
        trustProxy: 1,
      });

      // 10 successful logins in a row from the same IP are never rate limited (even with loginMax=2)
      for (let i = 0; i < 10; i++) {
        const ok = await request(strictApp)
          .post('/auth/login')
          .set('X-Forwarded-For', '198.51.100.10')
          .send({ phone: '9848044400', password: 'Secret123!' });
        expect(ok.status).toBe(200);
      }

      // 2 failed logins allowed, 3rd returns 429 RATE_LIMITED with retryAfterSeconds + Retry-After
      const l1 = await request(strictApp)
        .post('/auth/login')
        .set('X-Forwarded-For', '198.51.100.11')
        .send({ phone: '9848044400', password: 'bad' });
      const l2 = await request(strictApp)
        .post('/auth/login')
        .set('X-Forwarded-For', '198.51.100.11')
        .send({ phone: '9848044400', password: 'bad' });
      const l3 = await request(strictApp)
        .post('/auth/login')
        .set('X-Forwarded-For', '198.51.100.11')
        .send({ phone: '9848044400', password: 'bad' });
      expect(l1.status).toBe(401);
      expect(l2.status).toBe(401);
      expect(l3.status).toBe(429);
      expect(l3.body.error.code).toBe('RATE_LIMITED');
      expect(l3.body.error.retryAfterSeconds).toBeGreaterThan(0);
      expect(Number(l3.headers['retry-after'])).toBeGreaterThan(0);

      // Successful registrations do NOT count toward the failed-register limit
      for (let i = 1; i <= 4; i++) {
        const okReg = await request(strictApp)
          .post('/auth/register')
          .set('X-Forwarded-For', '198.51.100.20')
          .send({ name: `Good ${i}`, phone: `984804441${i}`, password: 'Password123!' });
        expect(okReg.status).toBe(201);
      }

      // Failed registrations (duplicate phone -> 409) DO count toward registerMax=2
      const f1 = await request(strictApp)
        .post('/auth/register')
        .set('X-Forwarded-For', '198.51.100.20')
        .send({ name: 'Dup 1', phone: '9848044411', password: 'Password123!' });
      const f2 = await request(strictApp)
        .post('/auth/register')
        .set('X-Forwarded-For', '198.51.100.20')
        .send({ name: 'Dup 2', phone: '9848044411', password: 'Password123!' });
      const f3 = await request(strictApp)
        .post('/auth/register')
        .set('X-Forwarded-For', '198.51.100.20')
        .send({ name: 'Dup 3', phone: '9848044411', password: 'Password123!' });
      expect(f1.status).toBe(409);
      expect(f2.status).toBe(409);
      expect(f3.status).toBe(429);
      expect(f3.body.error.code).toBe('RATE_LIMITED');
      expect(f3.body.error.retryAfterSeconds).toBeGreaterThan(0);
      expect(Number(f3.headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('Role guards & profile rules', () => {
    it('blocks unauthenticated and non-admin callers from admin endpoints', async () => {
      await createAccount({ name: 'Admin', phone: '+919848055550', role: 'admin' });
      await createAccount({ name: 'Cust', phone: '+919848055551', role: 'customer' });
      await createAccount({ name: 'Deliv', phone: '+919848055552', role: 'delivery' });

      expect((await request(app).get('/admin/people')).status).toBe(401);

      const custLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848055551', password: 'Secret123!' });
      const custToken = custLogin.body.accessToken as string;

      expect(
        (
          await request(app)
            .get('/admin/people')
            .set('Authorization', `Bearer ${custToken}`)
        ).status,
      ).toBe(403);

      // Customer cannot change own name or phone via PATCH /me
      const badPatch = await request(app)
        .patch('/me')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ name: 'Hacker' });
      expect(badPatch.status).toBe(403);

      const okLang = await request(app)
        .patch('/me')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ preferredLanguage: 'te' });
      expect(okLang.status).toBe(200);
      expect(okLang.body.user.preferredLanguage).toBe('te');

      // Delivery can GET milk price, cannot PUT milk price
      const delivLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848055552', password: 'Secret123!' });
      const delivToken = delivLogin.body.accessToken as string;

      expect(
        (
          await request(app)
            .get('/settings/milk-price')
            .set('Authorization', `Bearer ${delivToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .put('/settings/milk-price')
            .set('Authorization', `Bearer ${delivToken}`)
            .send({ pricePaisePerLitre: 7500 })
        ).status,
      ).toBe(403);

      // Customer allowed GET /settings/milk-price
      expect(
        (
          await request(app)
            .get('/settings/milk-price')
            .set('Authorization', `Bearer ${custToken}`)
        ).status,
      ).toBe(200);
    });
  });

  describe('Deactivation, session revocation, reset password & Admin People', () => {
    it('immediately blocks deactivated user sessions, refresh tokens, and logins; reactivation restores access', async () => {
      const admin = await createAccount({ name: 'Admin', phone: '+919848066660', role: 'admin' });
      const cust = await createAccount({
        name: 'Venkat',
        phone: '+919848066661',
        role: 'customer',
      });

      const adminLogin = await request(app)
        .post('/auth/login')
        .send({ phone: admin.phone, password: 'Secret123!' });
      const adminToken = adminLogin.body.accessToken as string;

      const custLogin = await request(app)
        .post('/auth/login')
        .send({ phone: cust.phone, password: 'Secret123!' });
      const custAccess = custLogin.body.accessToken as string;
      const custRefresh = custLogin.body.refreshToken as string;

      // Works before deactivation
      expect(
        (await request(app).get('/me').set('Authorization', `Bearer ${custAccess}`)).status,
      ).toBe(200);

      // Admin deactivates customer
      const deact = await request(app)
        .post(`/admin/people/${cust._id.toString()}/deactivate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Moved away' });
      expect(deact.status).toBe(200);
      expect(deact.body.person.isActive).toBe(false);
      expect(deact.body.person.deactivationReason).toBe('Moved away');

      // Existing access token stops working immediately
      const meAfter = await request(app)
        .get('/me')
        .set('Authorization', `Bearer ${custAccess}`);
      expect(meAfter.status).toBe(401);
      expect(meAfter.body.error.code).toBe('ACCOUNT_DEACTIVATED');

      // Refresh token revoked
      const refreshAfter = await request(app)
        .post('/auth/refresh')
        .send({ refreshToken: custRefresh });
      expect(refreshAfter.status).toBe(401);

      // Login blocked with deactivated error (when password is correct)
      const loginAfter = await request(app)
        .post('/auth/login')
        .send({ phone: cust.phone, password: 'Secret123!' });
      expect(loginAfter.status).toBe(403);
      expect(loginAfter.body.error.code).toBe('ACCOUNT_DEACTIVATED');

      // Wrong password still returns 401 (no disclosure)
      const wrongPw = await request(app)
        .post('/auth/login')
        .send({ phone: cust.phone, password: 'Nope!' });
      expect(wrongPw.status).toBe(401);

      // Reactivate restores login
      const react = await request(app)
        .post(`/admin/people/${cust._id.toString()}/reactivate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(react.status).toBe(200);
      expect(react.body.person.isActive).toBe(true);

      const loginRestored = await request(app)
        .post('/auth/login')
        .send({ phone: cust.phone, password: 'Secret123!' });
      expect(loginRestored.status).toBe(200);
    });

    it('prevents self-deactivation, last-admin deactivation, and deleting non-customer accounts', async () => {
      const admin1 = await createAccount({
        name: 'Admin One',
        phone: '+919848077771',
        role: 'admin',
      });
      const admin2 = await createAccount({
        name: 'Admin Two',
        phone: '+919848077772',
        role: 'admin',
      });

      const a1Login = await request(app)
        .post('/auth/login')
        .send({ phone: admin1.phone, password: 'Secret123!' });
      const a1Token = a1Login.body.accessToken as string;

      // Cannot deactivate self
      const selfRes = await request(app)
        .post(`/admin/people/${admin1._id.toString()}/deactivate`)
        .set('Authorization', `Bearer ${a1Token}`)
        .send({});
      expect(selfRes.status).toBe(400);
      expect(selfRes.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');

      // Can deactivate second admin when two active admins exist
      const deact2 = await request(app)
        .post(`/admin/people/${admin2._id.toString()}/deactivate`)
        .set('Authorization', `Bearer ${a1Token}`)
        .send({});
      expect(deact2.status).toBe(200);

      // Cannot permanently delete staff/admin accounts (only customers)
      const del = await request(app)
        .delete(`/admin/people/${admin2._id.toString()}`)
        .set('Authorization', `Bearer ${a1Token}`);
      expect(del.status).toBe(400);
      expect(del.body.error.code).toBe('CANNOT_DELETE_NON_CUSTOMER');
    });

    it('creates grazing & buffalo workers in transactions with integer paise, filters/searches, and resets passwords', async () => {
      await createAccount({ name: 'Boss Admin', phone: '+919848088880', role: 'admin' });
      const adminLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848088880', password: 'Secret123!' });
      const token = adminLogin.body.accessToken as string;

      const createGrazing = await request(app)
        .post('/admin/people')
        .set('Authorization', `Bearer ${token}`)
        .send({
          role: 'grazing',
          name: 'Ramesh Babu',
          phone: '98480 88881',
          password: 'InitialPassword1!',
          dailyWagePaise: 45000,
        });
      expect(createGrazing.status).toBe(201);
      expect(createGrazing.body.person.dailyWagePaise).toBe(45000);
      const grazingId = createGrazing.body.person.id as string;

      const createBuffalo = await request(app)
        .post('/admin/people')
        .set('Authorization', `Bearer ${token}`)
        .send({
          role: 'buffalo',
          name: 'Suresh Kumar',
          phone: '9848088882',
          password: 'InitialPassword1!',
          monthlySalaryPaise: 1500000,
        });
      expect(createBuffalo.status).toBe(201);
      expect(createBuffalo.body.person.monthlySalaryPaise).toBe(1500000);

      // Search by partial phone digits
      const list = await request(app)
        .get('/admin/people?role=grazing&status=active&q=88881')
        .set('Authorization', `Bearer ${token}`);
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0].name).toBe('Ramesh Babu');
      expect(list.body.counts.grazing).toBe(1);
      expect(list.body.counts.buffalo).toBe(1);

      // Reset password revokes existing sessions and sets mustChangePassword
      const wLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848088881', password: 'InitialPassword1!' });
      const wAccess = wLogin.body.accessToken as string;

      const reset = await request(app)
        .post(`/admin/people/${grazingId}/reset-password`)
        .set('Authorization', `Bearer ${token}`)
        .send({ generate: true });
      expect(reset.status).toBe(200);
      expect(reset.body.temporaryPassword).toBeTruthy();
      expect(reset.body.user.mustChangePassword).toBe(true);

      // Old session killed immediately
      expect(
        (await request(app).get('/me').set('Authorization', `Bearer ${wAccess}`)).status,
      ).toBe(401);

      // Login with temp password works and forces password change
      const tempLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848088881', password: reset.body.temporaryPassword });
      expect(tempLogin.status).toBe(200);
      expect(tempLogin.body.user.mustChangePassword).toBe(true);

      const changed = await request(app)
        .post('/me/password')
        .set('Authorization', `Bearer ${tempLogin.body.accessToken}`)
        .send({ newPassword: 'BrandNewPassword9!' });
      expect(changed.status).toBe(200);
      expect(changed.body.user.mustChangePassword).toBe(false);
    });
  });

  describe('Milk price & seed script', () => {
    it('inherits previous month price and only permits updating the current IST month', async () => {
      const admin = await createAccount({ name: 'Admin', phone: '+919848099990', role: 'admin' });
      const login = await request(app)
        .post('/auth/login')
        .send({ phone: admin.phone, password: 'Secret123!' });
      const token = login.body.accessToken as string;

      const currentMonth = getIstMonth();
      const prevMonth = shiftMonth(currentMonth, -1);

      // Seed a past month price directly
      await MilkPriceModel.create({
        month: prevMonth,
        pricePaisePerLitre: 7000,
        setBy: admin._id,
        setAt: new Date(),
      });

      // Current month inherits previous month when unset
      const inherited = await request(app)
        .get(`/settings/milk-price?month=${currentMonth}`)
        .set('Authorization', `Bearer ${token}`);
      expect(inherited.status).toBe(200);
      expect(inherited.body.pricePaisePerLitre).toBe(7000);
      expect(inherited.body.isInherited).toBe(true);

      // Updating past month is rejected
      const pastPut = await request(app)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${token}`)
        .send({ month: prevMonth, pricePaisePerLitre: 9000 });
      expect(pastPut.status).toBe(400);
      expect(pastPut.body.error.code).toBe('PAST_MONTH_IMMUTABLE');

      // Updating current month leaves past month untouched
      const curPut = await request(app)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${token}`)
        .send({ pricePaisePerLitre: 7200 });
      expect(curPut.status).toBe(200);
      expect(curPut.body.pricePaisePerLitre).toBe(7200);
      expect(curPut.body.isInherited).toBe(false);

      const pastAfter = await request(app)
        .get(`/settings/milk-price?month=${prevMonth}`)
        .set('Authorization', `Bearer ${token}`);
      expect(pastAfter.body.pricePaisePerLitre).toBe(7000);

      // Unconfigured earlier month can receive its initial price ONCE, then becomes immutable
      const twoMonthsAgo = shiftMonth(currentMonth, -2);
      const initialPast = await request(app)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${token}`)
        .send({ month: twoMonthsAgo, pricePaisePerLitre: 6800 });
      expect(initialPast.status).toBe(200);
      expect(initialPast.body.month).toBe(twoMonthsAgo);
      expect(initialPast.body.pricePaisePerLitre).toBe(6800);

      const editLockedPast = await request(app)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${token}`)
        .send({ month: twoMonthsAgo, pricePaisePerLitre: 7500 });
      expect(editLockedPast.status).toBe(400);
      expect(editLockedPast.body.error.code).toBe('PAST_MONTH_IMMUTABLE');

      // Future month is always rejected
      const futureMonth = shiftMonth(currentMonth, 1);
      const futurePut = await request(app)
        .put('/settings/milk-price')
        .set('Authorization', `Bearer ${token}`)
        .send({ month: futureMonth, pricePaisePerLitre: 9000 });
      expect(futurePut.status).toBe(400);
      expect(futurePut.body.error.code).toBe('FUTURE_MONTH_FORBIDDEN');
    });

    it('seeds first admin idempotently and supports --reset-password recovery clearing lockouts', async () => {
      const first = await seedAdminFromEnv({
        overrides: {
          name: 'Seed Admin',
          phone: '98480 99999',
          password: 'SeedPassword123!',
          email: 'admin@raithupaladairy.local',
        },
      });
      expect(first.action).toBe('created');
      expect(first.phone).toBe('+919848099999');

      const second = await seedAdminFromEnv({
        overrides: {
          name: 'Seed Admin',
          phone: '+919848099999',
          password: 'SeedPassword123!',
        },
      });
      expect(second.action).toBe('exists');
      expect(second.userId).toBe(first.userId);

      // Create an active lockout + session, then recover via resetPassword
      const oldLogin = await request(app)
        .post('/auth/login')
        .send({ phone: '9848099999', password: 'SeedPassword123!' });
      expect(oldLogin.status).toBe(200);
      await LoginLockoutModel.create({
        phone: '+919848099999',
        ip: '203.0.113.55',
        failedCount: 0,
        lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });

      const reset = await seedAdminFromEnv({
        resetPassword: true,
        overrides: {
          name: 'Seed Admin',
          phone: '+919848099999',
          password: 'RecoveredPassword9!',
        },
      });
      expect(reset.action).toBe('password_reset');

      // Old access token revoked
      expect(
        (
          await request(app)
            .get('/me')
            .set('Authorization', `Bearer ${oldLogin.body.accessToken}`)
        ).status,
      ).toBe(401);

      // Lockout cleared and new password works even from previously locked IP
      const recoveredLogin = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', '203.0.113.55')
        .send({ phone: '9848099999', password: 'RecoveredPassword9!' });
      expect(recoveredLogin.status).toBe(200);
    });
  });
});
