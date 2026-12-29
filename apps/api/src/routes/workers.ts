import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  computeMilkAmountPaise,
  createWorkerPaymentSchema,
  deliveryCustomersOverviewQuerySchema,
  extractPhoneDigits,
  getIstDate,
  getIstMonth,
  monthQuerySchema,
  objectIdSchema,
  setBuffaloWorkerSalarySchema,
  shiftMonth,
  updateWorkerPaymentSchema,
  type BuffaloProductionDTO,
  type BuffaloSalaryHistoryEntry,
  type BuffaloWorkerDetailResponse,
  type BuffaloWorkerSummaryResponse,
  type CreateWorkerPaymentInput,
  type DeliveryCustomerOverviewDTO,
  type DeliveryCustomersOverviewQuery,
  type DeliveryCustomersOverviewResponse,
  type DeliveryEntryWithCustomerDTO,
  type DeliveryPersonDetailResponse,
  type SetBuffaloWorkerSalaryInput,
  type UpdateWorkerPaymentInput,
  type WorkerPaymentDTO,
  type WorkerPaymentKind,
  type WorkerPaymentsResponse,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { BuffaloProductionModel, type IBuffaloProduction } from '../models/BuffaloProduction.js';
import { BuffaloWorkerSalaryModel } from '../models/BuffaloWorkerSalary.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel, type ICustomerMilkEntry } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { UserModel } from '../models/User.js';
import { WorkerPaymentModel, type IWorkerPayment } from '../models/WorkerPayment.js';
import { computePaymentStatus, getEffectiveMilkPrice } from '../services/billingService.js';
import { notifyWorkerPaymentRecorded } from '../services/notificationService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';
import { toPersonSummary, type UserLean } from '../utils/dto.js';

export const workersRouter = Router();

type WorkerPaymentLean = IWorkerPayment & { _id: Types.ObjectId };
type MilkEntryLean = ICustomerMilkEntry & { _id: Types.ObjectId };
type BuffaloProdLean = IBuffaloProduction & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

function workerRoleToKind(role: string): WorkerPaymentKind | null {
  if (role === 'delivery') return 'delivery';
  if (role === 'grazing') return 'grazing_salary';
  if (role === 'buffalo') return 'buffalo_salary';
  return null;
}

function serializeWorkerPaymentForAudit(p: IWorkerPayment): Record<string, unknown> {
  return {
    workerId: p.workerId.toString(),
    kind: p.kind,
    month: p.month,
    amountPaise: p.amountPaise,
    paidOn: p.paidOn,
    method: p.method,
    reference: p.reference ?? null,
  };
}

async function hydrateWorkerPayments(docs: WorkerPaymentLean[]): Promise<WorkerPaymentDTO[]> {
  const ids: (Types.ObjectId | null)[] = [];
  for (const d of docs) ids.push(d.recordedBy, d.updatedBy);
  const actorMap = await fetchActorNameMap(ids);
  return docs.map((d) => ({
    id: d._id.toString(),
    workerId: d.workerId.toString(),
    kind: d.kind,
    month: d.month,
    amountPaise: d.amountPaise,
    paidOn: d.paidOn,
    method: d.method,
    reference: d.reference ?? null,
    recordedBy: toActorRef(d.recordedBy, actorMap),
    updatedBy: toActorRef(d.updatedBy, actorMap),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  }));
}

async function getEffectiveBuffaloSalaryPaise(
  workerId: Types.ObjectId,
  month: string,
): Promise<number> {
  const row = await BuffaloWorkerSalaryModel.findOne({
    workerId,
    effectiveFromMonth: { $lte: month },
  })
    .sort({ effectiveFromMonth: -1 })
    .lean<{ monthlySalaryPaise: number }>()
    .exec();
  return row?.monthlySalaryPaise ?? 0;
}

