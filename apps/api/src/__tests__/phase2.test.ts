import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  computeMilkAmountPaise,
  formatLitres,
  getIstDate,
  getIstMonth,
  shiftMonth,
  type UserRole,
} from '@raithupaladairy/shared';
import { createApp } from '../app.js';
import { BillModel } from '../models/Bill.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import {
  computeBillAmounts,
  computeLedgerSummary,
  computePaymentStatus,
} from '../services/billingService.js';
import { buildBillPdfFilename } from '../services/pdfService.js';
import { hashPassword } from '../utils/auth.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertSafeTestMongoUri(uri: string): string {
  const parsed = new URL(uri);
  if (parsed.protocol !== 'mongodb:') {
    throw new Error(`Forbidden test DB protocol: ${parsed.protocol}`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Forbidden non-local test DB host: ${parsed.hostname}`);
  }
  const dbName = parsed.pathname.replace(/^\//, '').split('/')[0] ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Test DB name must end with "_test", got "${dbName}"`);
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
    MilkPriceModel.deleteMany({}),
    CustomerMilkEntryModel.deleteMany({}),
    BillModel.deleteMany({}),
    CustomerPaymentModel.deleteMany({}),
    CustomerLedgerModel.deleteMany({}),
    FinancialAuditLogModel.deleteMany({}),
  ]);
}

async function createAndLogin(
  app: ReturnType<typeof createApp>,
  params: { name: string; phone: string; role: UserRole; isActive?: boolean },
) {
  const password = 'Password123!';
  const user = await UserModel.create({
    name: params.name,
    phone: params.phone,
    passwordHash: await hashPassword(password),
    role: params.role,
    isActive: params.isActive ?? true,
    mustChangePassword: false,
    preferredLanguage: 'en',
    tokenVersion: 0,
  });

  if (params.isActive === false) {
    return { user, token: '' };
  }

  const res = await request(app).post('/auth/login').send({ phone: params.phone, password });
  expect(res.status).toBe(200);
  return { user, token: res.body.accessToken as string };
}

function daysAgoIst(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return getIstDate(d);
}

function daysAheadIst(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return getIstDate(d);
}

