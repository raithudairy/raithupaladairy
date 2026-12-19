import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  BUFFALO_STATE_FILTER_VALUES,
  computeDaysSinceDelivery,
  createBuffaloProductionSchema,
  createBuffaloSchema,
  createCalfSchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  markCalfGrownSchema,
  monthQuerySchema,
  objectIdSchema,
  promoteCalfSchema,
  updateBuffaloProductionSchema,
  updateBuffaloSchema,
  updateBuffaloStateSchema,
  type AuditActorRef,
  type BuffaloComparisonDTO,
  type BuffaloDailyProductionRowDTO,
  type BuffaloDetailDTO,
  type BuffaloDetailResponse,
  type BuffaloListItemDTO,
  type BuffaloListResponse,
  type BuffaloProductionDTO,
  type BuffaloStateFilter,
  type BuffaloStatusHistoryDTO,
  type CalfDTO,
  type CreateBuffaloInput,
  type CreateBuffaloProductionInput,
  type CreateCalfInput,
  type MarkCalfGrownInput,
  type PromoteCalfInput,
  type UpdateBuffaloInput,
  type UpdateBuffaloProductionInput,
  type UpdateBuffaloStateInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BuffaloModel, type IBuffalo } from '../models/Buffalo.js';
import { BuffaloProductionModel, type IBuffaloProduction } from '../models/BuffaloProduction.js';
import {
  BuffaloStatusHistoryModel,
  type IBuffaloStatusHistory,
} from '../models/BuffaloStatusHistory.js';
import { CalfModel, type ICalf } from '../models/Calf.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const buffaloesRouter = Router();

type BuffaloLean = IBuffalo & { _id: Types.ObjectId };
type BuffaloProdLean = IBuffaloProduction & { _id: Types.ObjectId };
type BuffaloHistoryLean = IBuffaloStatusHistory & { _id: Types.ObjectId };
type CalfLean = ICalf & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 11000
  );
}

function assertNotFuture(dateStr: string | null | undefined, label: string, todayIst: string) {
  if (dateStr && isFutureIstDate(dateStr) && dateStr > todayIst) {
    throw new HttpError(400, `${label} cannot be in the future.`, {
      code: 'FUTURE_DATE_FORBIDDEN',
    });
  }
}

function toListItemDTO(
  b: BuffaloLean,
  today: { morning: number | null; evening: number | null },
  todayIst: string,
): BuffaloListItemDTO {
  return {
    id: b._id.toString(),
    name: b.name,
    breed: b.breed,
    status: b.status,
    state: b.state,
    sellerReportedMl: b.sellerReportedMl ?? 0,
    deliveryDate: b.deliveryDate ?? null,
    daysSinceDelivery: computeDaysSinceDelivery(b.deliveryDate ?? null, todayIst),
    dob: b.dob ?? null,
    motherId: b.motherId ? b.motherId.toString() : null,
    stateDate: b.stateDate ?? null,
    stateReason: b.stateReason ?? null,
    todayMorningMl: today.morning,
    todayEveningMl: today.evening,
    todayTotalMl: (today.morning ?? 0) + (today.evening ?? 0),
  };
}

function toDetailDTO(
  b: BuffaloLean,
  options: {
    todayIst: string;
    todayMorningMl: number | null;
    todayEveningMl: number | null;
    motherName: string | null;
    actorMap: Map<string, string>;
  },
): BuffaloDetailDTO {
  return {
    id: b._id.toString(),
    name: b.name,
    breed: b.breed,
    sellerReportedMl: b.sellerReportedMl ?? 0,
    deliveryDate: b.deliveryDate ?? null,
    daysSinceDelivery: computeDaysSinceDelivery(b.deliveryDate ?? null, options.todayIst),
    status: b.status,
    state: b.state,
    stateDate: b.stateDate ?? null,
    stateReason: b.stateReason ?? null,
    motherId: b.motherId ? b.motherId.toString() : null,
    motherName: options.motherName,
    dob: b.dob ?? null,
    todayMorningMl: options.todayMorningMl,
    todayEveningMl: options.todayEveningMl,
    todayTotalMl: (options.todayMorningMl ?? 0) + (options.todayEveningMl ?? 0),
    createdBy: toActorRef(b.createdBy, options.actorMap),
    updatedBy: toActorRef(b.updatedBy, options.actorMap),
    createdAt: new Date(b.createdAt).toISOString(),
    updatedAt: new Date(b.updatedAt).toISOString(),
  };
}

