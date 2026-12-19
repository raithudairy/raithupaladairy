import { Router } from 'express';
import type { Types } from 'mongoose';
import {
  getIstMonth,
  milkPriceQuerySchema,
  updateMilkPriceSchema,
  type MilkPriceHistoryEntry,
  type MilkPriceResponse,
  type UpdateMilkPriceInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { MilkPriceModel } from '../models/MilkPrice.js';
import { UserModel } from '../models/User.js';

export const milkPriceRouter = Router();

milkPriceRouter.get(
  '/settings/milk-price',
  requireAuth,
  requireRole('admin', 'customer', 'delivery'),
  validateQuery(milkPriceQuerySchema),
  async (req, res, next) => {
    try {
      const currentIstMonth = getIstMonth();
      const requestedMonth =
        (req.query as { month?: string }).month ?? currentIstMonth;

      // Exact row for requested month, or inherit the latest earlier month
      const row = await MilkPriceModel.findOne({ month: { $lte: requestedMonth } })
        .sort({ month: -1 })
        .lean()
        .exec();

      const response: MilkPriceResponse = {
        month: requestedMonth,
        currentIstMonth,
        pricePaisePerLitre: row ? row.pricePaisePerLitre : null,
        isInherited: Boolean(row && row.month !== requestedMonth),
        effectiveMonth: row ? row.month : null,
        setAt: row ? new Date(row.setAt).toISOString() : null,
      };

      if (req.user!.role === 'admin') {
        const recent = await MilkPriceModel.find({})
          .sort({ month: -1 })
          .limit(12)
          .lean()
          .exec();

        const actorIds = Array.from(new Set(recent.map((r) => r.setBy.toString())));
        const actors =
          actorIds.length > 0
            ? await UserModel.find({ _id: { $in: actorIds } })
                .select('_id name')
                .lean<{ _id: Types.ObjectId; name: string }[]>()
                .exec()
            : [];
        const actorMap = new Map(actors.map((a) => [a._id.toString(), a.name]));

        const history: MilkPriceHistoryEntry[] = recent.map((r) => ({
          month: r.month,
          pricePaisePerLitre: r.pricePaisePerLitre,
          setAt: new Date(r.setAt).toISOString(),
          setBy: {
            id: r.setBy.toString(),
            name: actorMap.get(r.setBy.toString()) ?? 'Admin',
          },
        }));
        response.history = history;
      }

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

milkPriceRouter.put(
  '/settings/milk-price',
  requireAuth,
  requireRole('admin'),
  validateBody(updateMilkPriceSchema),
  async (req, res, next) => {
    try {
      const currentIstMonth = getIstMonth();
      const { pricePaisePerLitre, month } = req.body as UpdateMilkPriceInput;
      const targetMonth = month ?? currentIstMonth;

      if (targetMonth > currentIstMonth) {
        throw new HttpError(
          400,
          `Milk price cannot be set for a future month (${targetMonth}).`,
          { code: 'FUTURE_MONTH_FORBIDDEN' },
        );
      }

      // Spec rule: past months that already have a saved price are immutable.
      // Only allow setting the initial price for a past month that has no row yet (e.g. backfilling before first bill).
      if (targetMonth < currentIstMonth) {
        const existing = await MilkPriceModel.findOne({ month: targetMonth })
          .select('_id')
          .lean()
          .exec();
        if (existing) {
          throw new HttpError(
            400,
            `Milk price can only be updated for the current month (${currentIstMonth}). Past months cannot be changed.`,
            { code: 'PAST_MONTH_IMMUTABLE' },
          );
        }
      }

      const now = new Date();
      const updated = await MilkPriceModel.findOneAndUpdate(
        { month: targetMonth },
        {
          $set: {
            pricePaisePerLitre,
            setBy: req.user!._id,
            setAt: now,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
        .lean()
        .exec();

      const recent = await MilkPriceModel.find({})
        .sort({ month: -1 })
        .limit(12)
        .lean()
        .exec();

      const actorIds = Array.from(new Set(recent.map((r) => r.setBy.toString())));
      const actors =
        actorIds.length > 0
          ? await UserModel.find({ _id: { $in: actorIds } })
              .select('_id name')
              .lean<{ _id: Types.ObjectId; name: string }[]>()
              .exec()
          : [];
      const actorMap = new Map(actors.map((a) => [a._id.toString(), a.name]));

      const response: MilkPriceResponse = {
        month: targetMonth,
        currentIstMonth,
        pricePaisePerLitre: updated.pricePaisePerLitre,
        isInherited: false,
        effectiveMonth: updated.month,
        setAt: new Date(updated.setAt).toISOString(),
        history: recent.map((r) => ({
          month: r.month,
          pricePaisePerLitre: r.pricePaisePerLitre,
          setAt: new Date(r.setAt).toISOString(),
          setBy: {
            id: r.setBy.toString(),
            name: actorMap.get(r.setBy.toString()) ?? 'Admin',
          },
        })),
      };

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);