describe('Phase 2 Stage A — Unit Tests (money, litres, ledger, bill math)', () => {
  it('formats millilitres into dairy fractions accurately', () => {
    expect(formatLitres(250)).toBe('¼ L');
    expect(formatLitres(500)).toBe('½ L');
    expect(formatLitres(750)).toBe('¾ L');
    expect(formatLitres(1000)).toBe('1 L');
    expect(formatLitres(1500)).toBe('1½ L');
    expect(formatLitres(2250)).toBe('2¼ L');
    expect(formatLitres(0)).toBe('0 L');
    expect(formatLitres(600)).toBe('0.6 L');
  });

  it('computes integer paise charges without floating-point drift', () => {
    expect(computeMilkAmountPaise(1000, 7200)).toBe(7200);
    expect(computeMilkAmountPaise(500, 7200)).toBe(3600);
    expect(computeMilkAmountPaise(250, 7200)).toBe(1800);
    expect(computeMilkAmountPaise(1500, 7350)).toBe(11025);
  });

  it('computes ledger summary, carried due/advance, and payment status', () => {
    const dueLedger = computeLedgerSummary([
      { type: 'charge', amountPaise: 100000 },
      { type: 'credit', amountPaise: 60000 },
    ]);
    expect(dueLedger.balancePaise).toBe(40000);
    expect(dueLedger.duePaise).toBe(40000);
    expect(dueLedger.advancePaise).toBe(0);

    const advLedger = computeLedgerSummary([
      { type: 'charge', amountPaise: 100000 },
      { type: 'credit', amountPaise: 130000 },
    ]);
    expect(advLedger.balancePaise).toBe(-30000);
    expect(advLedger.duePaise).toBe(0);
    expect(advLedger.advancePaise).toBe(30000);

    const billWithDue = computeBillAmounts({
      totalMl: 10000,
      pricePaisePerLitre: 7000,
      carriedBalancePaise: 40000,
    });
    expect(billWithDue).toEqual({
      milkChargesPaise: 70000,
      previousDuePaise: 40000,
      advanceAppliedPaise: 0,
      finalAmountPaise: 110000,
    });

    const billWithAdv = computeBillAmounts({
      totalMl: 10000,
      pricePaisePerLitre: 7000,
      carriedBalancePaise: -30000,
    });
    expect(billWithAdv).toEqual({
      milkChargesPaise: 70000,
      previousDuePaise: 0,
      advanceAppliedPaise: 30000,
      finalAmountPaise: 40000,
    });

    expect(computePaymentStatus(100000, 0)).toBe('unpaid');
    expect(computePaymentStatus(100000, 50000)).toBe('partially_paid');
    expect(computePaymentStatus(100000, 100000)).toBe('paid');
    expect(computePaymentStatus(100000, 120000)).toBe('paid');
    expect(computePaymentStatus(-10000, 0)).toBe('paid');
  });

  it('builds safe PDF filenames preserving Telugu names', () => {
    const en = buildBillPdfFilename('Srinivas Rao', '2026-12');
    expect(en.filename).toBe('SrinivasRao-December-2026.pdf');
    expect(en.asciiFallback).toBe('SrinivasRao-December-2026.pdf');

    const te = buildBillPdfFilename('శ్రీనివాస్ రావు', '2026-12');
    expect(te.filename).toBe('శ్రీనివాస్రావు-December-2026.pdf');
    expect(te.asciiFallback).toBe('Customer-December-2026.pdf');
  });

  it('computes IST month boundaries with zero UTC off-by-one shift', () => {
    // 2026-11-30 23:30 IST = 2026-11-30T18:00:00.000Z
    const novEnd = new Date('2026-11-30T18:00:00.000Z');
    expect(getIstDate(novEnd)).toBe('2026-11-30');
    expect(getIstMonth(novEnd)).toBe('2026-11');

    // 2026-12-01 00:30 IST = 2026-11-30T19:00:00.000Z
    const decStart = new Date('2026-11-30T19:00:00.000Z');
    expect(getIstDate(decStart)).toBe('2026-12-01');
    expect(getIstMonth(decStart)).toBe('2026-12');
  });
});