function toHistoryDTO(
  h: BuffaloHistoryLean,
  actorMap: Map<string, string>,
): BuffaloStatusHistoryDTO {
  return {
    id: h._id.toString(),
    buffaloId: h.buffaloId.toString(),
    status: h.status,
    changedOn: h.changedOn,
    changedBy: toActorRef(h.changedBy, actorMap),
    createdAt: new Date(h.createdAt).toISOString(),
  };
}

function toCalfDTO(
  c: CalfLean,
  promotedNameMap: Map<string, string>,
): CalfDTO {
  const promotedId = c.promotedBuffaloId ? c.promotedBuffaloId.toString() : null;
  return {
    id: c._id.toString(),
    motherId: c.motherId.toString(),
    name: c.name,
    dob: c.dob,
    sex: c.sex,
    isGrown: c.isGrown,
    grownOn: c.grownOn ?? null,
    promotedBuffaloId: promotedId,
    promotedBuffaloName: promotedId ? (promotedNameMap.get(promotedId) ?? null) : null,
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
  };
}

function toProductionDTO(
  d: BuffaloProdLean,
  buffaloName: string,
  actorMap: Map<string, string>,
): BuffaloProductionDTO {
  return {
    id: d._id.toString(),
    buffaloId: d.buffaloId.toString(),
    buffaloName,
    date: d.date,
    month: d.month,
    session: d.session,
    quantityMl: d.quantityMl,
    addedBy: toActorRef(d.createdBy, actorMap),
    editedBy: toActorRef(d.updatedBy, actorMap),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  };
}

