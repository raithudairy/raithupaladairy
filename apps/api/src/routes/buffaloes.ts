import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  BUFFALO_STATES,
  createBuffaloProductionSchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  monthQuerySchema,
  objectIdSchema,
  type BuffaloProductionDTO,
  type BuffaloState,
  type CreateBuffaloProductionInput,
  type MinimalBuffaloDTO,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BuffaloModel, type IBuffalo } from '../models/Buffalo.js';
import { BuffaloProductionModel, type IBuffaloProduction } from '../models/BuffaloProduction.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

/**
 * Minimal Buffalo routes for Phase 4A (Buffalo worker dashboard & today's production).
 * Full Admin Buffalo CRUD, calves, promotion & sold/deceased management arrive in Phase 5.
 */
export const buffaloesRouter = Router();

type BuffaloLean = IBuffalo & { _id: Types.ObjectId };
type BuffaloProdLean = IBuffaloProduction & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

// GET /buffaloes?state=active|sold|deceased — Buffalo workers strictly see active list only
buffaloesRouter.get(
  '/buffaloes',
  requireAuth,
  requireRole('admin', 'buffalo'),
  async (req, res, next) => {
    try {
      const requested = typeof req.query.state === 'string' ? req.query.state : 'active';
      const validState: BuffaloState = BUFFALO_STATES.includes(requested as BuffaloState)
        ? (requested as BuffaloState)
        : 'active';

      // Enforce active-only for buffalo workers regardless of query param
      const effectiveState: BuffaloState =
        req.user!.role === 'buffalo' ? 'active' : validState;
      const todayIst = getIstDate();

      const docs = await BuffaloModel.find({ state: effectiveState })
        .sort({ name: 1 })
        .lean<BuffaloLean[]>()
        .exec();

      const ids = docs.map((d) => d._id);
      const todayProds =
        ids.length > 0
          ? await BuffaloProductionModel.find({ buffaloId: { $in: ids }, date: todayIst })
              .select('buffaloId session quantityMl')
              .lean<{ buffaloId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }[]>()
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

      const buffaloes: MinimalBuffaloDTO[] = docs.map((b) => {
        const today = prodMap.get(b._id.toString()) ?? { morning: null, evening: null };
        return {
          id: b._id.toString(),
          name: b.name,
          breed: b.breed,
          status: b.status,
          state: b.state,
          todayMorningMl: today.morning,
          todayEveningMl: today.evening,
        };
      });

      res.status(200).json({ todayIst, state: effectiveState, buffaloes });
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

      const entries: BuffaloProductionDTO[] = docs.map((d) => ({
        id: d._id.toString(),
        buffaloId: d.buffaloId.toString(),
        buffaloName: buffalo.name,
        date: d.date,
        month: d.month,
        session: d.session,
        quantityMl: d.quantityMl,
        addedBy: toActorRef(d.createdBy, actorMap),
        editedBy: toActorRef(d.updatedBy, actorMap),
        createdAt: new Date(d.createdAt).toISOString(),
        updatedAt: new Date(d.updatedAt).toISOString(),
      }));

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
      const entry: BuffaloProductionDTO = {
        id: created._id.toString(),
        buffaloId: created.buffaloId.toString(),
        buffaloName: buffalo.name,
        date: created.date,
        month: created.month,
        session: created.session,
        quantityMl: created.quantityMl,
        addedBy: toActorRef(created.createdBy, actorMap),
        editedBy: null,
        createdAt: new Date(created.createdAt).toISOString(),
        updatedAt: new Date(created.updatedAt).toISOString(),
      };

      res.status(201).json({ entry });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: unknown }).code === 11000
      ) {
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
