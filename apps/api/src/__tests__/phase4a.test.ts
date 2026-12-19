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
import { AppSettingsModel } from '../models/AppSettings.js';
import { BillModel } from '../models/Bill.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { BuffaloProductionModel } from '../models/BuffaloProduction.js';
import { BuffaloWorkerSalaryModel } from '../models/BuffaloWorkerSalary.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { FarmerPaymentModel } from '../models/FarmerPayment.js';
import { FarmerSupplyModel } from '../models/FarmerSupply.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { NotificationModel } from '../models/Notification.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { WorkerPaymentModel } from '../models/WorkerPayment.js';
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
    AppSettingsModel.deleteMany({}),
    MilkPriceModel.deleteMany({}),
    CustomerMilkEntryModel.deleteMany({}),
    BillModel.deleteMany({}),
    CustomerPaymentModel.deleteMany({}),
    CustomerLedgerModel.deleteMany({}),
    FarmerSupplyModel.deleteMany({}),
    FarmerPaymentModel.deleteMany({}),
    WorkerPaymentModel.deleteMany({}),
    BuffaloModel.deleteMany({}),
    BuffaloProductionModel.deleteMany({}),
    BuffaloWorkerSalaryModel.deleteMany({}),
    FinancialAuditLogModel.deleteMany({}),
    NotificationModel.deleteMany({}),
  ]);
}

