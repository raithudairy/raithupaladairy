import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  getIstDate,
  getIstMonth,
  shiftMonth,
  type UserRole,
} from '@raithupaladairy/shared';
import { createApp } from '../app.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { BuffaloProductionModel } from '../models/BuffaloProduction.js';
import { BuffaloStatusHistoryModel } from '../models/BuffaloStatusHistory.js';
import { CalfModel } from '../models/Calf.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { migratePhase5Buffaloes } from '../scripts/migratePhase5Buffaloes.js';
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

function addDaysIst(baseDateStr: string, deltaDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

async function clearDb() {
  await Promise.all([
    UserModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
    BuffaloModel.deleteMany({}),
    BuffaloProductionModel.deleteMany({}),
    BuffaloStatusHistoryModel.deleteMany({}),
    CalfModel.deleteMany({}),
  ]);
}

async function createAccount(params: {
  name: string;
  phone: string;
  role: UserRole;
  isActive?: boolean;
}) {
  const passwordHash = await hashPassword(DEFAULT_PW);
  return UserModel.create({
    name: params.name,
    phone: params.phone,
    passwordHash,
    role: params.role,
    isActive: params.isActive ?? true,
    email: null,
    emailVerified: false,
    preferredLanguage: 'en',
  });
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  phone: string,
  password = DEFAULT_PW,
) {
  const res = await request(app).post('/auth/login').send({ phone, password });
  expect(res.status).toBe(200);
  return res.body.accessToken as string;
}

const TEST_APP = createApp({
  disableRequestLogging: true,
  rateLimit: {
    windowMs: 60_000,
    loginMax: 500,
    registerMax: 500,
    refreshMax: 500,
    overallMax: 1000,
    otpMax: 500,
    forgotMax: 500,
  },
});

describe('Phase 5 — Buffaloes, Production History & Calves', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
    await Promise.all([
      UserModel.createIndexes(),
      BuffaloModel.createIndexes(),
      BuffaloProductionModel.createIndexes(),
      BuffaloStatusHistoryModel.createIndexes(),
      CalfModel.createIndexes(),
    ]);
  });

  afterAll(async () => {
    await clearDb();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await clearDb();
  });

  it('manages buffalo CRUD, single status with dated history, and dynamic daysSinceDelivery', async () => {
    const admin = await createAccount({ name: 'Rao Admin', phone: '+919800000001', role: 'admin' });
    const adminToken = await loginAs(TEST_APP, admin.phone);

    const today = getIstDate();
    const deliveryDate = addDaysIst(today, -45);
    const tomorrow = addDaysIst(today, 1);

    // Future delivery date rejected
    const badFuture = await request(TEST_APP)
      .post('/admin/buffaloes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'FutureBuf',
        breed: 'Murrah',
        sellerReportedMl: 10000,
        deliveryDate: tomorrow,
        status: 'milk_giving',
      });
    expect(badFuture.status).toBe(400);
    expect(badFuture.body.error.code).toBe('FUTURE_DATE_FORBIDDEN');

    // Create buffalo
    const createRes = await request(TEST_APP)
      .post('/admin/buffaloes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Lakshmi',
        breed: 'Murrah',
        sellerReportedMl: 12000,
        deliveryDate,
        status: 'milk_giving',
      });
    expect(createRes.status).toBe(201);
    const bufId = createRes.body.buffalo.id as string;
    expect(createRes.body.buffalo.status).toBe('milk_giving');
    expect(createRes.body.buffalo.daysSinceDelivery).toBe(45);

    // Confirm daysSinceDelivery is NEVER stored in MongoDB
    const rawDoc = await mongoose.connection
      .collection('buffaloes')
      .findOne({ _id: new mongoose.Types.ObjectId(bufId) });
    expect(rawDoc).not.toBeNull();
    expect(Object.prototype.hasOwnProperty.call(rawDoc!, 'daysSinceDelivery')).toBe(false);

    // Edit breed without changing status -> status history stays at 1 row
    const editBreed = await request(TEST_APP)
      .patch(`/admin/buffaloes/${bufId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ breed: 'Graded Murrah' });
    expect(editBreed.status).toBe(200);
    expect(editBreed.body.buffalo.breed).toBe('Graded Murrah');
    expect(editBreed.body.statusHistory).toHaveLength(1);

    // Change status to pregnant with a specific past date -> single status replaced, history appended
    const changedOn = addDaysIst(today, -5);
    const toPregnant = await request(TEST_APP)
      .patch(`/admin/buffaloes/${bufId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'pregnant', statusChangedOn: changedOn });
    expect(toPregnant.status).toBe(200);
    expect(toPregnant.body.buffalo.status).toBe('pregnant');
    expect(typeof toPregnant.body.buffalo.status).toBe('string');
    expect(toPregnant.body.statusHistory).toHaveLength(2);
    expect(toPregnant.body.statusHistory.some((h: { status: string; changedOn: string }) => h.status === 'pregnant' && h.changedOn === changedOn)).toBe(true);

    // Change status to dry -> 3 history rows, current status is 'dry' only
    const toDry = await request(TEST_APP)
      .patch(`/admin/buffaloes/${bufId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'dry' });
    expect(toDry.status).toBe(200);
    expect(toDry.body.buffalo.status).toBe('dry');
    expect(toDry.body.statusHistory).toHaveLength(3);

    // Future statusChangedOn rejected
    const badStatusDate = await request(TEST_APP)
      .patch(`/admin/buffaloes/${bufId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'milk_giving', statusChangedOn: tomorrow });
    expect(badStatusDate.status).toBe(400);
  });

  it('archives sold and deceased buffaloes, keeps records, updates Overview count, and hides from worker', async () => {
    const admin = await createAccount({ name: 'Rao Admin', phone: '+919800000002', role: 'admin' });
    const worker = await createAccount({ name: 'Suresh', phone: '+919800000003', role: 'buffalo' });
    const adminToken = await loginAs(TEST_APP, admin.phone);
    const workerToken = await loginAs(TEST_APP, worker.phone);
    const today = getIstDate();
    const thisMonth = getIstMonth();

    const makeBuf = async (name: string) => {
      const r = await request(TEST_APP)
        .post('/admin/buffaloes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name, breed: 'Murrah', sellerReportedMl: 10000, status: 'milk_giving' });
      expect(r.status).toBe(201);
      return r.body.buffalo.id as string;
    };

    const activeId = await makeBuf('Ganga');
    const soldId = await makeBuf('Narmada');
    const deceasedId = await makeBuf('Tunga');

    // Add production to sold buffalo before archiving
    const prod = await request(TEST_APP)
      .post(`/buffaloes/${soldId}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: today, session: 'morning', quantityMl: 5000 });
    expect(prod.status).toBe(201);

    // Overview starts at 3 active
    const ovBefore = await request(TEST_APP)
      .get(`/admin/overview?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ovBefore.status).toBe(200);
    expect(ovBefore.body.counts.activeBuffaloes).toBe(3);

    // Mark Narmada as sold (with date and reason)
    const soldRes = await request(TEST_APP)
      .post(`/admin/buffaloes/${soldId}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'sold', date: today, reason: 'Sold to neighbouring farm' });
    expect(soldRes.status).toBe(200);
    expect(soldRes.body.buffalo.state).toBe('sold');
    expect(soldRes.body.buffalo.stateReason).toBe('Sold to neighbouring farm');

    // Cannot archive twice
    const soldAgain = await request(TEST_APP)
      .post(`/admin/buffaloes/${soldId}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'deceased' });
    expect(soldAgain.status).toBe(409);

    // Mark Tunga as deceased (without optional date/reason)
    const decRes = await request(TEST_APP)
      .post(`/admin/buffaloes/${deceasedId}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'deceased' });
    expect(decRes.status).toBe(200);
    expect(decRes.body.buffalo.state).toBe('deceased');
    expect(decRes.body.buffalo.stateDate).toBeNull();
    expect(decRes.body.buffalo.stateReason).toBeNull();

    // Admin active list has 1, archived has 2
    const activeList = await request(TEST_APP)
      .get('/buffaloes?state=active')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activeList.body.buffaloes.map((b: { id: string }) => b.id)).toEqual([activeId]);
    expect(activeList.body.counts).toEqual({ active: 1, soldOrDeceased: 2 });

    const archivedList = await request(TEST_APP)
      .get('/buffaloes?state=archived')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archivedList.body.buffaloes).toHaveLength(2);

    // Admin can still view full history of sold buffalo
    const soldDetail = await request(TEST_APP)
      .get(`/admin/buffaloes/${soldId}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(soldDetail.status).toBe(200);
    expect(soldDetail.body.dailyProduction).toHaveLength(1);
    expect(soldDetail.body.dailyProduction[0].totalMl).toBe(5000);
    expect(soldDetail.body.statusHistory).toHaveLength(1);

    // Overview active count drops to 1
    const ovAfter = await request(TEST_APP)
      .get(`/admin/overview?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ovAfter.body.counts.activeBuffaloes).toBe(1);

    // Buffalo worker ONLY sees Ganga even when asking for archived/sold/deceased
    const workerList = await request(TEST_APP)
      .get('/buffaloes?state=archived')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(workerList.status).toBe(200);
    expect(workerList.body.buffaloes.map((b: { id: string }) => b.id)).toEqual([activeId]);
    expect(workerList.body.counts).toBeUndefined();

    // Worker blocked from viewing sold buffalo's production or adding new production
    const workerProdGet = await request(TEST_APP)
      .get(`/buffaloes/${soldId}/production`)
      .set('Authorization', `Bearer ${workerToken}`);
    expect(workerProdGet.status).toBe(403);

    const workerProdPost = await request(TEST_APP)
      .post(`/buffaloes/${soldId}/production`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ session: 'evening', quantityMl: 4000 });
    expect(workerProdPost.status).toBe(400);
  });

  it('tracks unique daily production, totals, actor info, edits/deletes, and seller vs actual average', async () => {
    const admin = await createAccount({ name: 'Admin Rao', phone: '+919800000004', role: 'admin' });
    const worker = await createAccount({ name: 'Worker Suresh', phone: '+919800000005', role: 'buffalo' });
    const adminToken = await loginAs(TEST_APP, admin.phone);
    const workerToken = await loginAs(TEST_APP, worker.phone);

    const today = getIstDate();
    const yesterday = addDaysIst(today, -1);
    const tomorrow = addDaysIst(today, 1);
    const thisMonth = getIstMonth();
    const lastMonth = shiftMonth(thisMonth, -1);
    const prevMonthDay = `${lastMonth}-15`;

    const createBuf = await request(TEST_APP)
      .post('/admin/buffaloes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Kaveri', breed: 'Jaffarabadi', sellerReportedMl: 10000, status: 'milk_giving' });
    const bufId = createBuf.body.buffalo.id as string;

    // With zero entries, actual average is null
    const emptyDetail = await request(TEST_APP)
      .get(`/admin/buffaloes/${bufId}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(emptyDetail.body.comparison).toEqual({
      applicable: true,
      sellerReportedMl: 10000,
      actualAverageDailyMl: null,
      differenceMl: null,
      daysWithEntries: 0,
      totalRecordedMl: 0,
      basisLabel: 'No entries yet',
    });

    // Future date rejected for both admin and worker
    expect(
      (
        await request(TEST_APP)
          .post(`/buffaloes/${bufId}/production`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ date: tomorrow, session: 'morning', quantityMl: 4000 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(TEST_APP)
          .post(`/buffaloes/${bufId}/production`)
          .set('Authorization', `Bearer ${workerToken}`)
          .send({ date: tomorrow, session: 'morning', quantityMl: 4000 })
      ).status,
    ).toBe(403);

    // Worker adds today's morning entry (4000 ml)
    const workerMorn = await request(TEST_APP)
      .post(`/buffaloes/${bufId}/production`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ session: 'morning', quantityMl: 4000 });
    expect(workerMorn.status).toBe(201);
    const workerEntryId = workerMorn.body.entry.id as string;
    expect(workerMorn.body.entry.addedBy.name).toBe('Worker Suresh');

    // Duplicate same buffalo/date/session rejected
    const dupRes = await request(TEST_APP)
      .post(`/buffaloes/${bufId}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: today, session: 'morning', quantityMl: 4500 });
    expect(dupRes.status).toBe(409);

    // Admin adds today's evening (3000 ml) -> today total = 7000 ml
    const adminEve = await request(TEST_APP)
      .post(`/buffaloes/${bufId}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: today, session: 'evening', quantityMl: 3000 });
    expect(adminEve.status).toBe(201);

    // Admin adds yesterday morning only (5000 ml)
    const ydayMorn = await request(TEST_APP)
      .post(`/buffaloes/${bufId}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: yesterday, session: 'morning', quantityMl: 5000 });
    expect(ydayMorn.status).toBe(201);

    // Admin adds entry in last month (12000 ml on one day)
    const prevEntry = await request(TEST_APP)
      .post(`/buffaloes/${bufId}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: prevMonthDay, session: 'morning', quantityMl: 12000 });
    expect(prevEntry.status).toBe(201);

    // Total across 3 distinct days with entries: 7000 + 5000 + 12000 = 24000 ml -> avg 8000 ml/day
    const detail = await request(TEST_APP)
      .get(`/admin/buffaloes/${bufId}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.comparison).toEqual({
      applicable: true,
      sellerReportedMl: 10000,
      actualAverageDailyMl: 8000,
      differenceMl: -2000,
      daysWithEntries: 3,
      totalRecordedMl: 24000,
      basisLabel: 'Average from 3 days',
    });
    expect(detail.body.buffalo.todayTotalMl).toBe(7000);
    expect(detail.body.availableMonths).toContain(lastMonth);

    // Worker cannot edit or delete production
    expect(
      (
        await request(TEST_APP)
          .patch(`/admin/buffalo-production/${workerEntryId}`)
          .set('Authorization', `Bearer ${workerToken}`)
          .send({ quantityMl: 9000 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(TEST_APP)
          .delete(`/admin/buffalo-production/${workerEntryId}`)
          .set('Authorization', `Bearer ${workerToken}`)
      ).status,
    ).toBe(403);

    // Admin edits worker's morning entry from 4000 to 6000 ml -> editedBy populated
    const editRes = await request(TEST_APP)
      .patch(`/admin/buffalo-production/${workerEntryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantityMl: 6000 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.entry.quantityMl).toBe(6000);
    expect(editRes.body.entry.addedBy.name).toBe('Worker Suresh');
    expect(editRes.body.entry.editedBy.name).toBe('Admin Rao');

    // Editing into a conflicting date+session returns 409
    const editConflict = await request(TEST_APP)
      .patch(`/admin/buffalo-production/${workerEntryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'evening' });
    expect(editConflict.status).toBe(409);

    // Delete last month's entry -> comparison updates to (9000 + 5000) / 2 = 7000 ml
    const delRes = await request(TEST_APP)
      .delete(`/admin/buffalo-production/${prevEntry.body.entry.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    const afterDel = await request(TEST_APP)
      .get(`/admin/buffaloes/${bufId}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterDel.body.comparison).toEqual({
      applicable: true,
      sellerReportedMl: 10000,
      actualAverageDailyMl: 7000,
      differenceMl: -3000,
      daysWithEntries: 2,
      totalRecordedMl: 14000,
      basisLabel: 'Average from 2 days',
    });
  });

  it('enforces one current calf, grown calf history, and promotes grown female calf once', async () => {
    const admin = await createAccount({ name: 'Admin Rao', phone: '+919800000006', role: 'admin' });
    const adminToken = await loginAs(TEST_APP, admin.phone);
    const today = getIstDate();
    const thisMonth = getIstMonth();

    const motherRes = await request(TEST_APP)
      .post('/admin/buffaloes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Yamuna', breed: 'Murrah', sellerReportedMl: 11000, status: 'milk_giving' });
    const motherId = motherRes.body.buffalo.id as string;

    // Add first calf (female)
    const dob1 = addDaysIst(today, -365);
    const calf1Res = await request(TEST_APP)
      .post(`/admin/buffaloes/${motherId}/calves`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Yamuna Jr', dob: dob1, sex: 'female' });
    expect(calf1Res.status).toBe(201);
    const calf1Id = calf1Res.body.calf.id as string;

    // Second current calf blocked by API (409)
    const dupCalfApi = await request(TEST_APP)
      .post(`/admin/buffaloes/${motherId}/calves`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Second Calf', dob: today, sex: 'male' });
    expect(dupCalfApi.status).toBe(409);
    expect(dupCalfApi.body.error.code).toBe('CURRENT_CALF_EXISTS');

    // Second current calf ALSO blocked directly by DB partial unique index
    await expect(
      CalfModel.create({
        motherId: new mongoose.Types.ObjectId(motherId),
        name: 'Direct Dup',
        dob: today,
        sex: 'male',
        isGrown: false,
      }),
    ).rejects.toThrow();

    // Cannot promote before marking grown
    const promoteTooEarly = await request(TEST_APP)
      .post(`/admin/calves/${calf1Id}/promote`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(promoteTooEarly.status).toBe(400);
    expect(promoteTooEarly.body.error.code).toBe('CALF_NOT_GROWN');

    // Mark female calf as grown
    const grownRes = await request(TEST_APP)
      .post(`/admin/calves/${calf1Id}/mark-grown`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ grownOn: today });
    expect(grownRes.status).toBe(200);
    expect(grownRes.body.calf.isGrown).toBe(true);

    // Double mark-grown returns 409
    const grownAgain = await request(TEST_APP)
      .post(`/admin/calves/${calf1Id}/mark-grown`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(grownAgain.status).toBe(409);

    // Mother can now have a new current calf (male)
    const calf2Res = await request(TEST_APP)
      .post(`/admin/buffaloes/${motherId}/calves`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bull Calf', dob: addDaysIst(today, -30), sex: 'male' });
    expect(calf2Res.status).toBe(201);
    const calf2Id = calf2Res.body.calf.id as string;

    // Mark male calf grown -> still cannot be promoted
    await request(TEST_APP)
      .post(`/admin/calves/${calf2Id}/mark-grown`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    const promoteMale = await request(TEST_APP)
      .post(`/admin/calves/${calf2Id}/promote`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(promoteMale.status).toBe(400);
    expect(promoteMale.body.error.code).toBe('MALE_CALF_CANNOT_PROMOTE');

    // Promote grown female calf -> carries over name, dob, motherId, default breed (Murrah) & status (dry)
    const promoteRes = await request(TEST_APP)
      .post(`/admin/calves/${calf1Id}/promote`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(promoteRes.status).toBe(201);
    const promotedBuf = promoteRes.body.buffalo;
    expect(promotedBuf.name).toBe('Yamuna Jr');
    expect(promotedBuf.dob).toBe(dob1);
    expect(promotedBuf.motherId).toBe(motherId);
    expect(promotedBuf.motherName).toBe('Yamuna');
    expect(promotedBuf.breed).toBe('Murrah');
    expect(promotedBuf.status).toBe('dry');
    expect(promoteRes.body.calf.promotedBuffaloId).toBe(promotedBuf.id);

    // Double promotion blocked (409)
    const promoteTwice = await request(TEST_APP)
      .post(`/admin/calves/${calf1Id}/promote`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(promoteTwice.status).toBe(409);
    expect(promoteTwice.body.error.code).toBe('CALF_ALREADY_PROMOTED');

    // Admin Overview active count is now 2 (mother + promoted daughter)
    const ov = await request(TEST_APP)
      .get(`/admin/overview?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ov.body.counts.activeBuffaloes).toBe(2);

    // Mother detail shows null currentCalf and 2 grownCalves with promotedBuffaloName
    const motherDetail = await request(TEST_APP)
      .get(`/admin/buffaloes/${motherId}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(motherDetail.body.currentCalf).toBeNull();
    expect(motherDetail.body.grownCalves).toHaveLength(2);
    const promotedRow = motherDetail.body.grownCalves.find((c: { id: string }) => c.id === calf1Id);
    expect(promotedRow.promotedBuffaloName).toBe('Yamuna Jr');

    // Promoted calf has sellerReportedMl = 0 -> comparison is NOT applicable
    await request(TEST_APP)
      .post(`/buffaloes/${promotedBuf.id}/production`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: today, session: 'morning', quantityMl: 4500 });
    const daughterDetail = await request(TEST_APP)
      .get(`/admin/buffaloes/${promotedBuf.id}?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(daughterDetail.body.comparison).toEqual({
      applicable: false,
      sellerReportedMl: 0,
      actualAverageDailyMl: 4500,
      differenceMl: null,
      daysWithEntries: 1,
      totalRecordedMl: 4500,
      basisLabel: 'Average from 1 day',
    });
  });

  it('enforces strict role permissions across all Phase 5 endpoints', async () => {
    const admin = await createAccount({ name: 'Admin', phone: '+919800000010', role: 'admin' });
    const worker = await createAccount({ name: 'BuffaloW', phone: '+919800000011', role: 'buffalo' });
    const customer = await createAccount({ name: 'Cust', phone: '+919800000012', role: 'customer' });
    const delivery = await createAccount({ name: 'Deliv', phone: '+919800000013', role: 'delivery' });
    const farmer = await createAccount({ name: 'Farm', phone: '+919800000014', role: 'farmer' });
    const grazing = await createAccount({ name: 'Graze', phone: '+919800000015', role: 'grazing' });

    const adminToken = await loginAs(TEST_APP, admin.phone);
    const workerToken = await loginAs(TEST_APP, worker.phone);
    const otherTokens = await Promise.all([
      loginAs(TEST_APP, customer.phone),
      loginAs(TEST_APP, delivery.phone),
      loginAs(TEST_APP, farmer.phone),
      loginAs(TEST_APP, grazing.phone),
    ]);

    const buf = await request(TEST_APP)
      .post('/admin/buffaloes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Saraswati', breed: 'Murrah', sellerReportedMl: 9000, status: 'milk_giving' });
    const bufId = buf.body.buffalo.id as string;

    // Unauthenticated gets 401
    expect((await request(TEST_APP).get('/buffaloes')).status).toBe(401);
    expect((await request(TEST_APP).post('/admin/buffaloes').send({})).status).toBe(401);

    // Buffalo worker blocked from admin-only endpoints
    expect(
      (await request(TEST_APP).post('/admin/buffaloes').set('Authorization', `Bearer ${workerToken}`).send({ name: 'X', breed: 'Y' })).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get(`/admin/buffaloes/${bufId}`).set('Authorization', `Bearer ${workerToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).patch(`/admin/buffaloes/${bufId}`).set('Authorization', `Bearer ${workerToken}`).send({ breed: 'Z' })).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).post(`/admin/buffaloes/${bufId}/state`).set('Authorization', `Bearer ${workerToken}`).send({ state: 'sold' })).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).post(`/admin/buffaloes/${bufId}/calves`).set('Authorization', `Bearer ${workerToken}`).send({ name: 'C', dob: getIstDate(), sex: 'female' })).status,
    ).toBe(403);

    // Other roles blocked from /buffaloes and /admin/buffaloes
    for (const token of otherTokens) {
      expect((await request(TEST_APP).get('/buffaloes').set('Authorization', `Bearer ${token}`)).status).toBe(403);
      expect((await request(TEST_APP).get(`/admin/buffaloes/${bufId}`).set('Authorization', `Bearer ${token}`)).status).toBe(403);
      expect((await request(TEST_APP).post(`/buffaloes/${bufId}/production`).set('Authorization', `Bearer ${token}`).send({ session: 'morning', quantityMl: 2000 })).status).toBe(403);
    }
  });

  it('runs the Phase 5 migration safely and idempotently on legacy buffalo documents', async () => {
    const admin = await createAccount({ name: 'Admin', phone: '+919800000020', role: 'admin' });
    const legacyId = new mongoose.Types.ObjectId();

    // Insert a minimal legacy document directly (bypassing Mongoose defaults)
    await mongoose.connection.collection('buffaloes').insertOne({
      _id: legacyId,
      name: 'Legacy Buffalo',
      breed: 'Murrah',
      createdBy: admin._id,
      createdAt: new Date('2026-10-01T06:00:00Z'),
      updatedAt: new Date('2026-10-01T06:00:00Z'),
    });

    // Dry run reports work without mutating
    const dry = await migratePhase5Buffaloes({ dryRun: true });
    expect(dry.buffaloesScanned).toBe(1);
    expect(dry.buffaloesBackfilled).toBe(1);
    expect(dry.statusHistoryCreated).toBe(1);
    expect(await BuffaloStatusHistoryModel.countDocuments({ buffaloId: legacyId })).toBe(0);

    // First real run backfills and creates 1 status history row
    const run1 = await migratePhase5Buffaloes();
    expect(run1.buffaloesBackfilled).toBe(1);
    expect(run1.statusHistoryCreated).toBe(1);
    expect(run1.indexesSynced).toBe(true);

    const afterRun1 = await mongoose.connection.collection('buffaloes').findOne({ _id: legacyId });
    expect(afterRun1?.sellerReportedMl).toBe(0);
    expect(afterRun1?.deliveryDate).toBeNull();
    expect(afterRun1?.status).toBe('milk_giving');
    expect(afterRun1?.state).toBe('active');
    expect(afterRun1?.stateDate).toBeNull();
    expect(afterRun1?.motherId).toBeNull();
    expect(await BuffaloStatusHistoryModel.countDocuments({ buffaloId: legacyId })).toBe(1);

    // Second run is a clean no-op
    const run2 = await migratePhase5Buffaloes();
    expect(run2.buffaloesBackfilled).toBe(0);
    expect(run2.statusHistoryCreated).toBe(0);
    expect(await BuffaloStatusHistoryModel.countDocuments({ buffaloId: legacyId })).toBe(1);
  });
});
