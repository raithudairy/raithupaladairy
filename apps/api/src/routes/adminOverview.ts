import { Router } from 'express';
import type { Types } from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  WORKER_TYPES,
  auditLogsQuerySchema,
  dayBookQuerySchema,
  getIstDate,
  getIstMonth,
  monthQuerySchema,
  saveDayClosingSchema,
  shiftMonth,
  type AdminOverviewResponse,
  type AuditAction,
  type AuditEntityType,
  type DayBookBucket,
  type DayBookResponse,
  type ExpenseCategory,
  type FinancialAuditLogDTO,
  type MilkSizeBreakdown,
  type ProfitTrendPoint,
  type ProfitTrendResponse,
  type SaveDayClosingInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { BuffaloProductionModel } from '../models/BuffaloProduction.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { DayClosingModel } from '../models/DayClosing.js';
import { ExpenseModel } from '../models/Expense.js';
import { FarmerPaymentModel } from '../models/FarmerPayment.js';
import { FarmerSupplyModel } from '../models/FarmerSupply.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { ProductSaleModel } from '../models/ProductSale.js';
import { ShopSaleModel } from '../models/ShopSale.js';
import { UserModel } from '../models/User.js';
import { WorkerPaymentModel } from '../models/WorkerPayment.js';
import { computePaymentStatus } from '../services/billingService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const adminOverviewRouter = Router();

function emptySizeBreakdown(): MilkSizeBreakdown {
  return { ml250: 0, ml500: 0, ml750: 0, ml1000: 0, other: 0 };
}

function incrementSize(target: MilkSizeBreakdown, quantityMl: number): void {
  if (quantityMl === 250) target.ml250 += 1;
  else if (quantityMl === 500) target.ml500 += 1;
  else if (quantityMl === 750) target.ml750 += 1;
  else if (quantityMl === 1000) target.ml1000 += 1;
  else target.other += 1;
}

const VALID_PAYMENT_LOOKUPS = [
  {
    $lookup: {
      from: 'users',
      let: { custId: '$customerId' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [{ $eq: ['$_id', '$$custId'] }, { $eq: ['$role', 'customer'] }],
            },
          },
        },
        { $project: { _id: 1 } },
      ],
      as: '_customer',
    },
  },
  { $match: { '_customer.0': { $exists: true } } },
  {
    $lookup: {
      from: 'bills',
      let: { custId: '$customerId', bMonth: '$billMonth' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$customerId', '$$custId'] },
                { $eq: ['$month', '$$bMonth'] },
              ],
            },
          },
        },
        { $project: { _id: 1 } },
      ],
      as: '_bill',
    },
  },
  { $match: { '_bill.0': { $exists: true } } },
];

