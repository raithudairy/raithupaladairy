import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  bulkFarmerSupplySchema,
  computeMilkAmountPaise,
  createFarmerPaymentSchema,
  createFarmerSupplySchema,
  farmerSupplyOverviewQuerySchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  monthQuerySchema,
  objectIdSchema,
  updateFarmerPaymentSchema,
  updateFarmerSupplySchema,
  type BulkFarmerSupplyInput,
  type CreateFarmerPaymentInput,
  type CreateFarmerSupplyInput,
  type FarmerDetailResponse,
  type FarmerMonthSummary,
  type FarmerPaymentDTO,
  type FarmerPaymentsResponse,
  type FarmerSupplyDTO,
  type FarmerSupplyOverviewResponse,
  type FarmerSupplyPeriodSummary,
  type FarmerSupplyResponse,
  type UpdateFarmerPaymentInput,
  type UpdateFarmerSupplyInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { FarmerPaymentModel, type IFarmerPayment } from '../models/FarmerPayment.js';
import { FarmerSupplyModel, type IFarmerSupply } from '../models/FarmerSupply.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { UserModel } from '../models/User.js';
import {
  notifyFarmerBulkSupplyRecorded,
  notifyFarmerPaymentRecorded,
  notifyFarmerSupplyRecorded,
} from '../services/notificationService.js';
import {
  buildFarmerSlipFilename,
  generateFarmerSlipPdf,
} from '../services/pdfService.js';
import { getFarmerReadingBounds } from '../services/settingsService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';
import { toPersonSummary, type UserLean } from '../utils/dto.js';

export const farmersRouter = Router();

type SupplyLean = IFarmerSupply & { _id: Types.ObjectId };
type PaymentLean = IFarmerPayment & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

function assertCanReadFarmer(
  actor: NonNullable<Express.Request['user']>,
  farmerId: Types.ObjectId,
) {
  if (actor.role === 'admin') return;
  if (actor.role === 'farmer' && actor._id.equals(farmerId)) return;
  throw new HttpError(403, 'You do not have permission to view these records', {
    code: 'FORBIDDEN',
  });
}

function serializePaymentForAudit(p: IFarmerPayment): Record<string, unknown> {
  return {
    farmerId: p.farmerId.toString(),
    month: p.month,
    amountPaise: p.amountPaise,
    paidOn: p.paidOn,
    method: p.method,
    reference: p.reference ?? null,
  };
}

async function hydrateSupply(docs: SupplyLean[]): Promise<FarmerSupplyDTO[]> {
  const ids: (Types.ObjectId | null)[] = [];
  for (const d of docs) ids.push(d.createdBy, d.updatedBy);
  const actorMap = await fetchActorNameMap(ids);
  return docs.map((d) => ({
    id: d._id.toString(),
    farmerId: d.farmerId.toString(),
    date: d.date,
    month: d.month,
    session: d.session,
    quantityMl: d.quantityMl,
    thermometer: d.thermometer,
    lactometer: d.lactometer,
    pricePaisePerLitre: d.pricePaisePerLitre,
    amountPaise: d.amountPaise,
    addedBy: toActorRef(d.createdBy, actorMap),
    editedBy: toActorRef(d.updatedBy, actorMap),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  }));
}