async function hydrateBuffaloProduction(docs: BuffaloProdLean[]): Promise<BuffaloProductionDTO[]> {
  if (docs.length === 0) return [];
  const buffaloIds = Array.from(new Set(docs.map((d) => d.buffaloId.toString())));
  const actorIds: (Types.ObjectId | null)[] = [];
  for (const d of docs) actorIds.push(d.createdBy, d.updatedBy);

  const [buffaloes, actorMap] = await Promise.all([
    BuffaloModel.find({ _id: { $in: buffaloIds } })
      .select('_id name')
      .lean<{ _id: Types.ObjectId; name: string }[]>()
      .exec(),
    fetchActorNameMap(actorIds),
  ]);
  const bMap = new Map(buffaloes.map((b) => [b._id.toString(), b.name]));

  return docs.map((d) => ({
    id: d._id.toString(),
    buffaloId: d.buffaloId.toString(),
    buffaloName: bMap.get(d.buffaloId.toString()) ?? 'Buffalo',
    date: d.date,
    month: d.month,
    session: d.session,
    quantityMl: d.quantityMl,
    addedBy: toActorRef(d.createdBy, actorMap),
    editedBy: toActorRef(d.updatedBy, actorMap),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  }));
}

// GET /workers/:workerId/payments?month=YYYY-MM — Admin or owning worker
workersRouter.get(
  '/workers/:workerId/payments',
  requireAuth,
  requireRole('admin', 'delivery', 'grazing', 'buffalo'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      if (req.user!.role !== 'admin' && !req.user!._id.equals(workerId)) {
        throw new HttpError(403, 'You do not have permission to view these payments', {
          code: 'FORBIDDEN',
        });
      }

      const month = (req.query as { month?: string }).month ?? null;
      const filter: Record<string, unknown> = { workerId };
      if (month) filter.month = month;

      const [docs, monthValues] = await Promise.all([
        WorkerPaymentModel.find(filter)
          .sort({ paidOn: -1, createdAt: -1 })
          .lean<WorkerPaymentLean[]>()
          .exec(),
        WorkerPaymentModel.distinct('month', { workerId }).exec(),
      ]);

      const payments = await hydrateWorkerPayments(docs);
      const totalPaidPaise = docs.reduce((s, d) => s + d.amountPaise, 0);
      const monthSet = new Set<string>([getIstMonth(), ...(monthValues as string[])]);
      if (month) monthSet.add(month);

      const response: WorkerPaymentsResponse = {
        workerId: workerId.toString(),
        month,
        payments,
        totalPaidPaise,
        availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/workers/:workerId/payments — Admin only; audit log + notification
workersRouter.post(
  '/admin/workers/:workerId/payments',
  requireAuth,
  requireRole('admin'),
  validateBody(createWorkerPaymentSchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      const input = req.body as CreateWorkerPaymentInput;

      const worker = await UserModel.findById(workerId)
        .select('_id role')
        .lean<{ _id: Types.ObjectId; role: string }>()
        .exec();
      if (!worker) {
        throw new HttpError(404, 'Worker not found', { code: 'NOT_FOUND' });
      }
      const kind = workerRoleToKind(worker.role);
      if (!kind) {
        throw new HttpError(400, 'This account is not a delivery, grazing, or buffalo worker.', {
          code: 'INVALID_WORKER_ROLE',
        });
      }

      const created = await WorkerPaymentModel.create({
        workerId,
        kind,
        month: input.month,
        amountPaise: input.amountPaise,
        paidOn: input.paidOn,
        method: input.method,
        reference: input.reference && input.reference.length > 0 ? input.reference : null,
        recordedBy: req.user!._id,
        updatedBy: null,
      });

      await Promise.all([
        FinancialAuditLogModel.create({
          entityType: 'worker_payment',
          entityId: created._id,
          action: 'create',
          actorId: req.user!._id,
          before: null,
          after: serializeWorkerPaymentForAudit(created.toObject()),
          reason: null,
        }),
        notifyWorkerPaymentRecorded({
          workerId,
          workerRole: worker.role as 'delivery' | 'grazing' | 'buffalo',
          month: created.month,
          amountPaise: created.amountPaise,
        }),
      ]);

      const [payment] = await hydrateWorkerPayments([created.toObject() as WorkerPaymentLean]);
      res.status(201).json({ payment });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/worker-payments/:paymentId — Admin only; audit log, NO notification
workersRouter.patch(
  '/admin/worker-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateWorkerPaymentSchema),
  async (req, res, next) => {
    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const updates = req.body as UpdateWorkerPaymentInput;

      const doc = await WorkerPaymentModel.findById(paymentId).exec();
      if (!doc) {
        throw new HttpError(404, 'Worker payment not found', { code: 'NOT_FOUND' });
      }

      const before = serializeWorkerPaymentForAudit(doc.toObject());
      if (updates.month !== undefined) doc.month = updates.month;
      if (updates.amountPaise !== undefined) doc.amountPaise = updates.amountPaise;
      if (updates.paidOn !== undefined) doc.paidOn = updates.paidOn;
      if (updates.method !== undefined) doc.method = updates.method;
      if (updates.reference !== undefined) {
        doc.reference =
          updates.reference && updates.reference.trim().length > 0
            ? updates.reference.trim()
            : null;
      }
      doc.updatedBy = req.user!._id;
      await doc.save();

      await FinancialAuditLogModel.create({
        entityType: 'worker_payment',
        entityId: doc._id,
        action: 'update',
        actorId: req.user!._id,
        before,
        after: serializeWorkerPaymentForAudit(doc.toObject()),
        reason: null,
      });

      const [payment] = await hydrateWorkerPayments([doc.toObject() as WorkerPaymentLean]);
      res.status(200).json({ payment });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/worker-payments/:paymentId — Admin only; audit log, NO notification
workersRouter.delete(
  '/admin/worker-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const doc = await WorkerPaymentModel.findByIdAndDelete(paymentId)
        .lean<WorkerPaymentLean>()
        .exec();
      if (!doc) {
        throw new HttpError(404, 'Worker payment not found', { code: 'NOT_FOUND' });
      }

      await FinancialAuditLogModel.create({
        entityType: 'worker_payment',
        entityId: doc._id,
        action: 'delete',
        actorId: req.user!._id,
        before: serializeWorkerPaymentForAudit(doc),
        after: null,
        reason: null,
      });

      res.status(200).json({ ok: true, id: paymentId.toString() });
    } catch (err) {
      next(err);
    }
  },
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /delivery/customers-overview?month=YYYY-MM&q=...&page=1&limit=30 — Delivery & Admin (read-only bills + today's entries)
workersRouter.get(
  '/delivery/customers-overview',
  requireAuth,
  requireRole('admin', 'delivery'),
  validateQuery(deliveryCustomersOverviewQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const { month: rawMonth, session: routeSession, q, page, limit } =
        req.query as unknown as DeliveryCustomersOverviewQuery;
      const month = rawMonth ?? getIstMonth();

      const allActiveFilter: Record<string, unknown> = {
        role: 'customer',
        isActive: true,
        customerType: { $ne: 'bulk' },
      };
      const searchFilter: Record<string, unknown> = { ...allActiveFilter };
      if (routeSession === 'morning' || routeSession === 'evening') {
        searchFilter.deliverySchedule = { $in: [routeSession, 'both'] };
      } else if (routeSession === 'both') {
        searchFilter.deliverySchedule = 'both';
      }
      if (q) {
        const escaped = escapeRegex(q);
        const digits = extractPhoneDigits(q);
        const orClauses: Record<string, unknown>[] = [
          { name: { $regex: escaped, $options: 'i' } },
          { phone: { $regex: escaped, $options: 'i' } },
          { customerCode: { $regex: escaped, $options: 'i' } },
        ];
        if (digits.length > 0) {
          orClauses.push({ phone: { $regex: digits } });
        }
        searchFilter.$or = orClauses;
      }

      const scheduleRankBranches =
        routeSession === 'morning'
          ? [
              { case: { $eq: ['$deliverySchedule', 'morning'] }, then: 0 },
              { case: { $eq: ['$deliverySchedule', 'both'] }, then: 1 },
            ]
          : routeSession === 'evening'
            ? [
                { case: { $eq: ['$deliverySchedule', 'evening'] }, then: 0 },
                { case: { $eq: ['$deliverySchedule', 'both'] }, then: 1 },
              ]
            : [
                { case: { $eq: ['$deliverySchedule', 'morning'] }, then: 0 },
                { case: { $eq: ['$deliverySchedule', 'evening'] }, then: 1 },
                { case: { $eq: ['$deliverySchedule', 'both'] }, then: 2 },
              ];

      const [total, pageCustomers, allActiveTodayAgg, scheduleCountsAgg, allActiveCustomers] =
        await Promise.all([
          UserModel.countDocuments(searchFilter).exec(),
          UserModel.aggregate<{
            _id: Types.ObjectId;
            name: string;
            phone: string;
            customerCode?: string | null;
            deliverySchedule?: 'morning' | 'evening' | 'both' | null;
          }>([
            { $match: searchFilter },
            {
              $addFields: {
                scheduleRank: {
                  $switch: {
                    branches: scheduleRankBranches,
                    default: 3, // Unassigned last on Delivery route All view
                  },
                },
                hasCodeRank: {
                  $cond: [
                    {
                      $and: [
                        { $ne: ['$customerCode', null] },
                        { $ne: ['$customerCode', ''] },
                      ],
                    },
                    0,
                    1,
                  ],
                },
              },
            },
            { $sort: { scheduleRank: 1, hasCodeRank: 1, customerCode: 1, name: 1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            { $project: { _id: 1, name: 1, phone: 1, customerCode: 1, deliverySchedule: 1 } },
          ])
            .collation({ locale: 'en', numericOrdering: true })
            .exec(),
          CustomerMilkEntryModel.aggregate<{
            _id: null;
            totalMl: number;
            deliveredCustomerIds: Types.ObjectId[];
            morningCustomerIds: Types.ObjectId[];
            eveningCustomerIds: Types.ObjectId[];
          }>([
            { $match: { date: todayIst } },
            {
              $group: {
                _id: null,
                totalMl: { $sum: '$quantityMl' },
                deliveredCustomerIds: { $addToSet: '$customerId' },
                morningCustomerIds: {
                  $addToSet: {
                    $cond: [{ $eq: ['$session', 'morning'] }, '$customerId', '$$REMOVE'],
                  },
                },
                eveningCustomerIds: {
                  $addToSet: {
                    $cond: [{ $eq: ['$session', 'evening'] }, '$customerId', '$$REMOVE'],
                  },
                },
              },
            },
          ]).exec(),
          UserModel.aggregate<{ _id: 'morning' | 'evening' | 'both' | null; count: number }>([
            { $match: allActiveFilter },
            { $group: { _id: { $ifNull: ['$deliverySchedule', null] }, count: { $sum: 1 } } },
          ]).exec(),
          UserModel.find(allActiveFilter)
            .select('_id deliverySchedule')
            .lean<{ _id: Types.ObjectId; deliverySchedule?: 'morning' | 'evening' | 'both' | null }[]>()
            .exec(),
        ]);

      const todayTotalMl = allActiveTodayAgg[0]?.totalMl ?? 0;
      const deliveredAnySet = new Set(
        (allActiveTodayAgg[0]?.deliveredCustomerIds ?? []).map((id) => id.toString()),
      );
      const deliveredMorningSet = new Set(
        (allActiveTodayAgg[0]?.morningCustomerIds ?? []).map((id) => id.toString()),
      );
      const deliveredEveningSet = new Set(
        (allActiveTodayAgg[0]?.eveningCustomerIds ?? []).map((id) => id.toString()),
      );
      const todayDeliveredCount = deliveredAnySet.size;

      const countBySched = new Map<string, number>();
      for (const row of scheduleCountsAgg) {
        countBySched.set(row._id ?? 'unassigned', row.count);
      }
      const morningOnlyCount = countBySched.get('morning') ?? 0;
      const eveningOnlyCount = countBySched.get('evening') ?? 0;
      const bothCount = countBySched.get('both') ?? 0;
      const sessionCounts = {
        morning: morningOnlyCount + bothCount,
        evening: eveningOnlyCount + bothCount,
        both: bothCount,
        all: allActiveCustomers.length,
      };

      const targetGroup = allActiveCustomers.filter((c) => {
        if (routeSession === 'morning') {
          return c.deliverySchedule === 'morning' || c.deliverySchedule === 'both';
        }
        if (routeSession === 'evening') {
          return c.deliverySchedule === 'evening' || c.deliverySchedule === 'both';
        }
        if (routeSession === 'both') {
          return c.deliverySchedule === 'both';
        }
        return true;
      });
      const sessionDeliveredCount = targetGroup.filter((c) => {
        const idStr = c._id.toString();
        if (routeSession === 'morning') return deliveredMorningSet.has(idStr);
        if (routeSession === 'evening') return deliveredEveningSet.has(idStr);
        if (routeSession === 'both') {
          return deliveredMorningSet.has(idStr) && deliveredEveningSet.has(idStr);
        }
        return deliveredAnySet.has(idStr);
      }).length;
      const sessionPendingCount = Math.max(0, targetGroup.length - sessionDeliveredCount);

      if (pageCustomers.length === 0) {
        const empty: DeliveryCustomersOverviewResponse = {
          todayIst,
          month,
          todayDeliveredCount,
          todayTotalMl,
          sessionDeliveredCount,
          sessionPendingCount,
          sessionCounts,
          total,
          page,
          limit,
          customers: [],
        };
        res.status(200).json(empty);
        return;
      }

      const ids = pageCustomers.map((c) => c._id);
      const [todayEntries, bills, monthPaymentsAgg, ledgerAgg] = await Promise.all([
        CustomerMilkEntryModel.find({ customerId: { $in: ids }, date: todayIst })
          .select('customerId session quantityMl')
          .lean<{ customerId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        BillModel.find({ customerId: { $in: ids }, month })
          .select('customerId finalAmountPaise')
          .lean<{ customerId: Types.ObjectId; finalAmountPaise: number }[]>()
          .exec(),
        CustomerPaymentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
          { $match: { customerId: { $in: ids }, billMonth: month } },
          { $group: { _id: '$customerId', total: { $sum: '$amountPaise' } } },
        ]).exec(),
        CustomerLedgerModel.aggregate<{
          _id: { customerId: Types.ObjectId; type: 'charge' | 'credit' };
          total: number;
        }>([
          { $match: { customerId: { $in: ids } } },
          {
            $group: {
              _id: { customerId: '$customerId', type: '$type' },
              total: { $sum: '$amountPaise' },
            },
          },
        ]).exec(),
      ]);

      const todayMap = new Map<string, { morning: number | null; evening: number | null }>();
      for (const e of todayEntries) {
        const key = e.customerId.toString();
        const cur = todayMap.get(key) ?? { morning: null, evening: null };
        if (e.session === 'morning') cur.morning = e.quantityMl;
        else cur.evening = e.quantityMl;
        todayMap.set(key, cur);
      }

      const billMap = new Map(bills.map((b) => [b.customerId.toString(), b.finalAmountPaise]));
      const paidMap = new Map(monthPaymentsAgg.map((p) => [p._id.toString(), p.total]));
      const balanceMap = new Map<string, number>();
      for (const row of ledgerAgg) {
        const key = row._id.customerId.toString();
        const prev = balanceMap.get(key) ?? 0;
        balanceMap.set(key, prev + (row._id.type === 'charge' ? row.total : -row.total));
      }

      const customers: DeliveryCustomerOverviewDTO[] = pageCustomers.map((c) => {
        const key = c._id.toString();
        const today = todayMap.get(key) ?? { morning: null, evening: null };
        const billFinal = billMap.has(key) ? billMap.get(key)! : null;
        const paid = paidMap.get(key) ?? 0;
        const balance = balanceMap.get(key) ?? 0;
        return {
          id: key,
          name: c.name,
          phone: c.phone,
          customerCode: c.customerCode ?? null,
          deliverySchedule: c.deliverySchedule ?? null,
          todayMorningMl: today.morning,
          todayEveningMl: today.evening,
          billFinalAmountPaise: billFinal,
          paidForMonthPaise: paid,
          duePaise: balance > 0 ? balance : 0,
          advancePaise: balance < 0 ? Math.abs(balance) : 0,
          paymentStatus: billFinal !== null ? computePaymentStatus(billFinal, paid) : null,
        };
      });

      const response: DeliveryCustomersOverviewResponse = {
        todayIst,
        month,
        todayDeliveredCount,
        todayTotalMl,
        sessionDeliveredCount,
        sessionPendingCount,
        sessionCounts,
        total,
        page,
        limit,
        customers,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/delivery/:workerId/detail?month=YYYY-MM — Admin detail page
workersRouter.get(
  '/admin/delivery/:workerId/detail',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const workerDoc = await UserModel.findOne({ _id: workerId, role: 'delivery' })
        .lean<UserLean>()
        .exec();
      if (!workerDoc) {
        throw new HttpError(404, 'Delivery person not found', { code: 'NOT_FOUND' });
      }

      const [entryDocs, paymentDocs, entryMonths, payMonths, price, workerActors] =
        await Promise.all([
          CustomerMilkEntryModel.find({ createdBy: workerId, month })
            .sort({ date: -1, session: 1 })
            .lean<MilkEntryLean[]>()
            .exec(),
          WorkerPaymentModel.find({ workerId, month })
            .sort({ paidOn: -1, createdAt: -1 })
            .lean<WorkerPaymentLean[]>()
            .exec(),
          CustomerMilkEntryModel.distinct('month', { createdBy: workerId }).exec(),
          WorkerPaymentModel.distinct('month', { workerId }).exec(),
          getEffectiveMilkPrice(month),
          fetchActorNameMap([workerDoc.createdBy, workerDoc.updatedBy, workerDoc.deactivatedBy]),
        ]);

      const customerIds = Array.from(new Set(entryDocs.map((e) => e.customerId.toString())));
      const actorIds: (Types.ObjectId | null)[] = [];
      for (const e of entryDocs) actorIds.push(e.createdBy, e.updatedBy);

      const [customers, actorMap, payments] = await Promise.all([
        customerIds.length > 0
          ? UserModel.find({ _id: { $in: customerIds } })
              .select('_id name phone')
              .lean<{ _id: Types.ObjectId; name: string; phone: string }[]>()
              .exec()
          : Promise.resolve([]),
        fetchActorNameMap(actorIds),
        hydrateWorkerPayments(paymentDocs),
      ]);

      const custMap = new Map(customers.map((c) => [c._id.toString(), c]));
      const entries: DeliveryEntryWithCustomerDTO[] = entryDocs.map((e) => {
        const cust = custMap.get(e.customerId.toString());
        return {
          id: e._id.toString(),
          customerId: e.customerId.toString(),
          customerName: cust?.name ?? 'Customer',
          customerPhone: cust?.phone ?? '',
          date: e.date,
          month: e.month,
          session: e.session,
          quantityMl: e.quantityMl,
          amountPaise: price !== null ? computeMilkAmountPaise(e.quantityMl, price) : null,
          addedBy: toActorRef(e.createdBy, actorMap),
          editedBy: toActorRef(e.updatedBy, actorMap),
          createdAt: new Date(e.createdAt).toISOString(),
          updatedAt: new Date(e.updatedAt).toISOString(),
        };
      });

      const monthSet = new Set<string>([
        getIstMonth(),
        month,
        ...(entryMonths as string[]),
        ...(payMonths as string[]),
      ]);

      const response: DeliveryPersonDetailResponse = {
        worker: toPersonSummary(workerDoc, workerActors),
        month,
        availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
        summary: {
          entriesCount: entryDocs.length,
          totalMl: entryDocs.reduce((s, d) => s + d.quantityMl, 0),
          paidThisMonthPaise: paymentDocs.reduce((s, d) => s + d.amountPaise, 0),
        },
        entries,
        payments,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/buffalo-workers/:workerId/salary — Admin sets fixed monthly salary effective NEXT IST month
workersRouter.post(
  '/admin/buffalo-workers/:workerId/salary',
  requireAuth,
  requireRole('admin'),
  validateBody(setBuffaloWorkerSalarySchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      const { monthlySalaryPaise } = req.body as SetBuffaloWorkerSalaryInput;

      const worker = await UserModel.findOne({ _id: workerId, role: 'buffalo' })
        .select('_id')
        .lean()
        .exec();
      if (!worker) {
        throw new HttpError(404, 'Buffalo worker not found', { code: 'NOT_FOUND' });
      }

      const effectiveFromMonth = shiftMonth(getIstMonth(), 1);
      const updated = await BuffaloWorkerSalaryModel.findOneAndUpdate(
        { workerId, effectiveFromMonth },
        {
          $set: {
            monthlySalaryPaise,
            setBy: req.user!._id,
            setAt: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
        .lean()
        .exec();

      res.status(200).json({
        salary: {
          monthlySalaryPaise: updated!.monthlySalaryPaise,
          effectiveFromMonth: updated!.effectiveFromMonth,
          setAt: new Date(updated!.setAt).toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// GET /buffalo-workers/:workerId/summary?month=YYYY-MM — Admin or owning Buffalo worker
workersRouter.get(
  '/buffalo-workers/:workerId/summary',
  requireAuth,
  requireRole('admin', 'buffalo'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      if (req.user!.role !== 'admin' && !req.user!._id.equals(workerId)) {
        throw new HttpError(403, 'You do not have permission to view this summary', {
          code: 'FORBIDDEN',
        });
      }

      const month = (req.query as { month?: string }).month ?? getIstMonth();
      const todayIst = getIstDate();

      const [monthEntries, todayEntries, monthlySalaryPaise, paymentDocs] = await Promise.all([
        BuffaloProductionModel.find({ createdBy: workerId, month })
          .select('quantityMl')
          .lean<{ quantityMl: number }[]>()
          .exec(),
        BuffaloProductionModel.find({ date: todayIst })
          .sort({ session: 1 })
          .lean<BuffaloProdLean[]>()
          .exec(),
        getEffectiveBuffaloSalaryPaise(workerId, month),
        WorkerPaymentModel.find({ workerId, month })
          .sort({ paidOn: -1, createdAt: -1 })
          .lean<WorkerPaymentLean[]>()
          .exec(),
      ]);

      const [payments, todayProduction] = await Promise.all([
        hydrateWorkerPayments(paymentDocs),
        hydrateBuffaloProduction(todayEntries),
      ]);
      const paidPaise = paymentDocs.reduce((s, d) => s + d.amountPaise, 0);

      const response: BuffaloWorkerSummaryResponse = {
        workerId: workerId.toString(),
        month,
        todayIst,
        entriesCount: monthEntries.length,
        totalMl: monthEntries.reduce((s, d) => s + d.quantityMl, 0),
        monthlySalaryPaise,
        paidPaise,
        remainingPaise: Math.max(0, monthlySalaryPaise - paidPaise),
        payments,
        todayProduction,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/buffalo-workers/:workerId/detail?month=YYYY-MM — Admin detail page
workersRouter.get(
  '/admin/buffalo-workers/:workerId/detail',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const workerId = parseObjectId(req.params.workerId, 'worker ID');
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const workerDoc = await UserModel.findOne({ _id: workerId, role: 'buffalo' })
        .lean<UserLean>()
        .exec();
      if (!workerDoc) {
        throw new HttpError(404, 'Buffalo worker not found', { code: 'NOT_FOUND' });
      }

      const [entryDocs, paymentDocs, salaryDocs, monthlySalaryPaise, entryMonths, payMonths, workerActors] =
        await Promise.all([
          BuffaloProductionModel.find({ createdBy: workerId, month })
            .sort({ date: -1, session: 1 })
            .lean<BuffaloProdLean[]>()
            .exec(),
          WorkerPaymentModel.find({ workerId, month })
            .sort({ paidOn: -1, createdAt: -1 })
            .lean<WorkerPaymentLean[]>()
            .exec(),
          BuffaloWorkerSalaryModel.find({ workerId })
            .sort({ effectiveFromMonth: -1 })
            .lean<{ monthlySalaryPaise: number; effectiveFromMonth: string; setBy: Types.ObjectId; setAt: Date }[]>()
            .exec(),
          getEffectiveBuffaloSalaryPaise(workerId, month),
          BuffaloProductionModel.distinct('month', { createdBy: workerId }).exec(),
          WorkerPaymentModel.distinct('month', { workerId }).exec(),
          fetchActorNameMap([workerDoc.createdBy, workerDoc.updatedBy, workerDoc.deactivatedBy]),
        ]);

      const [entries, payments, salaryActors] = await Promise.all([
        hydrateBuffaloProduction(entryDocs),
        hydrateWorkerPayments(paymentDocs),
        fetchActorNameMap(salaryDocs.map((s) => s.setBy)),
      ]);

      const salaryHistory: BuffaloSalaryHistoryEntry[] = salaryDocs.map((s) => ({
        monthlySalaryPaise: s.monthlySalaryPaise,
        effectiveFromMonth: s.effectiveFromMonth,
        setBy: toActorRef(s.setBy, salaryActors),
        setAt: new Date(s.setAt).toISOString(),
      }));

      const paidPaise = paymentDocs.reduce((s, d) => s + d.amountPaise, 0);
      const monthSet = new Set<string>([
        getIstMonth(),
        month,
        ...(entryMonths as string[]),
        ...(payMonths as string[]),
      ]);

      const response: BuffaloWorkerDetailResponse = {
        worker: toPersonSummary(workerDoc, workerActors, { monthlySalaryPaise }),
        month,
        availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
        summary: {
          entriesCount: entryDocs.length,
          totalMl: entryDocs.reduce((s, d) => s + d.quantityMl, 0),
          monthlySalaryPaise,
          paidPaise,
          remainingPaise: Math.max(0, monthlySalaryPaise - paidPaise),
        },
        salaryHistory,
        entries,
        payments,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);