// GET /admin/overview?month=YYYY-MM
adminOverviewRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const [
        todayEntries,
        monthBills,
        monthPaymentsAgg,
        allPaidByBillAgg,
        customersCount,
        workersCount,
        activeBuffaloesCount,
        balancesAgg,
        todayShopSales,
        monthShopSales,
        todayExpenses,
        monthExpenses,
        monthCustomerPaymentsByMethod,
        monthFarmerSupplyAgg,
        monthFarmerPaymentsByMethod,
        monthWorkerPaymentsByMethod,
        todayBuffaloProdAgg,
        todayFarmerSupplyAgg,
        todayProductSales,
        monthProductSales,
      ] = await Promise.all([
        CustomerMilkEntryModel.find({ date: todayIst })
          .select('session quantityMl')
          .lean<{ session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        BillModel.find({ month })
          .select('customerId finalAmountPaise')
          .lean<{ customerId: Types.ObjectId; finalAmountPaise: number }[]>()
          .exec(),
        CustomerPaymentModel.aggregate<{ _id: null; total: number }>([
          { $match: { paidOn: { $gte: `${month}-01`, $lte: `${month}-31` } } },
          ...VALID_PAYMENT_LOOKUPS,
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]).exec(),
        CustomerPaymentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
          { $match: { billMonth: month } },
          ...VALID_PAYMENT_LOOKUPS,
          { $group: { _id: '$customerId', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        UserModel.countDocuments({ role: 'customer', isActive: true }).exec(),
        UserModel.countDocuments({
          role: { $in: [...WORKER_TYPES] },
          isActive: true,
        }).exec(),
        BuffaloModel.countDocuments({ state: 'active' }).exec(),
        CustomerLedgerModel.aggregate<{
          _id: Types.ObjectId;
          charges: number;
          credits: number;
        }>([
          {
            $group: {
              _id: '$customerId',
              charges: {
                $sum: { $cond: [{ $eq: ['$type', 'charge'] }, '$amountPaise', 0] },
              },
              credits: {
                $sum: { $cond: [{ $eq: ['$type', 'credit'] }, '$amountPaise', 0] },
              },
            },
          },
          {
            $project: {
              balancePaise: { $subtract: ['$charges', '$credits'] },
            },
          },
          { $match: { balancePaise: { $gt: 0 } } },
          { $sort: { balancePaise: -1 } },
          { $limit: 5 },
        ]).exec(),
        ShopSaleModel.find({ date: todayIst })
          .select('quantityMl amountPaise')
          .lean<{ quantityMl: number; amountPaise: number }[]>()
          .exec(),
        ShopSaleModel.find({ month })
          .select('quantityMl amountPaise paymentMethod')
          .lean<{ quantityMl: number; amountPaise: number; paymentMethod: 'cash' | 'upi' }[]>()
          .exec(),
        ExpenseModel.find({ date: todayIst })
          .select('amountPaise')
          .lean<{ amountPaise: number }[]>()
          .exec(),
        ExpenseModel.find({ month })
          .select('category amountPaise paymentMethod')
          .lean<{ category: ExpenseCategory; amountPaise: number; paymentMethod: 'cash' | 'upi' }[]>()
          .exec(),
        CustomerPaymentModel.aggregate<{ _id: string; total: number }>([
          { $match: { paidOn: { $gte: `${month}-01`, $lte: `${month}-31` } } },
          ...VALID_PAYMENT_LOOKUPS,
          { $group: { _id: '$method', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        FarmerSupplyModel.aggregate<{ _id: null; totalPaise: number }>([
          { $match: { month } },
          { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
        ]).exec(),
        FarmerPaymentModel.aggregate<{ _id: string; total: number }>([
          { $match: { paidOn: { $gte: `${month}-01`, $lte: `${month}-31` } } },
          { $group: { _id: '$method', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        WorkerPaymentModel.aggregate<{ _id: string; total: number }>([
          { $match: { paidOn: { $gte: `${month}-01`, $lte: `${month}-31` } } },
          { $group: { _id: '$method', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        BuffaloProductionModel.aggregate<{ _id: null; totalMl: number }>([
          { $match: { date: todayIst } },
          { $group: { _id: null, totalMl: { $sum: '$quantityMl' } } },
        ]).exec(),
        FarmerSupplyModel.aggregate<{ _id: null; totalMl: number }>([
          { $match: { date: todayIst } },
          { $group: { _id: null, totalMl: { $sum: '$quantityMl' } } },
        ]).exec(),
        ProductSaleModel.find({ date: todayIst })
          .select('totalAmountPaise')
          .lean<{ totalAmountPaise: number }[]>()
          .exec(),
        ProductSaleModel.find({ month })
          .select('totalAmountPaise paymentMethod')
          .lean<{ totalAmountPaise: number; paymentMethod: 'cash' | 'upi' }[]>()
          .exec(),
      ]);

      let totalMl = 0;
      let morningMl = 0;
      let eveningMl = 0;
      let morningEntryCount = 0;
      let eveningEntryCount = 0;
      const bySize = emptySizeBreakdown();
      const morningBySize = emptySizeBreakdown();
      const eveningBySize = emptySizeBreakdown();

      for (const e of todayEntries) {
        totalMl += e.quantityMl;
        incrementSize(bySize, e.quantityMl);
        if (e.session === 'morning') {
          morningMl += e.quantityMl;
          morningEntryCount += 1;
          incrementSize(morningBySize, e.quantityMl);
        } else {
          eveningMl += e.quantityMl;
          eveningEntryCount += 1;
          incrementSize(eveningBySize, e.quantityMl);
        }
      }

      const paidByCustomer = new Map(
        allPaidByBillAgg.map((r) => [r._id.toString(), r.total]),
      );

      let paidCount = 0;
      let partiallyPaidCount = 0;
      let unpaidCount = 0;
      let stillToReceivePaise = 0;

      for (const bill of monthBills) {
        const paid = paidByCustomer.get(bill.customerId.toString()) ?? 0;
        const status = computePaymentStatus(bill.finalAmountPaise, paid);
        if (status === 'paid') paidCount += 1;
        else if (status === 'partially_paid') partiallyPaidCount += 1;
        else unpaidCount += 1;

        const remaining = bill.finalAmountPaise - paid;
        if (remaining > 0) stillToReceivePaise += remaining;
      }

      const revenueThisMonthPaise = monthPaymentsAgg[0]?.total ?? 0;

      let shopTodayMl = 0;
      let shopTodayAmountPaise = 0;
      for (const s of todayShopSales) {
        shopTodayMl += s.quantityMl;
        shopTodayAmountPaise += s.amountPaise;
      }

      let shopMonthMl = 0;
      let shopMonthAmountPaise = 0;
      let shopMonthCashPaise = 0;
      let shopMonthUpiPaise = 0;
      for (const s of monthShopSales) {
        shopMonthMl += s.quantityMl;
        shopMonthAmountPaise += s.amountPaise;
        if (s.paymentMethod === 'cash') shopMonthCashPaise += s.amountPaise;
        else shopMonthUpiPaise += s.amountPaise;
      }

      let expenseTodayAmountPaise = 0;
      for (const e of todayExpenses) {
        expenseTodayAmountPaise += e.amountPaise;
      }

      let expenseMonthAmountPaise = 0;
      let businessExpensesPaise = 0;
      let businessExpensesCashPaise = 0;
      let businessExpensesUpiPaise = 0;
      let houseExpensesPaise = 0;
      const expenseByCategory: Record<ExpenseCategory, number> = {
        house: 0,
        farm: 0,
        field: 0,
        shop: 0,
      };
      for (const e of monthExpenses) {
        expenseMonthAmountPaise += e.amountPaise;
        if (EXPENSE_CATEGORIES.includes(e.category)) {
          expenseByCategory[e.category] += e.amountPaise;
        }
        if (e.category === 'house') {
          houseExpensesPaise += e.amountPaise;
        } else {
          businessExpensesPaise += e.amountPaise;
          if (e.paymentMethod === 'cash') businessExpensesCashPaise += e.amountPaise;
          else businessExpensesUpiPaise += e.amountPaise;
        }
      }

      const methodTotal = (rows: { _id: string; total: number }[], key: string) =>
        rows.find((r) => r._id === key)?.total ?? 0;
      const sumAll = (rows: { _id: string; total: number }[]) =>
        rows.reduce((acc, r) => acc + r.total, 0);

      const customerCashPaise = methodTotal(monthCustomerPaymentsByMethod, 'cash');
      const customerUpiPaise = methodTotal(monthCustomerPaymentsByMethod, 'upi');
      const farmerPaymentsPaise = sumAll(monthFarmerPaymentsByMethod);
      const farmerCashPaise = methodTotal(monthFarmerPaymentsByMethod, 'cash');
      const farmerUpiPaise = methodTotal(monthFarmerPaymentsByMethod, 'upi');
      const workerPaymentsPaise = sumAll(monthWorkerPaymentsByMethod);
      const workerCashPaise = methodTotal(monthWorkerPaymentsByMethod, 'cash');
      const workerUpiPaise = methodTotal(monthWorkerPaymentsByMethod, 'upi');
      const farmerSupplyPayablePaise = monthFarmerSupplyAgg[0]?.totalPaise ?? 0;

      let productTodayAmountPaise = 0;
      for (const p of todayProductSales) productTodayAmountPaise += p.totalAmountPaise;
      let productMonthAmountPaise = 0;
      let productMonthCashPaise = 0;
      let productMonthUpiPaise = 0;
      for (const p of monthProductSales) {
        productMonthAmountPaise += p.totalAmountPaise;
        if (p.paymentMethod === 'cash') productMonthCashPaise += p.totalAmountPaise;
        else productMonthUpiPaise += p.totalAmountPaise;
      }

      const totalIncomePaise =
        revenueThisMonthPaise + shopMonthAmountPaise + productMonthAmountPaise;
      const totalOutflowPaise =
        farmerPaymentsPaise + workerPaymentsPaise + businessExpensesPaise;
      const netProfitPaise = totalIncomePaise - totalOutflowPaise;
      const netCashPaise =
        customerCashPaise +
        shopMonthCashPaise +
        productMonthCashPaise -
        (farmerCashPaise + workerCashPaise + businessExpensesCashPaise);
      const netUpiPaise =
        customerUpiPaise +
        shopMonthUpiPaise +
        productMonthUpiPaise -
        (farmerUpiPaise + workerUpiPaise + businessExpensesUpiPaise);

      const buffaloProductionMl = todayBuffaloProdAgg[0]?.totalMl ?? 0;
      const farmerSupplyMl = todayFarmerSupplyAgg[0]?.totalMl ?? 0;
      const totalInMl = buffaloProductionMl + farmerSupplyMl;
      const totalOutMl = totalMl + shopTodayMl;
      const differenceMl = totalInMl - totalOutMl;

      // Hydrate high balance customer names & selected/latest bill summary
      const highIds = balancesAgg.map((b) => b._id);
      const [highUsers, candidateBills, candidatePaymentsAgg] =
        highIds.length > 0
          ? await Promise.all([
              UserModel.find({ _id: { $in: highIds }, role: 'customer', isActive: true })
                .select('_id name phone customerCode')
                .lean<{ _id: Types.ObjectId; name: string; phone: string; customerCode?: string | null }[]>()
                .exec(),
              BillModel.find({ customerId: { $in: highIds } })
                .sort({ month: -1 })
                .select(
                  '_id customerId month totalMl priceSnapshotPaise milkChargesPaise previousDuePaise advanceAppliedPaise finalAmountPaise',
                )
                .lean<
                  Array<{
                    _id: Types.ObjectId;
                    customerId: Types.ObjectId;
                    month: string;
                    totalMl: number;
                    priceSnapshotPaise: number;
                    milkChargesPaise: number;
                    previousDuePaise: number;
                    advanceAppliedPaise: number;
                    finalAmountPaise: number;
                  }>
                >()
                .exec(),
              CustomerPaymentModel.aggregate<{
                _id: { customerId: Types.ObjectId; billMonth: string };
                total: number;
              }>([
                { $match: { customerId: { $in: highIds } } },
                {
                  $group: {
                    _id: { customerId: '$customerId', billMonth: '$billMonth' },
                    total: { $sum: '$amountPaise' },
                  },
                },
              ]).exec(),
            ])
          : [[], [], []];
      const userMap = new Map(highUsers.map((u) => [u._id.toString(), u]));
      const paidByCustMonth = new Map(
        candidatePaymentsAgg.map((p) => [
          `${p._id.customerId.toString()}:${p._id.billMonth}`,
          p.total,
        ]),
      );

      // Prefer selected month's bill; otherwise fall back to latest generated bill
      const pickedBillMap = new Map<string, (typeof candidateBills)[number]>();
      for (const b of candidateBills) {
        const cid = b.customerId.toString();
        const existing = pickedBillMap.get(cid);
        if (!existing || b.month === month) {
          pickedBillMap.set(cid, b);
        }
      }

      const highBalanceCustomers = balancesAgg
        .map((b) => {
          const cid = b._id.toString();
          const u = userMap.get(cid);
          if (!u) return null;
          const picked = pickedBillMap.get(cid);
          const paidForMonth = picked
            ? (paidByCustMonth.get(`${cid}:${picked.month}`) ?? 0)
            : 0;
          return {
            customerId: cid,
            name: u.name,
            phone: u.phone,
            customerCode: u.customerCode ?? null,
            balancePaise: (b as unknown as { balancePaise: number }).balancePaise,
            latestBill: picked
              ? {
                  billId: picked._id.toString(),
                  month: picked.month,
                  totalMl: picked.totalMl,
                  priceSnapshotPaise: picked.priceSnapshotPaise,
                  milkChargesPaise: picked.milkChargesPaise,
                  previousDuePaise: picked.previousDuePaise,
                  advanceAppliedPaise: picked.advanceAppliedPaise,
                  finalAmountPaise: picked.finalAmountPaise,
                  paidForMonthPaise: paidForMonth,
                  remainingForMonthPaise: Math.max(0, picked.finalAmountPaise - paidForMonth),
                }
              : null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const response: AdminOverviewResponse = {
        todayIst,
        month,
        todayMilk: {
          totalMl,
          morningMl,
          eveningMl,
          entryCount: todayEntries.length,
          morningEntryCount,
          eveningEntryCount,
          morningBySize,
          eveningBySize,
          bySize,
        },
        payments: {
          receivedThisMonthPaise: revenueThisMonthPaise,
          stillToReceivePaise,
        },
        bills: {
          paidCount,
          partiallyPaidCount,
          unpaidCount,
          totalCount: monthBills.length,
        },
        revenueThisMonthPaise,
        shopSales: {
          todayMl: shopTodayMl,
          todayAmountPaise: shopTodayAmountPaise,
          todayCount: todayShopSales.length,
          monthMl: shopMonthMl,
          monthAmountPaise: shopMonthAmountPaise,
          monthCashPaise: shopMonthCashPaise,
          monthUpiPaise: shopMonthUpiPaise,
          monthCount: monthShopSales.length,
        },
        productSales: {
          todayAmountPaise: productTodayAmountPaise,
          todayCount: todayProductSales.length,
          monthAmountPaise: productMonthAmountPaise,
          monthCashPaise: productMonthCashPaise,
          monthUpiPaise: productMonthUpiPaise,
          monthCount: monthProductSales.length,
        },
        expenses: {
          todayAmountPaise: expenseTodayAmountPaise,
          todayCount: todayExpenses.length,
          monthAmountPaise: expenseMonthAmountPaise,
          monthCount: monthExpenses.length,
          byCategory: expenseByCategory,
        },
        profitSummary: {
          customerPaymentsPaise: revenueThisMonthPaise,
          customerCashPaise,
          customerUpiPaise,
          shopSalesPaise: shopMonthAmountPaise,
          shopCashPaise: shopMonthCashPaise,
          shopUpiPaise: shopMonthUpiPaise,
          productSalesPaise: productMonthAmountPaise,
          productCashPaise: productMonthCashPaise,
          productUpiPaise: productMonthUpiPaise,
          totalIncomePaise,
          farmerSupplyPayablePaise,
          farmerPaymentsPaise,
          workerPaymentsPaise,
          businessExpensesPaise,
          houseExpensesPaise,
          totalOutflowPaise,
          netProfitPaise,
          netCashPaise,
          netUpiPaise,
        },
        dailyMilkBalance: {
          buffaloProductionMl,
          farmerSupplyMl,
          totalInMl,
          customerDeliveryMl: totalMl,
          shopSalesMl: shopTodayMl,
          totalOutMl,
          differenceMl,
        },
        counts: {
          customers: customersCount,
          workers: workersCount,
          activeBuffaloes: activeBuffaloesCount,
        },
        needsAttention: {
          highBalanceCustomers,
        },
      };

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/audit-logs?entityType=...&entityId=...&limit=50
adminOverviewRouter.get(
  '/admin/audit-logs',
  requireAuth,
  requireRole('admin'),
  validateQuery(auditLogsQuerySchema),
  async (req, res, next) => {
    try {
      const { entityType, entityId, limit } = req.query as unknown as {
        entityType?: AuditEntityType;
        entityId?: string;
        limit: number;
      };

      const filter: Record<string, unknown> = {};
      if (entityType) filter.entityType = entityType;
      if (entityId) filter.entityId = entityId;

      const docs = await FinancialAuditLogModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean<
          {
            _id: Types.ObjectId;
            entityType: AuditEntityType;
            entityId: Types.ObjectId;
            action: AuditAction;
            actorId: Types.ObjectId;
            before: Record<string, unknown> | null;
            after: Record<string, unknown> | null;
            reason: string | null;
            createdAt: Date;
          }[]
        >()
        .exec();

      const actorMap = await fetchActorNameMap(docs.map((d) => d.actorId));
      const logs: FinancialAuditLogDTO[] = docs.map((d) => ({
        id: d._id.toString(),
        entityType: d.entityType,
        entityId: d.entityId.toString(),
        action: d.action,
        actor: toActorRef(d.actorId, actorMap),
        before: d.before ?? null,
        after: d.after ?? null,
        reason: d.reason ?? null,
        createdAt: new Date(d.createdAt).toISOString(),
      }));

      res.status(200).json({ logs });
    } catch (err) {
      next(err);
    }
  },
);

function emptyBucket(): DayBookBucket {
  return { cashPaise: 0, upiPaise: 0, otherPaise: 0, totalPaise: 0 };
}

function addToBucket(bucket: DayBookBucket, method: string, amountPaise: number): void {
  const normalized = method.toLowerCase();
  if (normalized === 'cash') bucket.cashPaise += amountPaise;
  else if (normalized === 'upi') bucket.upiPaise += amountPaise;
  else bucket.otherPaise += amountPaise;
  bucket.totalPaise += amountPaise;
}

function addBuckets(a: DayBookBucket, b: DayBookBucket): DayBookBucket {
  return {
    cashPaise: a.cashPaise + b.cashPaise,
    upiPaise: a.upiPaise + b.upiPaise,
    otherPaise: a.otherPaise + b.otherPaise,
    totalPaise: a.totalPaise + b.totalPaise,
  };
}

function subtractBuckets(a: DayBookBucket, b: DayBookBucket): DayBookBucket {
  return {
    cashPaise: a.cashPaise - b.cashPaise,
    upiPaise: a.upiPaise - b.upiPaise,
    otherPaise: a.otherPaise - b.otherPaise,
    totalPaise: a.totalPaise - b.totalPaise,
  };
}

async function computeDayBook(date: string): Promise<DayBookResponse> {
  const todayIst = getIstDate();
  const [
    shopSales,
    productSales,
    customerPayments,
    expenses,
    farmerPayments,
    workerPayments,
    closingDoc,
  ] = await Promise.all([
    ShopSaleModel.find({ date })
      .select('amountPaise paymentMethod')
      .lean<{ amountPaise: number; paymentMethod: string }[]>()
      .exec(),
    ProductSaleModel.find({ date })
      .select('totalAmountPaise paymentMethod')
      .lean<{ totalAmountPaise: number; paymentMethod: string }[]>()
      .exec(),
    CustomerPaymentModel.aggregate<{ _id: string; total: number }>([
      { $match: { paidOn: date } },
      ...VALID_PAYMENT_LOOKUPS,
      { $group: { _id: '$method', total: { $sum: '$amountPaise' } } },
    ]).exec(),
    ExpenseModel.find({ date })
      .select('category amountPaise paymentMethod')
      .lean<{ category: ExpenseCategory; amountPaise: number; paymentMethod: string }[]>()
      .exec(),
    FarmerPaymentModel.find({ paidOn: date })
      .select('amountPaise method')
      .lean<{ amountPaise: number; method: string }[]>()
      .exec(),
    WorkerPaymentModel.find({ paidOn: date })
      .select('amountPaise method')
      .lean<{ amountPaise: number; method: string }[]>()
      .exec(),
    DayClosingModel.findOne({ date })
      .lean<{
        date: string;
        expectedCashPaise: number;
        actualCashPaise: number;
        variancePaise: number;
        note: string | null;
        closedBy: Types.ObjectId;
        updatedAt: Date;
      } | null>()
      .exec(),
  ]);

  const shopMilk = emptyBucket();
  for (const s of shopSales) addToBucket(shopMilk, s.paymentMethod, s.amountPaise);

  const productSalesBucket = emptyBucket();
  for (const p of productSales) addToBucket(productSalesBucket, p.paymentMethod, p.totalAmountPaise);

  const custPayBucket = emptyBucket();
  for (const c of customerPayments) addToBucket(custPayBucket, c._id, c.total);

  const inTotal = addBuckets(addBuckets(shopMilk, productSalesBucket), custPayBucket);

  const expensesAll = emptyBucket();
  const expensesHouse = emptyBucket();
  for (const e of expenses) {
    addToBucket(expensesAll, e.paymentMethod, e.amountPaise);
    if (e.category === 'house') addToBucket(expensesHouse, e.paymentMethod, e.amountPaise);
  }

  const farmerPayBucket = emptyBucket();
  for (const f of farmerPayments) addToBucket(farmerPayBucket, f.method, f.amountPaise);

  const workerPayBucket = emptyBucket();
  for (const w of workerPayments) addToBucket(workerPayBucket, w.method, w.amountPaise);

  const outTotal = addBuckets(addBuckets(expensesAll, farmerPayBucket), workerPayBucket);
  const net = subtractBuckets(inTotal, outTotal);

  let closing: DayBookResponse['closing'] = null;
  if (closingDoc) {
    const actorMap = await fetchActorNameMap([closingDoc.closedBy]);
    const actor = toActorRef(closingDoc.closedBy, actorMap);
    closing = {
      date: closingDoc.date,
      expectedCashPaise: closingDoc.expectedCashPaise,
      actualCashPaise: closingDoc.actualCashPaise,
      variancePaise: closingDoc.variancePaise,
      note: closingDoc.note ?? null,
      closedByName: actor?.name ?? null,
      updatedAt: new Date(closingDoc.updatedAt).toISOString(),
    };
  }

  return {
    date,
    todayIst,
    moneyIn: {
      shopMilk,
      productSales: productSalesBucket,
      customerPayments: custPayBucket,
      total: inTotal,
    },
    moneyOut: {
      expensesAll,
      expensesHouse,
      farmerPayments: farmerPayBucket,
      workerPayments: workerPayBucket,
      total: outTotal,
    },
    net,
    closing,
  };
}

// GET /admin/day-book?date=YYYY-MM-DD
adminOverviewRouter.get(
  '/admin/day-book',
  requireAuth,
  requireRole('admin'),
  validateQuery(dayBookQuerySchema),
  async (req, res, next) => {
    try {
      const date = (req.query as { date?: string }).date ?? getIstDate();
      const result = await computeDayBook(date);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// PUT /admin/day-book/closing
adminOverviewRouter.put(
  '/admin/day-book/closing',
  requireAuth,
  requireRole('admin'),
  validateBody(saveDayClosingSchema),
  async (req, res, next) => {
    try {
      const body = req.body as SaveDayClosingInput;
      const live = await computeDayBook(body.date);
      const expectedCashPaise = live.net.cashPaise;
      const variancePaise = body.actualCashPaise - expectedCashPaise;

      await DayClosingModel.findOneAndUpdate(
        { date: body.date },
        {
          $set: {
            expectedCashPaise,
            actualCashPaise: body.actualCashPaise,
            variancePaise,
            note: body.note ?? null,
            closedBy: req.user!._id,
          },
        },
        { upsert: true, new: true },
      ).exec();

      const updated = await computeDayBook(body.date);
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/day-book/history — Last 7 saved cash closings
adminOverviewRouter.get(
  '/admin/day-book/history',
  requireAuth,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      const docs = await DayClosingModel.find({})
        .sort({ date: -1 })
        .limit(7)
        .lean<
          {
            date: string;
            expectedCashPaise: number;
            actualCashPaise: number;
            variancePaise: number;
            note: string | null;
          }[]
        >()
        .exec();
      res.status(200).json({ items: docs });
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/profit-trend?month=YYYY-MM — 6-month income vs outflow vs profit
adminOverviewRouter.get(
  '/admin/profit-trend',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const endMonth = (req.query as { month?: string }).month ?? getIstMonth();
      const months: string[] = [];
      for (let i = 5; i >= 0; i--) {
        months.push(shiftMonth(endMonth, -i));
      }
      const startMonth = months[0]!;
      const startDate = `${startMonth}-01`;
      const endDate = `${endMonth}-31`;

      const [custPay, shopSales, productSales, farmerPay, workerPay, bizExpenses] =
        await Promise.all([
          CustomerPaymentModel.aggregate<{ _id: string; total: number }>([
            { $match: { paidOn: { $gte: startDate, $lte: endDate } } },
            ...VALID_PAYMENT_LOOKUPS,
            { $group: { _id: { $substr: ['$paidOn', 0, 7] }, total: { $sum: '$amountPaise' } } },
          ]).exec(),
          ShopSaleModel.aggregate<{ _id: string; total: number }>([
            { $match: { month: { $in: months } } },
            { $group: { _id: '$month', total: { $sum: '$amountPaise' } } },
          ]).exec(),
          ProductSaleModel.aggregate<{ _id: string; total: number }>([
            { $match: { month: { $in: months } } },
            { $group: { _id: '$month', total: { $sum: '$totalAmountPaise' } } },
          ]).exec(),
          FarmerPaymentModel.aggregate<{ _id: string; total: number }>([
            { $match: { paidOn: { $gte: startDate, $lte: endDate } } },
            { $group: { _id: { $substr: ['$paidOn', 0, 7] }, total: { $sum: '$amountPaise' } } },
          ]).exec(),
          WorkerPaymentModel.aggregate<{ _id: string; total: number }>([
            { $match: { paidOn: { $gte: startDate, $lte: endDate } } },
            { $group: { _id: { $substr: ['$paidOn', 0, 7] }, total: { $sum: '$amountPaise' } } },
          ]).exec(),
          ExpenseModel.aggregate<{ _id: string; total: number }>([
            { $match: { month: { $in: months }, category: { $ne: 'house' } } },
            { $group: { _id: '$month', total: { $sum: '$amountPaise' } } },
          ]).exec(),
        ]);

      const toMap = (rows: { _id: string; total: number }[]) =>
        new Map(rows.map((r) => [r._id, r.total]));
      const cMap = toMap(custPay);
      const sMap = toMap(shopSales);
      const pMap = toMap(productSales);
      const fMap = toMap(farmerPay);
      const wMap = toMap(workerPay);
      const eMap = toMap(bizExpenses);

      const points: ProfitTrendPoint[] = months.map((m) => {
        const incomePaise = (cMap.get(m) ?? 0) + (sMap.get(m) ?? 0) + (pMap.get(m) ?? 0);
        const outflowPaise = (fMap.get(m) ?? 0) + (wMap.get(m) ?? 0) + (eMap.get(m) ?? 0);
        return {
          month: m,
          incomePaise,
          outflowPaise,
          profitPaise: incomePaise - outflowPaise,
        };
      });

      const response: ProfitTrendResponse = { endMonth, points };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);