describe('Phase 2 Stage A — API Integration Tests', () => {
  const app = createApp({
    rateLimit: { loginMax: 100, registerMax: 100, refreshMax: 100, overallMax: 500, windowMs: 60_000 },
    disableRequestLogging: true,
    trustProxy: 1,
  });

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      UserModel.syncIndexes(),
      MilkPriceModel.syncIndexes(),
      CustomerMilkEntryModel.syncIndexes(),
      BillModel.syncIndexes(),
      CustomerPaymentModel.syncIndexes(),
      CustomerLedgerModel.syncIndexes(),
      FinancialAuditLogModel.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    await mongoose.disconnect();
  });

  it('enforces multi-day transaction rollback, duplicate protection, future date block, edit tracking, and trace-free delete', async () => {
    const { user: admin, token: adminToken } = await createAndLogin(app, {
      name: 'Admin Rao',
      phone: '+919848100001',
      role: 'admin',
    });
    const { user: cust } = await createAndLogin(app, {
      name: 'Lakshmi',
      phone: '+919848100002',
      role: 'customer',
    });
    const { token: deliveryToken } = await createAndLogin(app, {
      name: 'Ravi Delivery',
      phone: '+919848100003',
      role: 'delivery',
    });

    await MilkPriceModel.create({
      month: getIstMonth(),
      pricePaisePerLitre: 7200,
      setBy: admin._id,
      setAt: new Date(),
    });

    // Future date rejected for admin
    const futureRes = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 1000, dates: [daysAheadIst(2)] });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_FORBIDDEN');

    const d1 = daysAgoIst(2);
    const d2 = daysAgoIst(1);
    const today = getIstDate();

    // Seed d1 morning first
    const first = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 1000, dates: [d1] });
    expect(first.status).toBe(201);
    expect(first.body.createdCount).toBe(1);

    // Multi-day bulk with 1 conflicting date (d1) must save NONE (d2 & today must NOT be saved)
    const conflict = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 500, dates: [d1, d2, today] });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('DUPLICATE_MILK_ENTRY');
    expect(conflict.body.error.conflictingDates).toEqual([d1]);

    const countAfterRollback = await CustomerMilkEntryModel.countDocuments({ customerId: cust._id });
    expect(countAfterRollback).toBe(1);

    // Delivery adds today's evening (ignores any client-supplied date)
    const delivOk = await request(app)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({ customerId: cust._id.toString(), session: 'evening', quantityMl: 500 });
    expect(delivOk.status).toBe(201);
    expect(delivOk.body.entry.date).toBe(today);
    expect(delivOk.body.entry.addedBy.name).toBe('Ravi Delivery');

    // Duplicate delivery returns friendly message
    const delivDup = await request(app)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({ customerId: cust._id.toString(), session: 'evening', quantityMl: 500 });
    expect(delivDup.status).toBe(409);
    expect(delivDup.body.error.message).toBe('Evening milk is already recorded for this customer today.');

    // Delivery cannot edit or delete
    const entryId = delivOk.body.entry.id as string;
    expect(
      (
        await request(app)
          .patch(`/milk-entries/${entryId}`)
          .set('Authorization', `Bearer ${deliveryToken}`)
          .send({ quantityMl: 750 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/milk-entries/${entryId}`)
          .set('Authorization', `Bearer ${deliveryToken}`)
      ).status,
    ).toBe(403);

    // Admin edits entry (tracks editedBy)
    const edited = await request(app)
      .patch(`/milk-entries/${entryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantityMl: 750 });
    expect(edited.status).toBe(200);
    expect(edited.body.entry.quantityMl).toBe(750);
    expect(edited.body.entry.editedBy.name).toBe('Admin Rao');

    // Admin permanently deletes entry with NO financial_audit_logs trace
    const deleted = await request(app)
      .delete(`/milk-entries/${entryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);
    expect(await CustomerMilkEntryModel.findById(entryId)).toBeNull();
    expect(await FinancialAuditLogModel.countDocuments({})).toBe(0);
  });

  it('handles 3-month ledger carry-forward, partial payments, overpayment/advance, price snapshot, and regeneration warning', async () => {
    const { user: admin, token: adminToken } = await createAndLogin(app, {
      name: 'Admin',
      phone: '+919848200001',
      role: 'admin',
    });
    const { user: cust, token: custToken } = await createAndLogin(app, {
      name: 'Srinivas',
      phone: '+919848200002',
      role: 'customer',
    });

    const m3 = getIstMonth();
    const m2 = shiftMonth(m3, -1);
    const m1 = shiftMonth(m3, -2);

    // Distinct historical milk prices
    await MilkPriceModel.insertMany([
      { month: m1, pricePaisePerLitre: 6000, setBy: admin._id, setAt: new Date() },
      { month: m2, pricePaisePerLitre: 7000, setBy: admin._id, setAt: new Date() },
      { month: m3, pricePaisePerLitre: 7200, setBy: admin._id, setAt: new Date() },
    ]);

    // Month 1: 10 L @ ₹60 = ₹600
    await CustomerMilkEntryModel.create({
      customerId: cust._id,
      date: `${m1}-05`,
      month: m1,
      session: 'morning',
      quantityMl: 10_000,
      createdBy: admin._id,
    });
    const bill1Res = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: m1 });
    expect(bill1Res.status).toBe(201);
    expect(bill1Res.body.bill.milkChargesPaise).toBe(60000);
    expect(bill1Res.body.bill.finalAmountPaise).toBe(60000);
    expect(bill1Res.body.bill.paymentStatus).toBe('unpaid');

    // Idempotent second generate returns 200 created: false
    const bill1Dup = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: m1 });
    expect(bill1Dup.status).toBe(200);
    expect(bill1Dup.body.created).toBe(false);

    // Payment blocked before bill exists (for m2)
    const earlyPay = await request(app)
      .post(`/customers/${cust._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ billMonth: m2, amountPaise: 10000, paidOn: `${m2}-10`, method: 'cash' });
    expect(earlyPay.status).toBe(400);
    expect(earlyPay.body.error.code).toBe('BILL_REQUIRED');

    // Partial payment ₹400 on m1 → ₹200 due carried to m2
    const pay1 = await request(app)
      .post(`/customers/${cust._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ billMonth: m1, amountPaise: 40000, paidOn: `${m1}-20`, method: 'upi', reference: 'UTR1' });
    expect(pay1.status).toBe(201);
    expect(pay1.body.ledger.balancePaise).toBe(20000);

    // Month 2: 10 L @ ₹70 = ₹700 + ₹200 due = ₹900
    await CustomerMilkEntryModel.create({
      customerId: cust._id,
      date: `${m2}-05`,
      month: m2,
      session: 'morning',
      quantityMl: 10_000,
      createdBy: admin._id,
    });
    const bill2Res = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: m2 });
    expect(bill2Res.status).toBe(201);
    expect(bill2Res.body.bill.previousDuePaise).toBe(20000);
    expect(bill2Res.body.bill.finalAmountPaise).toBe(90000);

    // Overpay m2 by ₹300 (pay ₹1,200) → advance of ₹300
    const pay2 = await request(app)
      .post(`/customers/${cust._id.toString()}/payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ billMonth: m2, amountPaise: 120000, paidOn: `${m2}-25`, method: 'cash' });
    expect(pay2.status).toBe(201);
    expect(pay2.body.ledger.balancePaise).toBe(-30000);
    expect(pay2.body.ledger.advancePaise).toBe(30000);

    // Receipt check: admin has canDownload=true, customer has canDownload=false
    const receiptId = pay2.body.payment.id as string;
    const adminReceipt = await request(app)
      .get(`/customer-payments/${receiptId}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminReceipt.status).toBe(200);
    expect(adminReceipt.body.receipt.canDownload).toBe(true);
    expect(adminReceipt.body.receipt.advancePaise).toBe(30000);
    expect(adminReceipt.body.receipt.totalPaidSoFarPaise).toBe(160000);

    const custReceipt = await request(app)
      .get(`/customer-payments/${receiptId}/receipt`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(custReceipt.status).toBe(200);
    expect(custReceipt.body.receipt.canDownload).toBe(false);

    // Month 3: 10 L @ ₹72 = ₹720 - ₹300 advance = ₹420
    await CustomerMilkEntryModel.create({
      customerId: cust._id,
      date: `${m3}-01`,
      month: m3,
      session: 'morning',
      quantityMl: 10_000,
      createdBy: admin._id,
    });
    const bill3Res = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: m3 });
    expect(bill3Res.status).toBe(201);
    expect(bill3Res.body.bill.milkChargesPaise).toBe(72000);
    expect(bill3Res.body.bill.advanceAppliedPaise).toBe(30000);
    expect(bill3Res.body.bill.finalAmountPaise).toBe(42000);

    // Price snapshot immutability: changing current month price does NOT alter issued bill3
    await request(app)
      .put('/settings/milk-price')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ pricePaisePerLitre: 8000 });
    const bill3Get = await request(app)
      .get(`/customers/${cust._id.toString()}/bills?month=${m3}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(bill3Get.body.bill.priceSnapshotPaise).toBe(7200);
    expect(bill3Get.body.bill.finalAmountPaise).toBe(42000);

    // Regenerating m1 after adding +2 L warns that m2 and m3 are affected, preserves payments
    await CustomerMilkEntryModel.create({
      customerId: cust._id,
      date: `${m1}-10`,
      month: m1,
      session: 'morning',
      quantityMl: 2_000,
      createdBy: admin._id,
    });
    const regen = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/${m1}/regenerate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(regen.status).toBe(200);
    expect(regen.body.bill.milkChargesPaise).toBe(72000); // 12 L * ₹60
    expect(regen.body.bill.paidForMonthPaise).toBe(40000); // preserved!
    expect(regen.body.affectedLaterMonths).toEqual([m2, m3]);

    // Edit & delete payment adjusts/reverses ledger & writes financial_audit_logs
    const editPay = await request(app)
      .patch(`/customer-payments/${pay1.body.payment.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountPaise: 50000 });
    expect(editPay.status).toBe(200);
    expect(editPay.body.ledger.balancePaise).toBe(44000); // (720+700+720) - (500+1200) = 2140 - 1700 = 440

    const delPay = await request(app)
      .delete(`/customer-payments/${pay1.body.payment.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delPay.status).toBe(200);
    expect(delPay.body.ledger.balancePaise).toBe(94000); // 2140 - 1200 = 940

    const auditCount = await FinancialAuditLogModel.countDocuments({});
    expect(auditCount).toBeGreaterThanOrEqual(7); // 3 bill creates + 1 regen + 2 pay creates + 1 pay edit + 1 pay delete = 8
  });

  it('previews/generates bulk bills excluding deactivated customers and handles ownership + Telugu PDF generation', async () => {
    const { user: admin, token: adminToken } = await createAndLogin(app, {
      name: 'Admin',
      phone: '+919848300001',
      role: 'admin',
    });
    const { user: custA, token: tokenA } = await createAndLogin(app, {
      name: 'శ్రీనివాస్ రావు',
      phone: '+919848300002',
      role: 'customer',
    });
    const { user: custB, token: tokenB } = await createAndLogin(app, {
      name: 'Anitha',
      phone: '+919848300003',
      role: 'customer',
    });
    const { user: inactiveCust } = await createAndLogin(app, {
      name: 'Inactive Guy',
      phone: '+919848300004',
      role: 'customer',
      isActive: false,
    });
    const { token: deliveryToken } = await createAndLogin(app, {
      name: 'Delivery',
      phone: '+919848300005',
      role: 'delivery',
    });

    const curMonth = getIstMonth();
    const prevMonth = shiftMonth(curMonth, -1);

    await MilkPriceModel.create({
      month: prevMonth,
      pricePaisePerLitre: 7000,
      setBy: admin._id,
      setAt: new Date(),
    });

    // custA has milk entry in curMonth
    await CustomerMilkEntryModel.create({
      customerId: custA._id,
      date: getIstDate(),
      month: curMonth,
      session: 'morning',
      quantityMl: 1000,
      createdBy: admin._id,
    });
    // custB has NO milk entry in curMonth, but carried balance from prevMonth
    await CustomerLedgerModel.create({
      customerId: custB._id,
      type: 'charge',
      amountPaise: 50000,
      refType: 'bill',
      refId: new mongoose.Types.ObjectId(),
      month: prevMonth,
      note: 'Carried due',
      createdBy: admin._id,
    });
    // inactiveCust has milk entry in curMonth but must be excluded
    await CustomerMilkEntryModel.create({
      customerId: inactiveCust._id,
      date: getIstDate(),
      month: curMonth,
      session: 'morning',
      quantityMl: 2000,
      createdBy: admin._id,
    });

    const preview = await request(app)
      .get(`/admin/bills/preview?month=${curMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.eligibleCount).toBe(2);

    const bulk1 = await request(app)
      .post('/admin/bills/generate-bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: curMonth });
    expect(bulk1.status).toBe(200);
    expect(bulk1.body.createdCount).toBe(2);

    // Running bulk again skips both (idempotent)
    const bulk2 = await request(app)
      .post('/admin/bills/generate-bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: curMonth });
    expect(bulk2.status).toBe(200);
    expect(bulk2.body.createdCount).toBe(0);
    expect(bulk2.body.skippedCount).toBe(2);

    const billA = (bulk1.body.bills as { id: string; customerId: string }[]).find(
      (b) => b.customerId === custA._id.toString(),
    )!;

    // Customer A downloads own Telugu PDF bill
    const pdfRes = await request(app)
      .get(`/bills/${billA.id}/pdf`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfRes.headers['content-disposition']).toContain('filename*=UTF-8');

    // Ownership checks: Customer B cannot read Customer A's records or download A's PDF
    expect(
      (
        await request(app)
          .get(`/customers/${custA._id.toString()}/milk-entries?month=${curMonth}`)
          .set('Authorization', `Bearer ${tokenB}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/bills/${billA.id}/pdf`)
          .set('Authorization', `Bearer ${tokenB}`)
      ).status,
    ).toBe(403);

    // Delivery is read-only for bills/payments, blocked from PDF download
    expect(
      (
        await request(app)
          .get(`/customers/${custA._id.toString()}/bills?month=${curMonth}`)
          .set('Authorization', `Bearer ${deliveryToken}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/customers/${custA._id.toString()}/payments`)
          .set('Authorization', `Bearer ${deliveryToken}`)
          .send({ billMonth: curMonth, amountPaise: 5000, paidOn: getIstDate(), method: 'cash' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/bills/${billA.id}/pdf`)
          .set('Authorization', `Bearer ${deliveryToken}`)
      ).status,
    ).toBe(403);

    // Admin overview reflects today's milk & bill counts
    const overview = await request(app)
      .get(`/admin/overview?month=${curMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.todayMilk.totalMl).toBe(3000);
    expect(overview.body.todayMilk.bySize.ml1000).toBe(1);
    expect(overview.body.todayMilk.bySize.other).toBe(1);
    expect(overview.body.bills.totalCount).toBe(2);
    expect(overview.body.counts.customers).toBe(2);
    expect(overview.body.counts.workers).toBe(1);
  });

  it('supports admin past-month milk entries without altering issued bills until regenerated, keeps delivery today-only, respects IST month boundaries, and skips zero-activity customers in bulk billing', async () => {
    const { user: admin, token: adminToken } = await createAndLogin(app, {
      name: 'Admin',
      phone: '+919848400001',
      role: 'admin',
    });
    const { user: cust, token: custToken } = await createAndLogin(app, {
      name: 'Praveen',
      phone: '+919848400002',
      role: 'customer',
    });
    const { user: emptyCust, token: emptyCustToken } = await createAndLogin(app, {
      name: 'Empty Customer',
      phone: '+919848400003',
      role: 'customer',
    });
    const { token: deliveryToken } = await createAndLogin(app, {
      name: 'Delivery Boy',
      phone: '+919848400004',
      role: 'delivery',
    });

    const curMonth = getIstMonth();
    const prevMonth = shiftMonth(curMonth, -1);
    const prevDate1 = `${prevMonth}-10`;
    const prevDate2 = `${prevMonth}-15`;
    const prevLastDay = `${prevMonth}-28`;
    const curFirstDay = `${curMonth}-01`;

    await MilkPriceModel.create({
      month: prevMonth,
      pricePaisePerLitre: 7000,
      setBy: admin._id,
      setAt: new Date(),
    });

    // Admin adds entries in previous month (multi-day transaction)
    const addPrev = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 1000, dates: [prevDate1, prevLastDay] });
    expect(addPrev.status).toBe(201);
    expect(addPrev.body.createdCount).toBe(2);

    // Duplicate session on a past date is rejected
    const dupPrev = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 500, dates: [prevDate1] });
    expect(dupPrev.status).toBe(409);
    expect(dupPrev.body.error.conflictingDates).toEqual([prevDate1]);

    // Future date is still rejected
    const futureRes = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 500, dates: [daysAheadIst(1)] });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_FORBIDDEN');

    // Delivery person passing a past `date` field still writes ONLY today IST
    const delivTryPast = await request(app)
      .post('/delivery/milk-entries')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        customerId: cust._id.toString(),
        session: 'morning',
        quantityMl: 500,
        date: prevDate2,
      });
    expect(delivTryPast.status).toBe(201);
    expect(delivTryPast.body.entry.date).toBe(getIstDate());
    expect(delivTryPast.body.entry.month).toBe(curMonth);

    // Add entry on 1st of current month if not already taken (boundary isolation)
    const existingFirst = await CustomerMilkEntryModel.findOne({
      customerId: cust._id,
      date: curFirstDay,
      session: 'morning',
    }).lean();
    if (!existingFirst) {
      await request(app)
        .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ session: 'morning', quantityMl: 750, dates: [curFirstDay] });
    }

    // Generate bill for prevMonth (2 L @ ₹70 = ₹140)
    const billPrev = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: prevMonth });
    expect(billPrev.status).toBe(201);
    expect(billPrev.body.bill.totalMl).toBe(2000);
    expect(billPrev.body.bill.finalAmountPaise).toBe(14000);

    // Admin adds another past-month entry; existing bill MUST remain unchanged until regenerated
    const addMorePrev = await request(app)
      .post(`/customers/${cust._id.toString()}/milk-entries/bulk`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ session: 'morning', quantityMl: 1000, dates: [prevDate2] });
    expect(addMorePrev.status).toBe(201);

    const billBeforeRegen = await request(app)
      .get(`/customers/${cust._id.toString()}/bills?month=${prevMonth}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(billBeforeRegen.status).toBe(200);
    expect(billBeforeRegen.body.bill.totalMl).toBe(2000);
    expect(billBeforeRegen.body.bill.finalAmountPaise).toBe(14000);

    // Regenerating updates the bill to 3 L @ ₹70 = ₹210
    const regen = await request(app)
      .post(`/customers/${cust._id.toString()}/bills/${prevMonth}/regenerate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(regen.status).toBe(200);
    expect(regen.body.bill.totalMl).toBe(3000);
    expect(regen.body.bill.finalAmountPaise).toBe(21000);

    // Month boundary query isolation: prevMonth entries never leak into curMonth
    const prevList = await request(app)
      .get(`/customers/${cust._id.toString()}/milk-entries?month=${prevMonth}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(prevList.status).toBe(200);
    expect(prevList.body.entries.every((e: { month: string }) => e.month === prevMonth)).toBe(true);

    const curList = await request(app)
      .get(`/customers/${cust._id.toString()}/milk-entries?month=${curMonth}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(curList.status).toBe(200);
    expect(curList.body.entries.every((e: { month: string }) => e.month === curMonth)).toBe(true);

    // Bulk billing does NOT generate a bill for zero-entry, zero-balance customer
    const preview = await request(app)
      .get(`/admin/bills/preview?month=${curMonth}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(
      preview.body.items.some((i: { customerId: string }) => i.customerId === emptyCust._id.toString()),
    ).toBe(false);

    // If a 0 L / ₹0 bill exists directly, API returns it normally (never hidden)
    const zeroBill = await request(app)
      .post(`/customers/${emptyCust._id.toString()}/bills/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ month: prevMonth });
    expect(zeroBill.status).toBe(201);
    expect(zeroBill.body.bill.totalMl).toBe(0);
    expect(zeroBill.body.bill.finalAmountPaise).toBe(0);

    const emptyCustGet = await request(app)
      .get(`/customers/${emptyCust._id.toString()}/bills?month=${prevMonth}`)
      .set('Authorization', `Bearer ${emptyCustToken}`);
    expect(emptyCustGet.status).toBe(200);
    expect(emptyCustGet.body.bill).not.toBeNull();
    expect(emptyCustGet.body.bill.totalMl).toBe(0);
    expect(emptyCustGet.body.bill.finalAmountPaise).toBe(0);
  });
});
