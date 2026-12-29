import crypto from 'node:crypto';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import {
  computeMilkAmountPaise,
  type BillDTO,
  type BulkBillGenerateResponse,
  type BulkBillPreviewItem,
  type BulkBillPreviewResponse,
  type LedgerBalanceSummary,
  type PaymentStatus,
  type RegenerateBillResponse,
} from '@raithupaladairy/shared';
import { HttpError } from '../middleware/errorHandler.js';
import { BillModel, type IBill } from '../models/Bill.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { UserModel } from '../models/User.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';
import {
  enqueueBillEmailIfVerified,
  getNextIstMidnightUtc,
  getRemainingDailyQuota,
} from './emailQueueService.js';
import { notifyBillGenerated } from './notificationService.js';

export type BillLean = IBill & { _id: Types.ObjectId };

// --- Pure, DB-free money & ledger calculation functions ---

export function computeLedgerSummary(
  entries: { type: 'charge' | 'credit'; amountPaise: number }[],
): LedgerBalanceSummary {
  let totalChargesPaise = 0;
  let totalCreditsPaise = 0;
  for (const e of entries) {
    if (e.type === 'charge') totalChargesPaise += e.amountPaise;
    else totalCreditsPaise += e.amountPaise;
  }
  const balancePaise = totalChargesPaise - totalCreditsPaise;
  return {
    totalChargesPaise,
    totalCreditsPaise,
    balancePaise,
    duePaise: balancePaise > 0 ? balancePaise : 0,
    advancePaise: balancePaise < 0 ? Math.abs(balancePaise) : 0,
  };
}

export function splitCarriedBalance(carriedBalancePaise: number): {
  previousDuePaise: number;
  advanceAppliedPaise: number;
} {
  if (carriedBalancePaise > 0) {
    return { previousDuePaise: carriedBalancePaise, advanceAppliedPaise: 0 };
  }
  if (carriedBalancePaise < 0) {
    return { previousDuePaise: 0, advanceAppliedPaise: Math.abs(carriedBalancePaise) };
  }
  return { previousDuePaise: 0, advanceAppliedPaise: 0 };
}

export function computeBillAmounts(params: {
  totalMl: number;
  pricePaisePerLitre: number;
  carriedBalancePaise: number;
}): {
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
} {
  const milkChargesPaise = computeMilkAmountPaise(params.totalMl, params.pricePaisePerLitre);
  const { previousDuePaise, advanceAppliedPaise } = splitCarriedBalance(
    params.carriedBalancePaise,
  );
  const finalAmountPaise = milkChargesPaise + previousDuePaise - advanceAppliedPaise;
  return {
    milkChargesPaise,
    previousDuePaise,
    advanceAppliedPaise,
    finalAmountPaise,
  };
}

export function computePaymentStatus(
  finalAmountPaise: number,
  paidForMonthPaise: number,
): PaymentStatus {
  const remaining = finalAmountPaise - paidForMonthPaise;
  if (remaining <= 0) return 'paid';
  if (paidForMonthPaise > 0) return 'partially_paid';
  return 'unpaid';
}

// --- Database helpers ---

export async function getEffectiveMilkPrice(
  month: string,
  session?: ClientSession,
): Promise<number | null> {
  const query = MilkPriceModel.findOne({ month: { $lte: month } }).sort({ month: -1 });
  if (session) query.session(session);
  const row = await query.lean().exec();
  return row ? row.pricePaisePerLitre : null;
}

/**
 * Returns the effective price per litre for a specific customer.
 * - Bulk customers ALWAYS use their own `customPricePaisePerLitre` (no global fallback).
 * - Regular customers use the global monthly milk price.
 */
export async function getEffectiveCustomerMilkPrice(
  customerId: Types.ObjectId,
  month: string,
  session?: ClientSession,
): Promise<{ pricePaisePerLitre: number | null; isBulk: boolean }> {
  const userQuery = UserModel.findById(customerId).select('customerType customPricePaisePerLitre');
  if (session) userQuery.session(session);
  const cust = await userQuery
    .lean<{ customerType?: 'regular' | 'bulk'; customPricePaisePerLitre?: number | null }>()
    .exec();

  if (cust?.customerType === 'bulk') {
    return {
      pricePaisePerLitre: cust.customPricePaisePerLitre ?? null,
      isBulk: true,
    };
  }

  return {
    pricePaisePerLitre: await getEffectiveMilkPrice(month, session),
    isBulk: false,
  };
}