function buildDailyRows(
  docs: BuffaloProdLean[],
  actorMap: Map<string, string>,
): BuffaloDailyProductionRowDTO[] {
  const byDate = new Map<string, BuffaloDailyProductionRowDTO>();

  for (const d of docs) {
    let row = byDate.get(d.date);
    if (!row) {
      row = { date: d.date, morning: null, evening: null, totalMl: 0 };
      byDate.set(d.date, row);
    }
    const cell = {
      id: d._id.toString(),
      quantityMl: d.quantityMl,
      addedBy: toActorRef(d.createdBy, actorMap) as AuditActorRef | null,
      editedBy: toActorRef(d.updatedBy, actorMap) as AuditActorRef | null,
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
    };
    if (d.session === 'morning') row.morning = cell;
    else row.evening = cell;
    row.totalMl = (row.morning?.quantityMl ?? 0) + (row.evening?.quantityMl ?? 0);
  }

  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

// GET /buffaloes?state=active|sold|deceased|archived — Buffalo workers strictly see active list only
buffaloesRouter.get(
  '/buffaloes',
  requireAuth,
  requireRole('admin', 'buffalo'),
  async (req, res, next) => {
    try {
      const requested = typeof req.query.state === 'string' ? req.query.state : 'active';
      const validState: BuffaloStateFilter = BUFFALO_STATE_FILTER_VALUES.includes(
        requested as BuffaloStateFilter,
      )
        ? (requested as BuffaloStateFilter)
        : 'active';

      // Enforce active-only for buffalo workers regardless of query param
      const isWorker = req.user!.role === 'buffalo';
      const effectiveState: BuffaloStateFilter = isWorker ? 'active' : validState;
      const todayIst = getIstDate();

      const stateFilter =
        effectiveState === 'archived'
          ? { state: { $in: ['sold', 'deceased'] as const } }
          : { state: effectiveState };

      const sortSpec: Record<string, 1 | -1> =
        effectiveState === 'active'
          ? { name: 1 }
          : { stateDate: -1, updatedAt: -1, name: 1 };

      const docsPromise = BuffaloModel.find(stateFilter)
        .sort(sortSpec)
        .lean<BuffaloLean[]>()
        .exec();

      const countsPromise = isWorker
        ? Promise.resolve(undefined)
        : Promise.all([
            BuffaloModel.countDocuments({ state: 'active' }).exec(),
            BuffaloModel.countDocuments({ state: { $in: ['sold', 'deceased'] } }).exec(),
          ]).then(([active, soldOrDeceased]) => ({ active, soldOrDeceased }));

      const [docs, counts] = await Promise.all([docsPromise, countsPromise]);

      const ids = docs.map((d) => d._id);
      const todayProds =
        ids.length > 0
          ? await BuffaloProductionModel.find({ buffaloId: { $in: ids }, date: todayIst })
              .select('buffaloId session quantityMl')
              .lean<
                { buffaloId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }[]
              >()
              .exec()
          : [];

      const prodMap = new Map<string, { morning: number | null; evening: number | null }>();
      for (const p of todayProds) {
        const key = p.buffaloId.toString();
        const cur = prodMap.get(key) ?? { morning: null, evening: null };
        if (p.session === 'morning') cur.morning = p.quantityMl;
        else cur.evening = p.quantityMl;
        prodMap.set(key, cur);
      }

      const buffaloes: BuffaloListItemDTO[] = docs.map((b) =>
        toListItemDTO(b, prodMap.get(b._id.toString()) ?? { morning: null, evening: null }, todayIst),
      );

      const payload: BuffaloListResponse = {
        todayIst,
        state: effectiveState,
        buffaloes,
        ...(counts ? { counts } : {}),
      };

      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/buffaloes — Admin creates a new buffalo + initial status history entry
buffaloesRouter.post(
  '/admin/buffaloes',
  requireAuth,
  requireRole('admin'),
  validateBody(createBuffaloSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const input = req.body as CreateBuffaloInput;
      const todayIst = getIstDate();

      assertNotFuture(input.deliveryDate, 'Delivery date', todayIst);
      assertNotFuture(input.dob, 'Date of birth', todayIst);

      let createdBuffalo!: BuffaloLean;
      await session.withTransaction(async () => {
        const [doc] = await BuffaloModel.create(
          [
            {
              name: input.name,
              breed: input.breed,
              sellerReportedMl: input.sellerReportedMl,
              deliveryDate: input.deliveryDate ?? null,
              dob: input.dob ?? null,
              status: input.status,
              state: 'active',
              stateDate: null,
              stateReason: null,
              motherId: null,
              createdBy: req.user!._id,
              updatedBy: null,
            },
          ],
          { session },
        );

        await BuffaloStatusHistoryModel.create(
          [
            {
              buffaloId: doc!._id,
              status: input.status,
              changedOn: todayIst,
              changedBy: req.user!._id,
            },
          ],
          { session },
        );

        createdBuffalo = doc!.toObject() as BuffaloLean;
      });

      const actorMap = await fetchActorNameMap([createdBuffalo.createdBy]);
      res.status(201).json({
        buffalo: toDetailDTO(createdBuffalo, {
          todayIst,
          todayMorningMl: null,
          todayEveningMl: null,
          motherName: null,
          actorMap,
        }),
      });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// GET /admin/buffaloes/:buffaloId?month=YYYY-MM — Full buffalo detail (active, sold or deceased)
buffaloesRouter.get(
  '/admin/buffaloes/:buffaloId',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const todayIst = getIstDate();
      const currentMonth = getIstMonth();
      const month = (req.query as { month?: string }).month ?? currentMonth;

      const buffalo = await BuffaloModel.findById(buffaloId).lean<BuffaloLean>().exec();
      if (!buffalo) {
        throw new HttpError(404, 'Buffalo not found', { code: 'NOT_FOUND' });
      }

      const [
        monthProds,
        todayProds,
        allTimeDailyAgg,
        distinctMonths,
        statusHistoryDocs,
        calfDocs,
        motherDoc,
      ] = await Promise.all([
        BuffaloProductionModel.find({ buffaloId, month })
          .sort({ date: -1, session: 1 })
          .lean<BuffaloProdLean[]>()
          .exec(),
        BuffaloProductionModel.find({ buffaloId, date: todayIst })
          .select('session quantityMl')
          .lean<{ session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        BuffaloProductionModel.aggregate<{ _id: string; dailyTotalMl: number }>([
          { $match: { buffaloId } },
          { $group: { _id: '$date', dailyTotalMl: { $sum: '$quantityMl' } } },
        ]).exec(),
        BuffaloProductionModel.distinct('month', { buffaloId }).exec(),
        BuffaloStatusHistoryModel.find({ buffaloId })
          .sort({ changedOn: -1, createdAt: -1 })
          .lean<BuffaloHistoryLean[]>()
          .exec(),
        CalfModel.find({ motherId: buffaloId })
          .sort({ isGrown: 1, grownOn: -1, dob: -1 })
          .lean<CalfLean[]>()
          .exec(),
        buffalo.motherId
          ? BuffaloModel.findById(buffalo.motherId)
              .select('name')
              .lean<{ _id: Types.ObjectId; name: string }>()
              .exec()
          : Promise.resolve(null),
      ]);

      // Fetch promoted buffalo names for any promoted calves
      const promotedIds = calfDocs
        .map((c) => c.promotedBuffaloId)
        .filter((id): id is Types.ObjectId => Boolean(id));
      const promotedBuffaloes =
        promotedIds.length > 0
          ? await BuffaloModel.find({ _id: { $in: promotedIds } })
              .select('_id name')
              .lean<{ _id: Types.ObjectId; name: string }[]>()
              .exec()
          : [];
      const promotedNameMap = new Map(
        promotedBuffaloes.map((pb) => [pb._id.toString(), pb.name]),
      );

      // Hydrate all actor references in one batch
      const actorIds: (Types.ObjectId | null)[] = [buffalo.createdBy, buffalo.updatedBy];
      for (const p of monthProds) actorIds.push(p.createdBy, p.updatedBy);
      for (const h of statusHistoryDocs) actorIds.push(h.changedBy);
      const actorMap = await fetchActorNameMap(actorIds);

      let todayMorningMl: number | null = null;
      let todayEveningMl: number | null = null;
      for (const tp of todayProds) {
        if (tp.session === 'morning') todayMorningMl = tp.quantityMl;
        else todayEveningMl = tp.quantityMl;
      }

      // All-time seller-reported vs actual daily average over days with entries
      const daysWithEntries = allTimeDailyAgg.length;
      const totalRecordedMl = allTimeDailyAgg.reduce((sum, d) => sum + d.dailyTotalMl, 0);
      const sellerReportedMl = buffalo.sellerReportedMl ?? 0;
      const applicable = sellerReportedMl > 0;
      const actualAverageDailyMl =
        daysWithEntries > 0 ? Math.round(totalRecordedMl / daysWithEntries) : null;
      const differenceMl =
        applicable && actualAverageDailyMl !== null
          ? actualAverageDailyMl - sellerReportedMl
          : null;
      const basisLabel =
        daysWithEntries === 0
          ? 'No entries yet'
          : `Average from ${daysWithEntries} ${daysWithEntries === 1 ? 'day' : 'days'}`;

      const comparison: BuffaloComparisonDTO = {
        applicable,
        sellerReportedMl,
        actualAverageDailyMl,
        differenceMl,
        daysWithEntries,
        totalRecordedMl,
        basisLabel,
      };

      const dailyProduction = buildDailyRows(monthProds, actorMap);
      const monthTotalMl = dailyProduction.reduce((sum, row) => sum + row.totalMl, 0);
      const monthDaysWithEntries = dailyProduction.length;
      const monthAverageDailyMl =
        monthDaysWithEntries > 0 ? Math.round(monthTotalMl / monthDaysWithEntries) : null;

      const monthSet = new Set<string>([currentMonth, month, ...distinctMonths]);
      const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

      const currentCalfDoc = calfDocs.find((c) => !c.isGrown) ?? null;
      const grownCalfDocs = calfDocs.filter((c) => c.isGrown);

      const response: BuffaloDetailResponse = {
        todayIst,
        month,
        availableMonths,
        buffalo: toDetailDTO(buffalo, {
          todayIst,
          todayMorningMl,
          todayEveningMl,
          motherName: motherDoc?.name ?? null,
          actorMap,
        }),
        comparison,
        monthSummary: {
          month,
          totalMl: monthTotalMl,
          daysWithEntries: monthDaysWithEntries,
          averageDailyMl: monthAverageDailyMl,
        },
        dailyProduction,
        statusHistory: statusHistoryDocs.map((h) => toHistoryDTO(h, actorMap)),
        currentCalf: currentCalfDoc ? toCalfDTO(currentCalfDoc, promotedNameMap) : null,
        grownCalves: grownCalfDocs.map((c) => toCalfDTO(c, promotedNameMap)),
      };

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/buffaloes/:buffaloId — Edit buffalo details & status (appends status history on change)
buffaloesRouter.patch(
  '/admin/buffaloes/:buffaloId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateBuffaloSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const input = req.body as UpdateBuffaloInput;
      const todayIst = getIstDate();

      assertNotFuture(input.deliveryDate, 'Delivery date', todayIst);
      assertNotFuture(input.dob, 'Date of birth', todayIst);
      assertNotFuture(input.statusChangedOn, 'Status change date', todayIst);

      let updatedBuffalo!: BuffaloLean;
      await session.withTransaction(async () => {
        const existing = await BuffaloModel.findById(buffaloId).session(session).exec();
        if (!existing) {
          throw new HttpError(404, 'Buffalo not found', { code: 'NOT_FOUND' });
        }

        const statusChanged =
          input.status !== undefined && input.status !== existing.status;

        if (input.name !== undefined) existing.name = input.name;
        if (input.breed !== undefined) existing.breed = input.breed;
        if (input.sellerReportedMl !== undefined) existing.sellerReportedMl = input.sellerReportedMl;
        if (input.deliveryDate !== undefined) existing.deliveryDate = input.deliveryDate;
        if (input.dob !== undefined) existing.dob = input.dob;
        if (input.status !== undefined) existing.status = input.status;
        existing.updatedBy = req.user!._id;

        await existing.save({ session });

        if (statusChanged) {
          await BuffaloStatusHistoryModel.create(
            [
              {
                buffaloId: existing._id,
                status: input.status!,
                changedOn: input.statusChangedOn ?? todayIst,
                changedBy: req.user!._id,
              },
            ],
            { session },
          );
        }

        updatedBuffalo = existing.toObject() as BuffaloLean;
      });

      const [statusHistoryDocs, todayProds, motherDoc] = await Promise.all([
        BuffaloStatusHistoryModel.find({ buffaloId })
          .sort({ changedOn: -1, createdAt: -1 })
          .lean<BuffaloHistoryLean[]>()
          .exec(),
        BuffaloProductionModel.find({ buffaloId, date: todayIst })
          .select('session quantityMl')
          .lean<{ session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        updatedBuffalo.motherId
          ? BuffaloModel.findById(updatedBuffalo.motherId)
              .select('name')
              .lean<{ _id: Types.ObjectId; name: string }>()
              .exec()
          : Promise.resolve(null),
      ]);

      const actorIds: (Types.ObjectId | null)[] = [
        updatedBuffalo.createdBy,
        updatedBuffalo.updatedBy,
        ...statusHistoryDocs.map((h) => h.changedBy),
      ];
      const actorMap = await fetchActorNameMap(actorIds);

      let todayMorningMl: number | null = null;
      let todayEveningMl: number | null = null;
      for (const tp of todayProds) {
        if (tp.session === 'morning') todayMorningMl = tp.quantityMl;
        else todayEveningMl = tp.quantityMl;
      }

      res.status(200).json({
        buffalo: toDetailDTO(updatedBuffalo, {
          todayIst,
          todayMorningMl,
          todayEveningMl,
          motherName: motherDoc?.name ?? null,
          actorMap,
        }),
        statusHistory: statusHistoryDocs.map((h) => toHistoryDTO(h, actorMap)),
      });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// POST /admin/buffaloes/:buffaloId/state — Mark buffalo as sold or deceased (keeps all records)
buffaloesRouter.post(
  '/admin/buffaloes/:buffaloId/state',
  requireAuth,
  requireRole('admin'),
  validateBody(updateBuffaloStateSchema),
  async (req, res, next) => {
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const input = req.body as UpdateBuffaloStateInput;
      const todayIst = getIstDate();

      assertNotFuture(input.date, 'Date', todayIst);

      const buffalo = await BuffaloModel.findById(buffaloId).exec();
      if (!buffalo) {
        throw new HttpError(404, 'Buffalo not found', { code: 'NOT_FOUND' });
      }
      if (buffalo.state !== 'active') {
        throw new HttpError(
          409,
          `This buffalo is already marked as ${buffalo.state}.`,
          { code: 'BUFFALO_ALREADY_ARCHIVED' },
        );
      }

      buffalo.state = input.state;
      buffalo.stateDate = input.date ?? null;
      buffalo.stateReason = input.reason && input.reason.trim().length > 0 ? input.reason.trim() : null;
      buffalo.updatedBy = req.user!._id;
      await buffalo.save();

      const updatedObj = buffalo.toObject() as BuffaloLean;
      const actorMap = await fetchActorNameMap([updatedObj.createdBy, updatedObj.updatedBy]);
      const motherDoc = updatedObj.motherId
        ? await BuffaloModel.findById(updatedObj.motherId)
            .select('name')
            .lean<{ _id: Types.ObjectId; name: string }>()
            .exec()
        : null;

      res.status(200).json({
        buffalo: toDetailDTO(updatedObj, {
          todayIst,
          todayMorningMl: null,
          todayEveningMl: null,
          motherName: motherDoc?.name ?? null,
          actorMap,
        }),
      });
    } catch (err) {
      next(err);
    }
  },
);

// GET /buffaloes/:buffaloId/production?month=YYYY-MM — Admin & Buffalo worker (read-only)
buffaloesRouter.get(
  '/buffaloes/:buffaloId/production',
  requireAuth,
  requireRole('admin', 'buffalo'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const buffalo = await BuffaloModel.findById(buffaloId).lean<BuffaloLean>().exec();
      if (!buffalo) {
        throw new HttpError(404, 'Buffalo not found', { code: 'NOT_FOUND' });
      }
      if (req.user!.role === 'buffalo' && buffalo.state !== 'active') {
        throw new HttpError(403, 'Buffalo workers can only access active buffaloes.', {
          code: 'FORBIDDEN',
        });
      }

      const docs = await BuffaloProductionModel.find({ buffaloId, month })
        .sort({ date: -1, session: 1 })
        .lean<BuffaloProdLean[]>()
        .exec();

      const actorIds: (Types.ObjectId | null)[] = [];
      for (const d of docs) actorIds.push(d.createdBy, d.updatedBy);
      const actorMap = await fetchActorNameMap(actorIds);

      const entries: BuffaloProductionDTO[] = docs.map((d) =>
        toProductionDTO(d, buffalo.name, actorMap),
      );

      res.status(200).json({ buffaloId: buffaloId.toString(), month, entries });
    } catch (err) {
      next(err);
    }
  },
);

// POST /buffaloes/:buffaloId/production — Admin (past/today) or Buffalo worker (TODAY IST only)
buffaloesRouter.post(
  '/buffaloes/:buffaloId/production',
  requireAuth,
  requireRole('admin', 'buffalo'),
  validateBody(createBuffaloProductionSchema),
  async (req, res, next) => {
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const input = req.body as CreateBuffaloProductionInput;
      const todayIst = getIstDate();

      const buffalo = await BuffaloModel.findById(buffaloId).lean<BuffaloLean>().exec();
      if (!buffalo) {
        throw new HttpError(404, 'Buffalo not found', { code: 'NOT_FOUND' });
      }
      if (buffalo.state !== 'active') {
        throw new HttpError(400, 'Cannot record production for a sold or deceased buffalo.', {
          code: 'BUFFALO_INACTIVE',
        });
      }

      if (req.user!.role === 'buffalo') {
        if (input.date && input.date !== todayIst) {
          throw new HttpError(403, 'Buffalo workers can only add today’s milk production.', {
            code: 'TODAY_ONLY',
          });
        }
      }

      const targetDate = req.user!.role === 'buffalo' ? todayIst : (input.date ?? todayIst);
      if (isFutureIstDate(targetDate)) {
        throw new HttpError(400, 'Future dates are not allowed.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const dup = await BuffaloProductionModel.findOne({
        buffaloId,
        date: targetDate,
        session: input.session,
      })
        .lean()
        .exec();
      if (dup) {
        throw new HttpError(
          409,
          `${input.session === 'morning' ? 'Morning' : 'Evening'} milk is already recorded for ${buffalo.name} on ${targetDate}.`,
          { code: 'DUPLICATE_PRODUCTION_ENTRY' },
        );
      }

      const created = await BuffaloProductionModel.create({
        buffaloId,
        date: targetDate,
        month: targetDate.slice(0, 7),
        session: input.session,
        quantityMl: input.quantityMl,
        createdBy: req.user!._id,
        updatedBy: null,
      });

      const actorMap = await fetchActorNameMap([created.createdBy]);
      const entry = toProductionDTO(
        created.toObject() as BuffaloProdLean,
        buffalo.name,
        actorMap,
      );

      res.status(201).json({ entry });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        next(
          new HttpError(409, 'Production is already recorded for this buffalo, date, and session.', {
            code: 'DUPLICATE_PRODUCTION_ENTRY',
          }),
        );
        return;
      }
      next(err);
    }
  },
);

// PATCH /admin/buffalo-production/:entryId — Admin edits a past or today's entry
buffaloesRouter.patch(
  '/admin/buffalo-production/:entryId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateBuffaloProductionSchema),
  async (req, res, next) => {
    try {
      const entryId = parseObjectId(req.params.entryId, 'production entry ID');
      const input = req.body as UpdateBuffaloProductionInput;
      const todayIst = getIstDate();

      assertNotFuture(input.date, 'Production date', todayIst);

      const entryDoc = await BuffaloProductionModel.findById(entryId).exec();
      if (!entryDoc) {
        throw new HttpError(404, 'Production entry not found', { code: 'NOT_FOUND' });
      }

      const nextDate = input.date ?? entryDoc.date;
      const nextSession = input.session ?? entryDoc.session;

      if (nextDate !== entryDoc.date || nextSession !== entryDoc.session) {
        const dup = await BuffaloProductionModel.findOne({
          _id: { $ne: entryDoc._id },
          buffaloId: entryDoc.buffaloId,
          date: nextDate,
          session: nextSession,
        })
          .lean()
          .exec();
        if (dup) {
          throw new HttpError(
            409,
            `${nextSession === 'morning' ? 'Morning' : 'Evening'} milk is already recorded for ${nextDate}.`,
            { code: 'DUPLICATE_PRODUCTION_ENTRY' },
          );
        }
      }

      entryDoc.date = nextDate;
      entryDoc.month = nextDate.slice(0, 7);
      entryDoc.session = nextSession;
      if (input.quantityMl !== undefined) entryDoc.quantityMl = input.quantityMl;
      entryDoc.updatedBy = req.user!._id;
      await entryDoc.save();

      const buffalo = await BuffaloModel.findById(entryDoc.buffaloId)
        .select('name')
        .lean<{ name: string }>()
        .exec();
      const actorMap = await fetchActorNameMap([entryDoc.createdBy, entryDoc.updatedBy]);

      res.status(200).json({
        entry: toProductionDTO(
          entryDoc.toObject() as BuffaloProdLean,
          buffalo?.name ?? 'Buffalo',
          actorMap,
        ),
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        next(
          new HttpError(409, 'Production is already recorded for this buffalo, date, and session.', {
            code: 'DUPLICATE_PRODUCTION_ENTRY',
          }),
        );
        return;
      }
      next(err);
    }
  },
);

// DELETE /admin/buffalo-production/:entryId — Admin deletes a production entry
buffaloesRouter.delete(
  '/admin/buffalo-production/:entryId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const entryId = parseObjectId(req.params.entryId, 'production entry ID');
      const deleted = await BuffaloProductionModel.findByIdAndDelete(entryId).exec();
      if (!deleted) {
        throw new HttpError(404, 'Production entry not found', { code: 'NOT_FOUND' });
      }
      res.status(200).json({ ok: true, deletedId: entryId.toString() });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/buffaloes/:buffaloId/calves — Admin adds a current calf (at most one current calf)
buffaloesRouter.post(
  '/admin/buffaloes/:buffaloId/calves',
  requireAuth,
  requireRole('admin'),
  validateBody(createCalfSchema),
  async (req, res, next) => {
    try {
      const buffaloId = parseObjectId(req.params.buffaloId, 'buffalo ID');
      const input = req.body as CreateCalfInput;
      const todayIst = getIstDate();

      assertNotFuture(input.dob, 'Calf date of birth', todayIst);

      const mother = await BuffaloModel.findById(buffaloId).lean<BuffaloLean>().exec();
      if (!mother) {
        throw new HttpError(404, 'Mother buffalo not found', { code: 'NOT_FOUND' });
      }
      if (mother.state !== 'active') {
        throw new HttpError(400, 'Cannot add a calf to a sold or deceased buffalo.', {
          code: 'BUFFALO_INACTIVE',
        });
      }

      const existingCurrent = await CalfModel.findOne({ motherId: buffaloId, isGrown: false })
        .lean()
        .exec();
      if (existingCurrent) {
        throw new HttpError(
          409,
          `${mother.name} already has a current calf (${existingCurrent.name}). Mark it as grown first.`,
          { code: 'CURRENT_CALF_EXISTS' },
        );
      }

      const created = await CalfModel.create({
        motherId: buffaloId,
        name: input.name,
        dob: input.dob,
        sex: input.sex,
        isGrown: false,
        grownOn: null,
        promotedBuffaloId: null,
      });

      res.status(201).json({
        calf: toCalfDTO(created.toObject() as CalfLean, new Map()),
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        next(
          new HttpError(
            409,
            'This buffalo already has a current calf. Mark it as grown first.',
            { code: 'CURRENT_CALF_EXISTS' },
          ),
        );
        return;
      }
      next(err);
    }
  },
);

// POST /admin/calves/:calfId/mark-grown — Move current calf to mother's grown-calf history
buffaloesRouter.post(
  '/admin/calves/:calfId/mark-grown',
  requireAuth,
  requireRole('admin'),
  validateBody(markCalfGrownSchema),
  async (req, res, next) => {
    try {
      const calfId = parseObjectId(req.params.calfId, 'calf ID');
      const input = req.body as MarkCalfGrownInput;
      const todayIst = getIstDate();

      assertNotFuture(input.grownOn, 'Grown date', todayIst);

      const updated = await CalfModel.findOneAndUpdate(
        { _id: calfId, isGrown: false },
        { $set: { isGrown: true, grownOn: input.grownOn ?? todayIst } },
        { returnDocument: 'after' },
      )
        .lean<CalfLean>()
        .exec();

      if (!updated) {
        const exists = await CalfModel.findById(calfId).select('isGrown').lean().exec();
        if (!exists) {
          throw new HttpError(404, 'Calf not found', { code: 'NOT_FOUND' });
        }
        throw new HttpError(409, 'This calf is already marked as grown.', {
          code: 'CALF_ALREADY_GROWN',
        });
      }

      res.status(200).json({ calf: toCalfDTO(updated, new Map()) });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/calves/:calfId/promote — Promote grown female calf to main Buffaloes list (atomic)
buffaloesRouter.post(
  '/admin/calves/:calfId/promote',
  requireAuth,
  requireRole('admin'),
  validateBody(promoteCalfSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const calfId = parseObjectId(req.params.calfId, 'calf ID');
      const input = req.body as PromoteCalfInput;
      const todayIst = getIstDate();

      let promotedCalf!: CalfLean;
      let createdBuffalo!: BuffaloLean;
      let motherName: string | null = null;

      await session.withTransaction(async () => {
        const calf = await CalfModel.findById(calfId).session(session).exec();
        if (!calf) {
          throw new HttpError(404, 'Calf not found', { code: 'NOT_FOUND' });
        }
        if (!calf.isGrown) {
          throw new HttpError(400, 'Mark the calf as grown before adding it to the main list.', {
            code: 'CALF_NOT_GROWN',
          });
        }
        if (calf.sex !== 'female') {
          throw new HttpError(400, 'Only grown female calves can be promoted to the Buffaloes list.', {
            code: 'MALE_CALF_CANNOT_PROMOTE',
          });
        }
        if (calf.promotedBuffaloId) {
          throw new HttpError(409, 'This calf has already been promoted to the Buffaloes list.', {
            code: 'CALF_ALREADY_PROMOTED',
          });
        }

        const mother = await BuffaloModel.findById(calf.motherId)
          .select('name breed')
          .session(session)
          .lean<{ _id: Types.ObjectId; name: string; breed: string }>()
          .exec();
        motherName = mother?.name ?? null;

        const [newBuffalo] = await BuffaloModel.create(
          [
            {
              name: calf.name,
              breed: input.breed ?? mother?.breed ?? 'Unknown',
              sellerReportedMl: input.sellerReportedMl ?? 0,
              deliveryDate: null,
              dob: calf.dob,
              motherId: calf.motherId,
              status: input.status ?? 'dry',
              state: 'active',
              stateDate: null,
              stateReason: null,
              createdBy: req.user!._id,
              updatedBy: null,
            },
          ],
          { session },
        );

        const claimed = await CalfModel.findOneAndUpdate(
          {
            _id: calf._id,
            isGrown: true,
            sex: 'female',
            promotedBuffaloId: null,
          },
          { $set: { promotedBuffaloId: newBuffalo!._id } },
          { returnDocument: 'after', session },
        )
          .lean<CalfLean>()
          .exec();

        if (!claimed) {
          throw new HttpError(409, 'This calf has already been promoted to the Buffaloes list.', {
            code: 'CALF_ALREADY_PROMOTED',
          });
        }

        await BuffaloStatusHistoryModel.create(
          [
            {
              buffaloId: newBuffalo!._id,
              status: input.status ?? 'dry',
              changedOn: todayIst,
              changedBy: req.user!._id,
            },
          ],
          { session },
        );

        promotedCalf = claimed;
        createdBuffalo = newBuffalo!.toObject() as BuffaloLean;
      });

      const actorMap = await fetchActorNameMap([createdBuffalo.createdBy]);
      const promotedNameMap = new Map([[createdBuffalo._id.toString(), createdBuffalo.name]]);

      res.status(201).json({
        calf: toCalfDTO(promotedCalf, promotedNameMap),
        buffalo: toDetailDTO(createdBuffalo, {
          todayIst,
          todayMorningMl: null,
          todayEveningMl: null,
          motherName,
          actorMap,
        }),
      });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);
