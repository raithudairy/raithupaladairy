import { Router } from 'express';
import type { Types } from 'mongoose';
import {
  WORKER_TYPES,
  auditLogsQuerySchema,
  getIstDate,
  getIstMonth,
  monthQuerySchema,
  type AdminOverviewResponse,
  type AuditAction,
  type AuditEntityType,
  type FinancialAuditLogDTO,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { UserModel } from '../models/User.js';
import { computePaymentStatus } from '../services/billingService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const adminOverviewRouter = Router();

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
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]).exec(),
        CustomerPaymentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
          { $match: { billMonth: month } },
          { $group: { _id: '$customerId', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        UserModel.countDocuments({ role: 'customer', isActive: true }).exec(),
        UserModel.countDocuments({
          role: { $in: WORKER_TYPES as unknown as string[] },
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
      ]);

      let totalMl = 0;
      let morningMl = 0;
      let eveningMl = 0;
      const bySize = { ml250: 0, ml500: 0, ml750: 0, ml1000: 0, other: 0 };

      for (const e of todayEntries) {
        totalMl += e.quantityMl;
        if (e.session === 'morning') morningMl += e.quantityMl;
        else eveningMl += e.quantityMl;

        if (e.quantityMl === 250) bySize.ml250 += 1;
        else if (e.quantityMl === 500) bySize.ml500 += 1;
        else if (e.quantityMl === 750) bySize.ml750 += 1;
        else if (e.quantityMl === 1000) bySize.ml1000 += 1;
        else bySize.other += 1;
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

      // Hydrate high balance customer names
      const highIds = balancesAgg.map((b) => b._id);
      const highUsers =
        highIds.length > 0
          ? await UserModel.find({ _id: { $in: highIds }, role: 'customer', isActive: true })
              .select('_id name phone')
              .lean<{ _id: Types.ObjectId; name: string; phone: string }[]>()
              .exec()
          : [];
      const userMap = new Map(highUsers.map((u) => [u._id.toString(), u]));

      const highBalanceCustomers = balancesAgg
        .map((b) => {
          const u = userMap.get(b._id.toString());
          if (!u) return null;
          return {
            customerId: u._id.toString(),
            name: u.name,
            phone: u.phone,
            balancePaise: (b as unknown as { balancePaise: number }).balancePaise,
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