export async function getCustomerLedgerBalance(
  customerId: Types.ObjectId,
  options?: { beforeMonth?: string; session?: ClientSession },
): Promise<LedgerBalanceSummary> {
  const match: Record<string, unknown> = { customerId };
  if (options?.beforeMonth) {
    match.month = { $lt: options.beforeMonth };
  }
  const agg = CustomerLedgerModel.aggregate<{ _id: 'charge' | 'credit'; total: number }>([
    { $match: match },
    { $group: { _id: '$type', total: { $sum: '$amountPaise' } } },
  ]);
  if (options?.session) agg.session(options.session);
  const rows = await agg.exec();
  const entries = rows.map((r) => ({ type: r._id, amountPaise: r.total }));
  return computeLedgerSummary(entries);
}

export async function getMonthBillNetLedgerCharge(
  customerId: Types.ObjectId,
  month: string,
  session?: ClientSession,
): Promise<number> {
  const agg = CustomerLedgerModel.aggregate<{ _id: 'charge' | 'credit'; total: number }>([
    {
      $match: {
        customerId,
        month,
        refType: { $in: ['bill', 'bill_adjustment'] },
      },
    },
    { $group: { _id: '$type', total: { $sum: '$amountPaise' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg.exec();
  let charge = 0;
  let credit = 0;
  for (const r of rows) {
    if (r._id === 'charge') charge += r.total;
    else credit += r.total;
  }
  return charge - credit;
}

export async function getPaidForMonthPaise(
  customerId: Types.ObjectId,
  month: string,
  session?: ClientSession,
): Promise<number> {
  const agg = CustomerPaymentModel.aggregate<{ _id: null; total: number }>([
    { $match: { customerId, billMonth: month } },
    { $group: { _id: null, total: { $sum: '$amountPaise' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg.exec();
  return rows[0]?.total ?? 0;
}

export async function getCustomerMonthTotalMl(
  customerId: Types.ObjectId,
  month: string,
  session?: ClientSession,
): Promise<number> {
  const agg = CustomerMilkEntryModel.aggregate<{ _id: null; totalMl: number }>([
    { $match: { customerId, month } },
    { $group: { _id: null, totalMl: { $sum: '$quantityMl' } } },
  ]);
  if (session) agg.session(session);
  const rows = await agg.exec();
  return rows[0]?.totalMl ?? 0;
}

export async function generateReceiptNumber(
  paidOn: string,
  session?: ClientSession,
): Promise<string> {
  const compactMonth = paidOn.slice(0, 7).replace('-', '');
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = `RPD-${compactMonth}-${suffix}`;
    const q = CustomerPaymentModel.findOne({ receiptNumber: candidate }).select('_id');
    if (session) q.session(session);
    const exists = await q.lean().exec();
    if (!exists) return candidate;
  }
  return `RPD-${compactMonth}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function hydrateBillDTO(
  bill: BillLean,
  actorMap?: Map<string, string>,
): Promise<BillDTO> {
  const [paidForMonthPaise, actors] = await Promise.all([
    getPaidForMonthPaise(bill.customerId, bill.month),
    actorMap
      ? Promise.resolve(actorMap)
      : fetchActorNameMap([bill.generatedBy, bill.regeneratedBy]),
  ]);

  const remainingForMonthPaise = Math.max(0, bill.finalAmountPaise - paidForMonthPaise);
  return {
    id: bill._id.toString(),
    customerId: bill.customerId.toString(),
    month: bill.month,
    priceSnapshotPaise: bill.priceSnapshotPaise,
    totalMl: bill.totalMl,
    milkChargesPaise: bill.milkChargesPaise,
    previousDuePaise: bill.previousDuePaise,
    advanceAppliedPaise: bill.advanceAppliedPaise,
    finalAmountPaise: bill.finalAmountPaise,
    paidForMonthPaise,
    remainingForMonthPaise,
    paymentStatus: computePaymentStatus(bill.finalAmountPaise, paidForMonthPaise),
    generatedBy: toActorRef(bill.generatedBy, actors),
    generatedAt: new Date(bill.generatedAt).toISOString(),
    regeneratedBy: toActorRef(bill.regeneratedBy, actors),
    regeneratedAt: bill.regeneratedAt ? new Date(bill.regeneratedAt).toISOString() : null,
  };
}

function serializeBillForAudit(bill: IBill & { _id?: Types.ObjectId }): Record<string, unknown> {
  return {
    customerId: bill.customerId.toString(),
    month: bill.month,
    priceSnapshotPaise: bill.priceSnapshotPaise,
    totalMl: bill.totalMl,
    milkChargesPaise: bill.milkChargesPaise,
    previousDuePaise: bill.previousDuePaise,
    advanceAppliedPaise: bill.advanceAppliedPaise,
    finalAmountPaise: bill.finalAmountPaise,
  };
}

/**
 * Generates a bill for one customer & month inside a transaction.
 * Idempotent: returns existing bill if already present (`created: false`).
 */
export async function generateSingleBill(params: {
  customerId: Types.ObjectId;
  month: string;
  actorId: Types.ObjectId;
  emailNextAttemptAt?: Date;
}): Promise<{ bill: BillDTO; created: boolean; emailQueued: boolean }> {
  const session = await mongoose.startSession();
  let billDoc!: BillLean;
  let created = false;
  let emailQueued = false;

  try {
    await session.withTransaction(async () => {
      const existing = await BillModel.findOne({
        customerId: params.customerId,
        month: params.month,
      })
        .session(session)
        .lean<BillLean>()
        .exec();

      if (existing) {
        billDoc = existing;
        created = false;
        return;
      }

      const { pricePaisePerLitre: price, isBulk } = await getEffectiveCustomerMilkPrice(
        params.customerId,
        params.month,
        session,
      );
      if (price === null) {
        throw new HttpError(
          400,
          isBulk
            ? 'Set a custom price per litre for this bulk customer before generating their bill.'
            : `No milk price is set for ${params.month}. Open Global, select ${params.month}, and set its initial price before generating bills.`,
          { code: 'MILK_PRICE_NOT_SET' },
        );
      }

      const [totalMl, carried] = await Promise.all([
        getCustomerMonthTotalMl(params.customerId, params.month, session),
        getCustomerLedgerBalance(params.customerId, {
          beforeMonth: params.month,
          session,
        }),
      ]);

      const calc = computeBillAmounts({
        totalMl,
        pricePaisePerLitre: price,
        carriedBalancePaise: carried.balancePaise,
      });

      const [createdDoc] = await BillModel.create(
        [
          {
            customerId: params.customerId,
            month: params.month,
            priceSnapshotPaise: price,
            totalMl,
            milkChargesPaise: calc.milkChargesPaise,
            previousDuePaise: calc.previousDuePaise,
            advanceAppliedPaise: calc.advanceAppliedPaise,
            finalAmountPaise: calc.finalAmountPaise,
            generatedBy: params.actorId,
            generatedAt: new Date(),
            regeneratedBy: null,
            regeneratedAt: null,
          },
        ],
        { session },
      );

      // Append ONLY milkChargesPaise to ledger (carried balance is already in earlier months)
      if (calc.milkChargesPaise > 0) {
        await CustomerLedgerModel.create(
          [
            {
              customerId: params.customerId,
              type: 'charge',
              amountPaise: calc.milkChargesPaise,
              refType: 'bill',
              refId: createdDoc._id,
              month: params.month,
              note: `Milk bill for ${params.month}`,
              createdBy: params.actorId,
            },
          ],
          { session },
        );
      }

      await FinancialAuditLogModel.create(
        [
          {
            entityType: 'bill',
            entityId: createdDoc._id,
            action: 'create',
            actorId: params.actorId,
            before: null,
            after: serializeBillForAudit(createdDoc.toObject()),
            reason: null,
          },
        ],
        { session },
      );

      billDoc = createdDoc.toObject() as BillLean;
      created = true;
    });
  } finally {
    await session.endSession();
  }

  if (created) {
    const [, queued] = await Promise.all([
      notifyBillGenerated({
        customerId: billDoc.customerId,
        month: billDoc.month,
        finalAmountPaise: billDoc.finalAmountPaise,
      }),
      enqueueBillEmailIfVerified({
        billId: billDoc._id,
        customerId: billDoc.customerId,
        month: billDoc.month,
        regenerated: false,
        nextAttemptAt: params.emailNextAttemptAt,
      }),
    ]);
    emailQueued = queued;
  }

  return { bill: await hydrateBillDTO(billDoc), created, emailQueued };
}

/**
 * Regenerates an existing bill for a customer & month inside a transaction.
 * Preserves ALL recorded payments, writes a ledger adjustment for the delta in milk charges,
 * logs financial_audit_logs, and returns any later bill months affected.
 */
export async function regenerateBill(params: {
  customerId: Types.ObjectId;
  month: string;
  actorId: Types.ObjectId;
}): Promise<RegenerateBillResponse> {
  const session = await mongoose.startSession();
  let updatedDoc!: BillLean;
  let affectedLaterMonths: string[] = [];

  try {
    await session.withTransaction(async () => {
      const existing = await BillModel.findOne({
        customerId: params.customerId,
        month: params.month,
      })
        .session(session)
        .exec();

      if (!existing) {
        throw new HttpError(404, `No bill found for ${params.month} to regenerate.`, {
          code: 'BILL_NOT_FOUND',
        });
      }

      const { pricePaisePerLitre: price, isBulk } = await getEffectiveCustomerMilkPrice(
        params.customerId,
        params.month,
        session,
      );
      if (price === null) {
        throw new HttpError(
          400,
          isBulk
            ? 'Set a custom price per litre for this bulk customer before regenerating their bill.'
            : `No milk price is set for ${params.month}. Open Global, select ${params.month}, and set its initial price before regenerating bills.`,
          { code: 'MILK_PRICE_NOT_SET' },
        );
      }

      const beforeSnapshot = serializeBillForAudit(existing.toObject());
      const [totalMl, carried, oldNetCharge] = await Promise.all([
        getCustomerMonthTotalMl(params.customerId, params.month, session),
        getCustomerLedgerBalance(params.customerId, {
          beforeMonth: params.month,
          session,
        }),
        getMonthBillNetLedgerCharge(params.customerId, params.month, session),
      ]);

      const calc = computeBillAmounts({
        totalMl,
        pricePaisePerLitre: price,
        carriedBalancePaise: carried.balancePaise,
      });

      existing.priceSnapshotPaise = price;
      existing.totalMl = totalMl;
      existing.milkChargesPaise = calc.milkChargesPaise;
      existing.previousDuePaise = calc.previousDuePaise;
      existing.advanceAppliedPaise = calc.advanceAppliedPaise;
      existing.finalAmountPaise = calc.finalAmountPaise;
      existing.regeneratedBy = params.actorId;
      existing.regeneratedAt = new Date();
      await existing.save({ session });

      const delta = calc.milkChargesPaise - oldNetCharge;
      if (delta !== 0) {
        await CustomerLedgerModel.create(
          [
            {
              customerId: params.customerId,
              type: delta > 0 ? 'charge' : 'credit',
              amountPaise: Math.abs(delta),
              refType: 'bill_adjustment',
              refId: existing._id,
              month: params.month,
              note: `Bill regenerated for ${params.month}`,
              createdBy: params.actorId,
            },
          ],
          { session },
        );
      }

      await FinancialAuditLogModel.create(
        [
          {
            entityType: 'bill',
            entityId: existing._id,
            action: 'regenerate',
            actorId: params.actorId,
            before: beforeSnapshot,
            after: serializeBillForAudit(existing.toObject()),
            reason: null,
          },
        ],
        { session },
      );

      const laterBills = await BillModel.find({
        customerId: params.customerId,
        month: { $gt: params.month },
      })
        .select('month')
        .sort({ month: 1 })
        .session(session)
        .lean<{ month: string }[]>()
        .exec();

      affectedLaterMonths = laterBills.map((b) => b.month);
      updatedDoc = existing.toObject() as BillLean;
    });
  } finally {
    await session.endSession();
  }

  // Per spec §12: bill regeneration sends an updated PDF email if verified, no dashboard notification.
  await enqueueBillEmailIfVerified({
    billId: updatedDoc._id,
    customerId: updatedDoc.customerId,
    month: updatedDoc.month,
    regenerated: true,
  });

  return {
    bill: await hydrateBillDTO(updatedDoc),
    affectedLaterMonths,
  };
}

/**
 * Computes the bulk bill preview for all active eligible customers in `month`.
 * Eligible = active customer with >= 1 milk entry in `month` OR non-zero carried balance from `< month`.
 */
export async function previewBulkBills(month: string): Promise<BulkBillPreviewResponse> {
  const price = await getEffectiveMilkPrice(month);
  const activeCustomers = await UserModel.find({ role: 'customer', isActive: true })
    .select('_id name phone customerType customPricePaisePerLitre')
    .sort({ name: 1 })
    .lean<
      {
        _id: Types.ObjectId;
        name: string;
        phone: string;
        customerType?: 'regular' | 'bulk';
        customPricePaisePerLitre?: number | null;
      }[]
    >()
    .exec();

  if (activeCustomers.length === 0) {
    return { month, pricePaisePerLitre: price, eligibleCount: 0, skippedCount: 0, items: [] };
  }

  const activeIds = activeCustomers.map((c) => c._id);

  const [milkAgg, carriedAgg, existingBills] = await Promise.all([
    CustomerMilkEntryModel.aggregate<{ _id: Types.ObjectId; totalMl: number }>([
      { $match: { customerId: { $in: activeIds }, month } },
      { $group: { _id: '$customerId', totalMl: { $sum: '$quantityMl' } } },
    ]).exec(),
    CustomerLedgerModel.aggregate<{
      _id: { customerId: Types.ObjectId; type: 'charge' | 'credit' };
      total: number;
    }>([
      { $match: { customerId: { $in: activeIds }, month: { $lt: month } } },
      { $group: { _id: { customerId: '$customerId', type: '$type' }, total: { $sum: '$amountPaise' } } },
    ]).exec(),
    BillModel.find({ customerId: { $in: activeIds }, month })
      .select('customerId')
      .lean<{ customerId: Types.ObjectId }[]>()
      .exec(),
  ]);

  const milkMap = new Map(milkAgg.map((r) => [r._id.toString(), r.totalMl]));
  const carriedMap = new Map<string, number>();
  for (const r of carriedAgg) {
    const key = r._id.customerId.toString();
    const prev = carriedMap.get(key) ?? 0;
    carriedMap.set(key, prev + (r._id.type === 'charge' ? r.total : -r.total));
  }
  const existingSet = new Set(existingBills.map((b) => b.customerId.toString()));

  const items: BulkBillPreviewItem[] = [];
  let eligibleCount = 0;
  let skippedCount = 0;

  for (const cust of activeCustomers) {
    const key = cust._id.toString();
    const totalMl = milkMap.get(key) ?? 0;
    const carriedBalance = carriedMap.get(key) ?? 0;

    if (totalMl === 0 && carriedBalance === 0) {
      continue;
    }

    const alreadyExists = existingSet.has(key);
    const effectivePrice =
      cust.customerType === 'bulk'
        ? (cust.customPricePaisePerLitre ?? 0)
        : (price ?? 0);
    const calc = computeBillAmounts({
      totalMl,
      pricePaisePerLitre: effectivePrice,
      carriedBalancePaise: carriedBalance,
    });

    if (alreadyExists) skippedCount += 1;
    else eligibleCount += 1;

    items.push({
      customerId: key,
      customerName: cust.name,
      phone: cust.phone,
      totalMl,
      milkChargesPaise: calc.milkChargesPaise,
      previousDuePaise: calc.previousDuePaise,
      advanceAppliedPaise: calc.advanceAppliedPaise,
      finalAmountPaise: calc.finalAmountPaise,
      alreadyExists,
    });
  }

  return {
    month,
    pricePaisePerLitre: price,
    eligibleCount,
    skippedCount,
    items,
  };
}

export async function generateBulkBills(params: {
  month: string;
  actorId: Types.ObjectId;
  now?: Date;
  dailyLimit?: number;
}): Promise<BulkBillGenerateResponse> {
  const preview = await previewBulkBills(params.month);
  if (preview.pricePaisePerLitre === null && preview.eligibleCount > 0) {
    throw new HttpError(400, 'Set the milk price in Global before generating bills.', {
      code: 'MILK_PRICE_NOT_SET',
    });
  }

  const now = params.now ?? new Date();
  let remainingEmailBudget = await getRemainingDailyQuota(now, params.dailyLimit);
  const nextMidnightUtc = getNextIstMidnightUtc(now);

  const createdBills: BillDTO[] = [];
  let skippedCount = preview.skippedCount;

  for (const item of preview.items) {
    if (item.alreadyExists) continue;
    // Never schedule more bill emails for today than the remaining EMAIL_DAILY_LIMIT budget;
    // overflow emails carry over to next IST midnight.
    const scheduleFor = remainingEmailBudget > 0 ? now : nextMidnightUtc;
    const result = await generateSingleBill({
      customerId: new mongoose.Types.ObjectId(item.customerId),
      month: params.month,
      actorId: params.actorId,
      emailNextAttemptAt: scheduleFor,
    });
    if (result.created) {
      createdBills.push(result.bill);
      if (result.emailQueued && remainingEmailBudget > 0) {
        remainingEmailBudget -= 1;
      }
    } else {
      skippedCount += 1;
    }
  }

  return {
    month: params.month,
    createdCount: createdBills.length,
    skippedCount,
    bills: createdBills,
  };
}