async function hydratePayments(docs: PaymentLean[]): Promise<FarmerPaymentDTO[]> {
  const ids: (Types.ObjectId | null)[] = [];
  for (const d of docs) ids.push(d.recordedBy, d.updatedBy);
  const actorMap = await fetchActorNameMap(ids);
  return docs.map((d) => ({
    id: d._id.toString(),
    farmerId: d.farmerId.toString(),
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

async function computeFarmerMonthSummaries(
  farmerId: Types.ObjectId,
): Promise<FarmerMonthSummary[]> {
  const [supplyAgg, payAgg] = await Promise.all([
    FarmerSupplyModel.aggregate<{ _id: string; totalMl: number; earnedPaise: number }>([
      { $match: { farmerId } },
      {
        $group: {
          _id: '$month',
          totalMl: { $sum: '$quantityMl' },
          earnedPaise: { $sum: '$amountPaise' },
        },
      },
    ]).exec(),
    FarmerPaymentModel.aggregate<{ _id: string; paidPaise: number }>([
      { $match: { farmerId } },
      { $group: { _id: '$month', paidPaise: { $sum: '$amountPaise' } } },
    ]).exec(),
  ]);

  const map = new Map<string, FarmerMonthSummary>();
  for (const row of supplyAgg) {
    map.set(row._id, {
      month: row._id,
      totalMl: row.totalMl,
      earnedPaise: row.earnedPaise,
      paidPaise: 0,
      remainingPaise: row.earnedPaise,
    });
  }
  for (const row of payAgg) {
    const existing = map.get(row._id);
    if (existing) {
      existing.paidPaise = row.paidPaise;
      existing.remainingPaise = existing.earnedPaise - row.paidPaise;
    } else {
      map.set(row._id, {
        month: row._id,
        totalMl: 0,
        earnedPaise: 0,
        paidPaise: row.paidPaise,
        remainingPaise: -row.paidPaise,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
}

async function aggregateFarmerSupplyPeriod(
  match: { date: string } | { month: string },
): Promise<FarmerSupplyPeriodSummary> {
  const [facet] = await FarmerSupplyModel.aggregate<{
    totals: Array<{
      totalMl: number;
      totalAmountPaise: number;
      entryCount: number;
      farmerIds: Types.ObjectId[];
    }>;
    bySession: Array<{
      _id: 'morning' | 'evening';
      quantityMl: number;
      amountPaise: number;
      entryCount: number;
    }>;
    byRate: Array<{
      _id: number;
      quantityMl: number;
      amountPaise: number;
      entryCount: number;
    }>;
  }>([
    { $match: match },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalMl: { $sum: '$quantityMl' },
              totalAmountPaise: { $sum: '$amountPaise' },
              entryCount: { $sum: 1 },
              farmerIds: { $addToSet: '$farmerId' },
            },
          },
        ],
        bySession: [
          {
            $group: {
              _id: '$session',
              quantityMl: { $sum: '$quantityMl' },
              amountPaise: { $sum: '$amountPaise' },
              entryCount: { $sum: 1 },
            },
          },
        ],
        byRate: [
          {
            $group: {
              _id: '$pricePaisePerLitre',
              quantityMl: { $sum: '$quantityMl' },
              amountPaise: { $sum: '$amountPaise' },
              entryCount: { $sum: 1 },
            },
          },
          { $sort: { _id: -1 } },
        ],
      },
    },
  ]).exec();

  const totalRow = facet?.totals[0];
  const morningRow = facet?.bySession.find((s) => s._id === 'morning');
  const eveningRow = facet?.bySession.find((s) => s._id === 'evening');

  return {
    totalMl: totalRow?.totalMl ?? 0,
    totalAmountPaise: totalRow?.totalAmountPaise ?? 0,
    entryCount: totalRow?.entryCount ?? 0,
    farmerCount: totalRow?.farmerIds.length ?? 0,
    morning: {
      quantityMl: morningRow?.quantityMl ?? 0,
      amountPaise: morningRow?.amountPaise ?? 0,
      entryCount: morningRow?.entryCount ?? 0,
    },
    evening: {
      quantityMl: eveningRow?.quantityMl ?? 0,
      amountPaise: eveningRow?.amountPaise ?? 0,
      entryCount: eveningRow?.entryCount ?? 0,
    },
    byRate: (facet?.byRate ?? []).map((r) => ({
      pricePaisePerLitre: r._id,
      quantityMl: r.quantityMl,
      amountPaise: r.amountPaise,
      entryCount: r.entryCount,
    })),
  };
}

// GET /admin/farmers/supply-overview?date=YYYY-MM-DD&month=YYYY-MM — Admin aggregate across all farmers
farmersRouter.get(
  '/admin/farmers/supply-overview',
  requireAuth,
  requireRole('admin'),
  validateQuery(farmerSupplyOverviewQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const date = (req.query.date as string | undefined) ?? todayIst;
      const month = (req.query.month as string | undefined) ?? getIstMonth();

      const [day, monthSummary] = await Promise.all([
        aggregateFarmerSupplyPeriod({ date }),
        aggregateFarmerSupplyPeriod({ month }),
      ]);

      const response: FarmerSupplyOverviewResponse = {
        todayIst,
        date,
        month,
        day,
        monthSummary,
      };
      res.json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /farmers/:farmerId/supply?month=YYYY-MM — Admin or owning Farmer
farmersRouter.get(
  '/farmers/:farmerId/supply',
  requireAuth,
  requireRole('admin', 'farmer'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      assertCanReadFarmer(req.user!, farmerId);

      const month = (req.query as { month?: string }).month ?? getIstMonth();
      const [docs, summaries, readingBounds] = await Promise.all([
        FarmerSupplyModel.find({ farmerId, month })
          .sort({ date: -1, session: 1 })
          .lean<SupplyLean[]>()
          .exec(),
        computeFarmerMonthSummaries(farmerId),
        getFarmerReadingBounds(),
      ]);

      const entries = await hydrateSupply(docs);
      const totalMl = docs.reduce((s, d) => s + d.quantityMl, 0);
      const earnedPaise = docs.reduce((s, d) => s + d.amountPaise, 0);
      const monthSet = new Set<string>([getIstMonth(), month, ...summaries.map((s) => s.month)]);

      const response: FarmerSupplyResponse = {
        farmerId: farmerId.toString(),
        month,
        availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
        totalMl,
        earnedPaise,
        readingBounds,
        entries,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/farmers/:farmerId/supply — Admin only
farmersRouter.post(
  '/admin/farmers/:farmerId/supply',
  requireAuth,
  requireRole('admin'),
  validateBody(createFarmerSupplySchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      const input = req.body as CreateFarmerSupplyInput;

      if (isFutureIstDate(input.date)) {
        throw new HttpError(400, 'Future dates are not allowed for farmer supply.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const farmer = await UserModel.findOne({ _id: farmerId, role: 'farmer' })
        .select('_id')
        .lean()
        .exec();
      if (!farmer) {
        throw new HttpError(404, 'Farmer not found', { code: 'NOT_FOUND' });
      }

      const dup = await FarmerSupplyModel.findOne({
        farmerId,
        date: input.date,
        session: input.session,
      })
        .lean()
        .exec();
      if (dup) {
        throw new HttpError(
          409,
          `${input.session === 'morning' ? 'Morning' : 'Evening'} supply is already recorded for this farmer on ${input.date}.`,
          { code: 'DUPLICATE_SUPPLY_ENTRY' },
        );
      }

      const amountPaise = computeMilkAmountPaise(input.quantityMl, input.pricePaisePerLitre);
      const created = await FarmerSupplyModel.create({
        farmerId,
        date: input.date,
        month: input.date.slice(0, 7),
        session: input.session,
        quantityMl: input.quantityMl,
        thermometer: input.thermometer,
        lactometer: input.lactometer,
        pricePaisePerLitre: input.pricePaisePerLitre,
        amountPaise,
        createdBy: req.user!._id,
        updatedBy: null,
      });

      await notifyFarmerSupplyRecorded({
        farmerId,
        date: created.date,
        session: created.session,
        quantityMl: created.quantityMl,
        amountPaise: created.amountPaise,
      });

      const [entry] = await hydrateSupply([created.toObject() as SupplyLean]);
      res.status(201).json({ entry });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: unknown }).code === 11000
      ) {
        next(
          new HttpError(409, 'Supply is already recorded for this farmer, date, and session.', {
            code: 'DUPLICATE_SUPPLY_ENTRY',
          }),
        );
        return;
      }
      next(err);
    }
  },
);

// POST /admin/farmers/:farmerId/supply/bulk — Admin multi-day transaction
farmersRouter.post(
  '/admin/farmers/:farmerId/supply/bulk',
  requireAuth,
  requireRole('admin'),
  validateBody(bulkFarmerSupplySchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      const input = req.body as BulkFarmerSupplyInput;
      const uniqueDates = Array.from(new Set(input.dates)).sort();

      const futureDates = uniqueDates.filter((d) => isFutureIstDate(d));
      if (futureDates.length > 0) {
        throw new HttpError(
          400,
          `Future dates are not allowed for farmer supply: ${futureDates.join(', ')}`,
          { code: 'FUTURE_DATE_FORBIDDEN' },
        );
      }

      const farmer = await UserModel.findOne({ _id: farmerId, role: 'farmer' })
        .select('_id')
        .lean()
        .exec();
      if (!farmer) {
        throw new HttpError(404, 'Farmer not found', { code: 'NOT_FOUND' });
      }

      const amountPaise = computeMilkAmountPaise(input.quantityMl, input.pricePaisePerLitre);
      let createdDocs: SupplyLean[] = [];

      await session.withTransaction(async () => {
        const existing = await FarmerSupplyModel.find({
          farmerId,
          session: input.session,
          date: { $in: uniqueDates },
        })
          .select('date')
          .session(session)
          .lean<{ date: string }[]>()
          .exec();

        if (existing.length > 0) {
          const conflictingDates = existing.map((e) => e.date).sort();
          throw new HttpError(
            409,
            `${input.session === 'morning' ? 'Morning' : 'Evening'} supply is already recorded for: ${conflictingDates.join(', ')}`,
            { code: 'DUPLICATE_SUPPLY_ENTRY' },
          );
        }

        const inserted = await FarmerSupplyModel.insertMany(
          uniqueDates.map((date) => ({
            farmerId,
            date,
            month: date.slice(0, 7),
            session: input.session,
            quantityMl: input.quantityMl,
            thermometer: input.thermometer,
            lactometer: input.lactometer,
            pricePaisePerLitre: input.pricePaisePerLitre,
            amountPaise,
            createdBy: req.user!._id,
            updatedBy: null,
          })),
          { session },
        );

        createdDocs = inserted.map((d) => d.toObject() as SupplyLean);
      });

      await notifyFarmerBulkSupplyRecorded({
        farmerId,
        dates: uniqueDates,
        session: input.session,
        quantityMl: input.quantityMl,
        amountPaisePerDay: amountPaise,
      });

      const entries = await hydrateSupply(createdDocs);
      res.status(201).json({
        createdCount: entries.length,
        entries,
      });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: unknown }).code === 11000
      ) {
        next(
          new HttpError(409, 'Supply is already recorded for this farmer, date, and session.', {
            code: 'DUPLICATE_SUPPLY_ENTRY',
          }),
        );
        return;
      }
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// PATCH /admin/farmer-supply/:supplyId — Admin only (no notification on edit)
farmersRouter.patch(
  '/admin/farmer-supply/:supplyId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateFarmerSupplySchema),
  async (req, res, next) => {
    try {
      const supplyId = parseObjectId(req.params.supplyId, 'supply ID');
      const updates = req.body as UpdateFarmerSupplyInput;

      const doc = await FarmerSupplyModel.findById(supplyId).exec();
      if (!doc) {
        throw new HttpError(404, 'Farmer supply entry not found', { code: 'NOT_FOUND' });
      }

      const nextDate = updates.date ?? doc.date;
      const nextSession = updates.session ?? doc.session;
      const nextQty = updates.quantityMl ?? doc.quantityMl;
      const nextThermo = updates.thermometer ?? doc.thermometer;
      const nextLacto = updates.lactometer ?? doc.lactometer;
      const nextPrice = updates.pricePaisePerLitre ?? doc.pricePaisePerLitre;

      if (isFutureIstDate(nextDate)) {
        throw new HttpError(400, 'Future dates are not allowed for farmer supply.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      if (nextDate !== doc.date || nextSession !== doc.session) {
        const dup = await FarmerSupplyModel.findOne({
          farmerId: doc.farmerId,
          date: nextDate,
          session: nextSession,
          _id: { $ne: doc._id },
        })
          .lean()
          .exec();
        if (dup) {
          throw new HttpError(
            409,
            `${nextSession === 'morning' ? 'Morning' : 'Evening'} supply is already recorded on ${nextDate}.`,
            { code: 'DUPLICATE_SUPPLY_ENTRY' },
          );
        }
      }

      doc.date = nextDate;
      doc.month = nextDate.slice(0, 7);
      doc.session = nextSession;
      doc.quantityMl = nextQty;
      doc.thermometer = nextThermo;
      doc.lactometer = nextLacto;
      doc.pricePaisePerLitre = nextPrice;
      doc.amountPaise = computeMilkAmountPaise(nextQty, nextPrice);
      doc.updatedBy = req.user!._id;
      await doc.save();

      const [entry] = await hydrateSupply([doc.toObject() as SupplyLean]);
      res.status(200).json({ entry });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/farmer-supply/:supplyId — Admin only (no notification on delete)
farmersRouter.delete(
  '/admin/farmer-supply/:supplyId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const supplyId = parseObjectId(req.params.supplyId, 'supply ID');
      const deleted = await FarmerSupplyModel.findByIdAndDelete(supplyId).lean().exec();
      if (!deleted) {
        throw new HttpError(404, 'Farmer supply entry not found', { code: 'NOT_FOUND' });
      }
      res.status(200).json({ ok: true, id: supplyId.toString() });
    } catch (err) {
      next(err);
    }
  },
);

// GET /farmers/:farmerId/payments?month=YYYY-MM — Admin or owning Farmer
farmersRouter.get(
  '/farmers/:farmerId/payments',
  requireAuth,
  requireRole('admin', 'farmer'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      assertCanReadFarmer(req.user!, farmerId);

      const month = (req.query as { month?: string }).month ?? null;
      const filter: Record<string, unknown> = { farmerId };
      if (month) filter.month = month;

      const [docs, monthSummaries] = await Promise.all([
        FarmerPaymentModel.find(filter)
          .sort({ paidOn: -1, createdAt: -1 })
          .lean<PaymentLean[]>()
          .exec(),
        computeFarmerMonthSummaries(farmerId),
      ]);

      const payments = await hydratePayments(docs);
      const selectedSummary = month
        ? monthSummaries.find((s) => s.month === month)
        : null;
      const totals = month
        ? {
            earnedPaise: selectedSummary?.earnedPaise ?? 0,
            paidPaise: selectedSummary?.paidPaise ?? 0,
            remainingPaise: selectedSummary?.remainingPaise ?? 0,
          }
        : monthSummaries.reduce(
            (acc, s) => ({
              earnedPaise: acc.earnedPaise + s.earnedPaise,
              paidPaise: acc.paidPaise + s.paidPaise,
              remainingPaise: acc.remainingPaise + s.remainingPaise,
            }),
            { earnedPaise: 0, paidPaise: 0, remainingPaise: 0 },
          );

      const response: FarmerPaymentsResponse = {
        farmerId: farmerId.toString(),
        month,
        payments,
        monthSummaries,
        totals,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/farmers/:farmerId/payments — Admin only; notifies farmer + audit log
farmersRouter.post(
  '/admin/farmers/:farmerId/payments',
  requireAuth,
  requireRole('admin'),
  validateBody(createFarmerPaymentSchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      const input = req.body as CreateFarmerPaymentInput;

      const farmer = await UserModel.findOne({ _id: farmerId, role: 'farmer' })
        .select('_id')
        .lean()
        .exec();
      if (!farmer) {
        throw new HttpError(404, 'Farmer not found', { code: 'NOT_FOUND' });
      }

      const created = await FarmerPaymentModel.create({
        farmerId,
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
          entityType: 'farmer_payment',
          entityId: created._id,
          action: 'create',
          actorId: req.user!._id,
          before: null,
          after: serializePaymentForAudit(created.toObject()),
          reason: null,
        }),
        notifyFarmerPaymentRecorded({
          farmerId,
          month: created.month,
          amountPaise: created.amountPaise,
        }),
      ]);

      const [payment] = await hydratePayments([created.toObject() as PaymentLean]);
      res.status(201).json({ payment });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/farmer-payments/:paymentId — Admin only; audit log, NO notification
farmersRouter.patch(
  '/admin/farmer-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateFarmerPaymentSchema),
  async (req, res, next) => {
    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const updates = req.body as UpdateFarmerPaymentInput;

      const doc = await FarmerPaymentModel.findById(paymentId).exec();
      if (!doc) {
        throw new HttpError(404, 'Farmer payment not found', { code: 'NOT_FOUND' });
      }

      const before = serializePaymentForAudit(doc.toObject());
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
        entityType: 'farmer_payment',
        entityId: doc._id,
        action: 'update',
        actorId: req.user!._id,
        before,
        after: serializePaymentForAudit(doc.toObject()),
        reason: null,
      });

      const [payment] = await hydratePayments([doc.toObject() as PaymentLean]);
      res.status(200).json({ payment });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/farmer-payments/:paymentId — Admin only; audit log, NO notification
farmersRouter.delete(
  '/admin/farmer-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const doc = await FarmerPaymentModel.findByIdAndDelete(paymentId)
        .lean<PaymentLean>()
        .exec();
      if (!doc) {
        throw new HttpError(404, 'Farmer payment not found', { code: 'NOT_FOUND' });
      }

      await FinancialAuditLogModel.create({
        entityType: 'farmer_payment',
        entityId: doc._id,
        action: 'delete',
        actorId: req.user!._id,
        before: serializePaymentForAudit(doc),
        after: null,
        reason: null,
      });

      res.status(200).json({ ok: true, id: paymentId.toString() });
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/farmers/:farmerId/detail?month=YYYY-MM — Admin full detail payload
farmersRouter.get(
  '/admin/farmers/:farmerId/detail',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const farmerDoc = await UserModel.findOne({ _id: farmerId, role: 'farmer' })
        .lean<UserLean>()
        .exec();
      if (!farmerDoc) {
        throw new HttpError(404, 'Farmer not found', { code: 'NOT_FOUND' });
      }

      const [supplyDocs, paymentDocs, summaries, readingBounds, actorMap] = await Promise.all([
        FarmerSupplyModel.find({ farmerId, month })
          .sort({ date: -1, session: 1 })
          .lean<SupplyLean[]>()
          .exec(),
        FarmerPaymentModel.find({ farmerId, month })
          .sort({ paidOn: -1, createdAt: -1 })
          .lean<PaymentLean[]>()
          .exec(),
        computeFarmerMonthSummaries(farmerId),
        getFarmerReadingBounds(),
        fetchActorNameMap([farmerDoc.createdBy, farmerDoc.updatedBy, farmerDoc.deactivatedBy]),
      ]);

      const [supply, payments] = await Promise.all([
        hydrateSupply(supplyDocs),
        hydratePayments(paymentDocs),
      ]);

      const totalMl = supplyDocs.reduce((s, d) => s + d.quantityMl, 0);
      const earnedPaise = supplyDocs.reduce((s, d) => s + d.amountPaise, 0);
      const paidPaise = paymentDocs.reduce((s, d) => s + d.amountPaise, 0);
      const monthSet = new Set<string>([getIstMonth(), month, ...summaries.map((s) => s.month)]);

      const response: FarmerDetailResponse = {
        farmer: toPersonSummary(farmerDoc, actorMap),
        month,
        availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
        summary: {
          totalMl,
          earnedPaise,
          paidPaise,
          remainingPaise: earnedPaise - paidPaise,
        },
        readingBounds,
        supply,
        payments,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /farmers/:farmerId/slip/pdf?month=YYYY-MM — Admin or owning farmer PDF payout slip
farmersRouter.get(
  '/farmers/:farmerId/slip/pdf',
  requireAuth,
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const farmerId = parseObjectId(req.params.farmerId, 'farmer ID');
      const user = req.user!;
      if (user.role !== 'admin' && !(user.role === 'farmer' && user._id.toString() === farmerId.toString())) {
        throw new HttpError(403, 'Not authorized to view this statement', { code: 'FORBIDDEN' });
      }
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const farmerDoc = await UserModel.findOne({ _id: farmerId, role: 'farmer' })
        .select('_id name phone')
        .lean<{ _id: Types.ObjectId; name: string; phone: string } | null>()
        .exec();
      if (!farmerDoc) {
        throw new HttpError(404, 'Farmer not found', { code: 'NOT_FOUND' });
      }

      const [supplyDocs, paymentDocs] = await Promise.all([
        FarmerSupplyModel.find({ farmerId, month })
          .sort({ date: 1, session: 1 })
          .lean<SupplyLean[]>()
          .exec(),
        FarmerPaymentModel.find({ farmerId, month })
          .sort({ paidOn: 1, createdAt: 1 })
          .lean<PaymentLean[]>()
          .exec(),
      ]);

      let totalMl = 0;
      let morningMl = 0;
      let eveningMl = 0;
      let lactoSum = 0;
      let earnedPaise = 0;
      for (const s of supplyDocs) {
        totalMl += s.quantityMl;
        if (s.session === 'morning') morningMl += s.quantityMl;
        else eveningMl += s.quantityMl;
        lactoSum += s.lactometer;
        earnedPaise += s.amountPaise;
      }
      const avgLactometer = supplyDocs.length > 0 ? lactoSum / supplyDocs.length : null;
      const paidPaise = paymentDocs.reduce((sum, p) => sum + p.amountPaise, 0);

      const pdfBuffer = await generateFarmerSlipPdf({
        farmerName: farmerDoc.name,
        farmerPhone: farmerDoc.phone,
        month,
        totalMl,
        morningMl,
        eveningMl,
        avgLactometer,
        earnedPaise,
        paidPaise,
        remainingPaise: earnedPaise - paidPaise,
        entries: supplyDocs.map((s) => ({
          date: s.date,
          session: s.session,
          quantityMl: s.quantityMl,
          lactometer: s.lactometer,
          thermometer: s.thermometer,
          pricePaisePerLitre: s.pricePaisePerLitre,
          amountPaise: s.amountPaise,
        })),
        payments: paymentDocs.map((p) => ({
          paidOn: p.paidOn,
          method: p.method,
          amountPaise: p.amountPaise,
          reference: p.reference ?? null,
        })),
      });

      const { filename, asciiFallback } = buildFarmerSlipFilename(farmerDoc.name, month);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      );
      res.status(200).send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  },
);