async function createAccount(params: { name: string; phone: string; role: UserRole }) {
  const passwordHash = await hashPassword(DEFAULT_PW);
  return UserModel.create({
    name: params.name,
    phone: params.phone,
    role: params.role,
    isActive: true,
    mustChangePassword: false,
    preferredLanguage: 'en',
    tokenVersion: 0,
    passwordHash,
  });
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  phone: string,
): Promise<string> {
  const res = await request(app).post('/auth/login').send({ phone, password: DEFAULT_PW });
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

describe('Phase 4A — Farmers, Delivery Person & Buffalo Worker API', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([
      UserModel.syncIndexes(),
      AppSettingsModel.syncIndexes(),
      CustomerMilkEntryModel.syncIndexes(),
      FarmerSupplyModel.syncIndexes(),
      FarmerPaymentModel.syncIndexes(),
      WorkerPaymentModel.syncIndexes(),
      BuffaloModel.syncIndexes(),
      BuffaloProductionModel.syncIndexes(),
      BuffaloWorkerSalaryModel.syncIndexes(),
    ]);
  });

  afterAll(async () => {
    await clearDb();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await clearDb();
  });

  // ---------------------------------------------------------------------------
  // 1. Farmer supply & payments
  // ---------------------------------------------------------------------------
  it('enforces farmer supply duplicate, future date, reading bounds, amount math, edit/delete rules, and payment totals', async () => {
    const admin = await createAccount({ name: 'Admin', phone: '+919700000001', role: 'admin' });
    const farmer = await createAccount({ name: 'Narayana', phone: '+919700000002', role: 'farmer' });
    const otherFarmer = await createAccount({ name: 'Raju', phone: '+919700000003', role: 'farmer' });

    const adminToken = await loginAs(TEST_APP, admin.phone);
    const farmerToken = await loginAs(TEST_APP, farmer.phone);
    const otherFarmerToken = await loginAs(TEST_APP, otherFarmer.phone);

    const today = getIstDate();
    const thisMonth = getIstMonth();
    const prevMonth = shiftMonth(thisMonth, -1);
    const prevMonthDate = `${prevMonth}-15`;
    const tomorrow = addDaysIst(today, 1);

    // Valid supply accepts unrestricted thermometer/lactometer numeric readings (e.g. 25°C, 22 CLR)
    const customReading = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: addDaysIst(today, -2),
        session: 'morning',
        quantityMl: 1000,
        thermometer: 25,
        lactometer: 22,
        pricePaisePerLitre: 6000,
      });
    expect(customReading.status).toBe(201);
    expect(customReading.body.entry.thermometer).toBe(25);
    expect(customReading.body.entry.lactometer).toBe(22);
    // Clean up so month totals & notification counts below remain exact
    await Promise.all([
      FarmerSupplyModel.findByIdAndDelete(customReading.body.entry.id).exec(),
      NotificationModel.deleteMany({ userId: farmer._id }).exec(),
    ]);

    // Non-numeric readings are still rejected by schema validation
    const badReading = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: today,
        session: 'morning',
        quantityMl: 10000,
        thermometer: 'hot',
        lactometer: 28,
        pricePaisePerLitre: 5800,
      });
    expect(badReading.status).toBe(400);

    // Future date blocked
    const futureRes = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: tomorrow,
        session: 'morning',
        quantityMl: 10000,
        thermometer: 37.2,
        lactometer: 28,
        pricePaisePerLitre: 5800,
      });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_FORBIDDEN');

    // Valid supply for today morning: 12.5 L * ₹58 = ₹725 (72500 paise)
    const add1 = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: today,
        session: 'morning',
        quantityMl: 12500,
        thermometer: 37.2,
        lactometer: 28,
        pricePaisePerLitre: 5800,
      });
    expect(add1.status).toBe(201);
    expect(add1.body.entry.amountPaise).toBe(72500);
    const supplyId = add1.body.entry.id as string;

    // Duplicate (farmer, date, session) blocked
    const dup = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: today,
        session: 'morning',
        quantityMl: 5000,
        thermometer: 37,
        lactometer: 28,
        pricePaisePerLitre: 5800,
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_SUPPLY_ENTRY');

    // Farmer notified on supply create
    expect(
      await NotificationModel.countDocuments({ userId: farmer._id, type: 'farmer_supply_recorded' }),
    ).toBe(1);

    // Previous month supply: 10 L * ₹55 = ₹550 (55000 paise)
    const prevAdd = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: prevMonthDate,
        session: 'evening',
        quantityMl: 10000,
        thermometer: 36.8,
        lactometer: 29,
        pricePaisePerLitre: 5500,
      });
    expect(prevAdd.status).toBe(201);
    expect(prevAdd.body.entry.amountPaise).toBe(55000);

    // Edit recomputes amount & sends NO notification: 15 L * ₹60 = ₹900 (90000 paise)
    const editRes = await request(TEST_APP)
      .patch(`/admin/farmer-supply/${supplyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantityMl: 15000, pricePaisePerLitre: 6000 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.entry.amountPaise).toBe(90000);
    expect(
      await NotificationModel.countDocuments({ userId: farmer._id, type: 'farmer_supply_recorded' }),
    ).toBe(2);

    // Partial payment for this month: ₹400 (40000 paise)
    const pay1 = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        month: thisMonth,
        amountPaise: 40000,
        paidOn: today,
        method: 'upi',
        reference: 'FARM-UTR-1',
      });
    expect(pay1.status).toBe(201);
    const payId = pay1.body.payment.id as string;
    expect(
      await NotificationModel.countDocuments({ userId: farmer._id, type: 'farmer_payment_recorded' }),
    ).toBe(1);

    // Check farmer payments across ALL months (earned 900 + 550 = 1450, paid 400, remaining 1050)
    const allPay = await request(TEST_APP)
      .get(`/farmers/${farmer._id.toString()}/payments`)
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(allPay.status).toBe(200);
    expect(allPay.body.totals).toEqual({
      earnedPaise: 145000,
      paidPaise: 40000,
      remainingPaise: 105000,
    });
    expect(allPay.body.monthSummaries).toHaveLength(2);

    // Edit payment -> updates totals + writes audit log, NO extra notification
    const editPay = await request(TEST_APP)
      .patch(`/admin/farmer-payments/${payId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountPaise: 60000 });
    expect(editPay.status).toBe(200);
    expect(
      await NotificationModel.countDocuments({ userId: farmer._id, type: 'farmer_payment_recorded' }),
    ).toBe(1);

    const detail = await request(TEST_APP)
      .get(`/admin/farmers/${farmer._id.toString()}/detail?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.summary).toEqual({
      totalMl: 15000,
      earnedPaise: 90000,
      paidPaise: 60000,
      remainingPaise: 30000,
    });

    // Delete payment -> audit log recorded, month totals updated back to remaining=90000, NO extra notification
    const delPay = await request(TEST_APP)
      .delete(`/admin/farmer-payments/${payId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delPay.status).toBe(200);
    expect(await FinancialAuditLogModel.countDocuments({ entityType: 'farmer_payment' })).toBe(3);

    const detailAfterDelete = await request(TEST_APP)
      .get(`/admin/farmers/${farmer._id.toString()}/detail?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailAfterDelete.status).toBe(200);
    expect(detailAfterDelete.body.summary).toEqual({
      totalMl: 15000,
      earnedPaise: 90000,
      paidPaise: 0,
      remainingPaise: 90000,
    });

    // Rounding rule: 1250 ml * 5750 paise/L / 1000 = 7187.5 -> 7188 paise (round to nearest paisa)
    const roundRes = await request(TEST_APP)
      .post(`/admin/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: today,
        session: 'evening',
        quantityMl: 1250,
        thermometer: 37.0,
        lactometer: 28,
        pricePaisePerLitre: 5750,
      });
    expect(roundRes.status).toBe(201);
    expect(roundRes.body.entry.amountPaise).toBe(7188);

    // Ownership: other farmer cannot view Narayana's supply or payments
    const stealSupply = await request(TEST_APP)
      .get(`/farmers/${farmer._id.toString()}/supply`)
      .set('Authorization', `Bearer ${otherFarmerToken}`);
    expect(stealSupply.status).toBe(403);
    const stealPay = await request(TEST_APP)
      .get(`/farmers/${farmer._id.toString()}/payments`)
      .set('Authorization', `Bearer ${otherFarmerToken}`);
    expect(stealPay.status).toBe(403);
  });

  // ---------------------------------------------------------------------------
  // 2. Delivery person: today-only, offline retry safety, read-only bills, payments
  // ---------------------------------------------------------------------------
  it('handles delivery today-only, expired offline queue, idempotent offline retry, read-only bills, and worker payments', async () => {
    const admin = await createAccount({ name: 'Admin', phone: '+919700000010', role: 'admin' });
    const delivery = await createAccount({ name: 'Ravi', phone: '+919700000011', role: 'delivery' });
    const customer = await createAccount({ name: 'Lakshmi', phone: '+919700000012', role: 'customer' });
    const otherWorker = await createAccount({ name: 'Other', phone: '+919700000013', role: 'delivery' });

    const adminToken = await loginAs(TEST_APP, admin.phone);
    const deliveryToken = await loginAs(TEST_APP, delivery.phone);
    const otherWorkerToken = await loginAs(TEST_APP, otherWorker.phone);

    const today = getIstDate();
    const thisMonth = getIstMonth();
    const yesterday = addDaysIst(today, -1);

    // Stale queued offline entry from yesterday rejected
    const expiredRes = await request(TEST_APP)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: customer._id.toString(),
        session: 'morning',
        quantityMl: 1000,
        clientRequestId: 'offline-req-expired-1',
        queuedDateIst: yesterday,
      });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe('DATE_EXPIRED');

    // Valid delivery entry with clientRequestId
    const first = await request(TEST_APP)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: customer._id.toString(),
        session: 'morning',
        quantityMl: 1000,
        clientRequestId: 'offline-req-uuid-1234',
        queuedDateIst: today,
      });
    expect(first.status).toBe(201);
    expect(first.body.deduplicated).toBe(false);
    expect(first.body.entry.date).toBe(today);

    // Offline retry: SAME clientRequestId sent again -> returns 200 with existing entry, NO duplicate!
    const retry = await request(TEST_APP)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: customer._id.toString(),
        session: 'morning',
        quantityMl: 1000,
        clientRequestId: 'offline-req-uuid-1234',
        queuedDateIst: today,
      });
    expect(retry.status).toBe(200);
    expect(retry.body.deduplicated).toBe(true);
    expect(retry.body.entry.id).toBe(first.body.entry.id);
    expect(await CustomerMilkEntryModel.countDocuments({ customerId: customer._id })).toBe(1);
    expect(await NotificationModel.countDocuments({ userId: customer._id, type: 'milk_entry' })).toBe(1);

    // Different submission for same (customer, today, morning) -> 409 duplicate
    const dup = await request(TEST_APP)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: customer._id.toString(),
        session: 'morning',
        quantityMl: 500,
        clientRequestId: 'offline-req-different-9',
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_MILK_ENTRY');

    // Delivery CANNOT edit or delete milk entry
    const patchAttempt = await request(TEST_APP)
      .patch(`/milk-entries/${first.body.entry.id}`)
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({ quantityMl: 2000 });
    expect(patchAttempt.status).toBe(403);
    const delAttempt = await request(TEST_APP)
      .delete(`/milk-entries/${first.body.entry.id}`)
      .set('Authorization', `Bearer ${deliveryToken}`);
    expect(delAttempt.status).toBe(403);

    // Read-only customer bills overview
    await request(TEST_APP)
      .put('/settings/milk-price')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: thisMonth, pricePaisePerLitre: 7000 });
    await request(TEST_APP)
      .post(`/customers/${customer._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: thisMonth });

    // Delivery CANNOT add entry for a deactivated customer
    const inactiveCust = await UserModel.create({
      name: 'Inactive Customer',
      phone: '+919700000019',
      role: 'customer',
      isActive: false,
      passwordHash: await hashPassword(DEFAULT_PW),
    });
    const inactiveAdd = await request(TEST_APP)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: inactiveCust._id.toString(),
        session: 'morning',
        quantityMl: 1000,
      });
    expect(inactiveAdd.status).toBe(404);

    // Searchable & paginated delivery overview (default limit=30)
    const overview = await request(TEST_APP)
      .get(`/delivery/customers-overview?month=${thisMonth}&q=Lakshmi`)
      .set('Authorization', `Bearer ${deliveryToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.limit).toBe(30);
    expect(overview.body.page).toBe(1);
    expect(overview.body.total).toBe(1);
    expect(overview.body.todayDeliveredCount).toBe(1);
    expect(overview.body.customers[0].todayMorningMl).toBe(1000);
    expect(overview.body.customers[0].billFinalAmountPaise).toBe(7000);
    expect(overview.body.customers[0].paymentStatus).toBe('unpaid');

    // Phone search works too
    const phoneSearch = await request(TEST_APP)
      .get(`/delivery/customers-overview?month=${thisMonth}&q=9700000012&page=1&limit=10`)
      .set('Authorization', `Bearer ${deliveryToken}`);
    expect(phoneSearch.status).toBe(200);
    expect(phoneSearch.body.total).toBe(1);
    expect(phoneSearch.body.customers[0].name).toBe('Lakshmi');

    // Admin records delivery person payment -> notifies worker + audit log
    const wp = await request(TEST_APP)
      .post(`/admin/workers/${delivery._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        month: thisMonth,
        amountPaise: 150000,
        paidOn: today,
        method: 'cash',
      });
    expect(wp.status).toBe(201);
    expect(wp.body.payment.kind).toBe('delivery');
    expect(
      await NotificationModel.countDocuments({ userId: delivery._id, type: 'worker_payment_recorded' }),
    ).toBe(1);

    // Delivery views own payments; cannot view another worker's payments
    const ownPay = await request(TEST_APP)
      .get(`/workers/${delivery._id.toString()}/payments?month=${thisMonth}`)
      .set('Authorization', `Bearer ${deliveryToken}`);
    expect(ownPay.status).toBe(200);
    expect(ownPay.body.totalPaidPaise).toBe(150000);

    const stealPay = await request(TEST_APP)
      .get(`/workers/${delivery._id.toString()}/payments`)
      .set('Authorization', `Bearer ${otherWorkerToken}`);
    expect(stealPay.status).toBe(403);

    // Admin detail endpoint returns entries + payments + totals
    const detail = await request(TEST_APP)
      .get(`/admin/delivery/${delivery._id.toString()}/detail?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.summary).toEqual({
      entriesCount: 1,
      totalMl: 1000,
      paidThisMonthPaise: 150000,
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Buffalo worker & cross-role isolation
  // ---------------------------------------------------------------------------
  it('enforces buffalo worker active-only list, today-only production, next-month salary, and cross-role isolation', async () => {
    const admin = await createAccount({ name: 'Admin', phone: '+919700000020', role: 'admin' });
    const buffaloWorker = await createAccount({ name: 'Suresh', phone: '+919700000021', role: 'buffalo' });
    const farmer = await createAccount({ name: 'Farmer', phone: '+919700000022', role: 'farmer' });
    const delivery = await createAccount({ name: 'Delivery', phone: '+919700000023', role: 'delivery' });

    const adminToken = await loginAs(TEST_APP, admin.phone);
    const buffaloToken = await loginAs(TEST_APP, buffaloWorker.phone);
    const farmerToken = await loginAs(TEST_APP, farmer.phone);
    const deliveryToken = await loginAs(TEST_APP, delivery.phone);

    const today = getIstDate();
    const thisMonth = getIstMonth();
    const nextMonth = shiftMonth(thisMonth, 1);
    const yesterday = addDaysIst(today, -1);

    // Seed initial salary for current month (₹12,000)
    await BuffaloWorkerSalaryModel.create({
      workerId: buffaloWorker._id,
      monthlySalaryPaise: 1200000,
      effectiveFromMonth: thisMonth,
      setBy: admin._id,
      setAt: new Date(),
    });

    // Seed 1 active and 1 sold buffalo
    const activeBuf = await BuffaloModel.create({
      name: 'Godavari',
      breed: 'Murrah',
      sellerReportedMl: 8000,
      status: 'milk_giving',
      state: 'active',
      createdBy: admin._id,
    });
    const soldBuf = await BuffaloModel.create({
      name: 'SoldOne',
      breed: 'Murrah',
      sellerReportedMl: 6000,
      status: 'dry',
      state: 'sold',
      createdBy: admin._id,
    });

    // Buffalo worker ONLY sees active buffaloes even when requesting ?state=sold
    const listRes = await request(TEST_APP)
      .get('/buffaloes?state=sold')
      .set('Authorization', `Bearer ${buffaloToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.buffaloes).toHaveLength(1);
    expect(listRes.body.buffaloes[0].name).toBe('Godavari');

    // Past date blocked for buffalo worker
    const pastProd = await request(TEST_APP)
      .post(`/buffaloes/${activeBuf._id.toString()}/production`)
      .set('Authorization', `Bearer ${buffaloToken}`)
      .send({ date: yesterday, session: 'morning', quantityMl: 4000 });
    expect(pastProd.status).toBe(403);
    expect(pastProd.body.error.code).toBe('TODAY_ONLY');

    // Cannot log production for sold buffalo
    const soldProd = await request(TEST_APP)
      .post(`/buffaloes/${soldBuf._id.toString()}/production`)
      .set('Authorization', `Bearer ${buffaloToken}`)
      .send({ session: 'morning', quantityMl: 3000 });
    expect(soldProd.status).toBe(400);

    // Valid today morning production
    const prod1 = await request(TEST_APP)
      .post(`/buffaloes/${activeBuf._id.toString()}/production`)
      .set('Authorization', `Bearer ${buffaloToken}`)
      .send({ session: 'morning', quantityMl: 4500 });
    expect(prod1.status).toBe(201);

    // Duplicate blocked
    const prodDup = await request(TEST_APP)
      .post(`/buffaloes/${activeBuf._id.toString()}/production`)
      .set('Authorization', `Bearer ${buffaloToken}`)
      .send({ session: 'morning', quantityMl: 3000 });
    expect(prodDup.status).toBe(409);

    // Admin updates salary -> applies from NEXT month only
    const salRes = await request(TEST_APP)
      .post(`/admin/buffalo-workers/${buffaloWorker._id.toString()}/salary`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ monthlySalaryPaise: 1500000 });
    expect(salRes.status).toBe(200);
    expect(salRes.body.salary.effectiveFromMonth).toBe(nextMonth);

    // Partial payment for this month (₹5,000) -> remaining is ₹7,000 (based on this month's ₹12,000 salary)
    const pay = await request(TEST_APP)
      .post(`/admin/workers/${buffaloWorker._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        month: thisMonth,
        amountPaise: 500000,
        paidOn: today,
        method: 'bank',
      });
    expect(pay.status).toBe(201);
    expect(pay.body.payment.kind).toBe('buffalo_salary');

    const summary = await request(TEST_APP)
      .get(`/buffalo-workers/${buffaloWorker._id.toString()}/summary?month=${thisMonth}`)
      .set('Authorization', `Bearer ${buffaloToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.entriesCount).toBe(1);
    expect(summary.body.totalMl).toBe(4500);
    expect(summary.body.monthlySalaryPaise).toBe(1200000);
    expect(summary.body.paidPaise).toBe(500000);
    expect(summary.body.remainingPaise).toBe(700000);

    // Next month summary picks up the new ₹15,000 salary
    const nextSummary = await request(TEST_APP)
      .get(`/buffalo-workers/${buffaloWorker._id.toString()}/summary?month=${nextMonth}`)
      .set('Authorization', `Bearer ${buffaloToken}`);
    expect(nextSummary.body.monthlySalaryPaise).toBe(1500000);

    // Admin Overview counts activeBuffaloes = 1 (excludes sold)
    const adminOverview = await request(TEST_APP)
      .get(`/admin/overview?month=${thisMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOverview.status).toBe(200);
    expect(adminOverview.body.counts.activeBuffaloes).toBe(1);

    // Cross-role permission checks
    expect(
      (await request(TEST_APP).get('/buffaloes').set('Authorization', `Bearer ${farmerToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get('/buffaloes').set('Authorization', `Bearer ${deliveryToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get('/delivery/customers-overview').set('Authorization', `Bearer ${buffaloToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get('/delivery/customers-overview').set('Authorization', `Bearer ${farmerToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get(`/farmers/${farmer._id.toString()}/supply`).set('Authorization', `Bearer ${buffaloToken}`)).status,
    ).toBe(403);
    expect(
      (await request(TEST_APP).get(`/farmers/${farmer._id.toString()}/supply`).set('Authorization', `Bearer ${deliveryToken}`)).status,
    ).toBe(403);
  });
});
