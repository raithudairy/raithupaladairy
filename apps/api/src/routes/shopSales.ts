import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  computeMilkAmountPaise,
  createShopSaleSchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  shopSalesQuerySchema,
  updateShopSaleSchema,
  type CreateShopSaleInput,
  type MilkSession,
  type ShopSaleDTO,
  type ShopSalesDaySummary,
  type ShopSalesPeriodSummary,
  type ShopSalesQuery,
  type ShopSalesResponse,
  type UpdateShopSaleInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ShopSaleModel, type IShopSale } from '../models/ShopSale.js';
import { getEffectiveMilkPrice } from '../services/billingService.js';
import { getGlobalSettings } from '../services/settingsService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const shopSalesRouter = Router();

function emptySummary(): ShopSalesPeriodSummary {
  return {
    totalMl: 0,
    totalAmountPaise: 0,
    cashPaise: 0,
    upiPaise: 0,
    cashMl: 0,
    upiMl: 0,
    entryCount: 0,
  };
}

function getDefaultIstSession(eveningStartHourIst: number, eveningStartMinuteIst: number): MilkSession {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const nowMinutes = (hour % 24) * 60 + minute;
  const cutoffMinutes = eveningStartHourIst * 60 + eveningStartMinuteIst;
  return nowMinutes >= cutoffMinutes ? 'evening' : 'morning';
}

function aggregateSummary(
  rows: Array<{
    quantityMl: number;
    amountPaise: number;
    paymentMethod: 'cash' | 'upi';
  }>,
): ShopSalesPeriodSummary {
  const summary = emptySummary();
  for (const row of rows) {
    summary.totalMl += row.quantityMl;
    summary.totalAmountPaise += row.amountPaise;
    summary.entryCount += 1;
    if (row.paymentMethod === 'cash') {
      summary.cashPaise += row.amountPaise;
      summary.cashMl += row.quantityMl;
    } else {
      summary.upiPaise += row.amountPaise;
      summary.upiMl += row.quantityMl;
    }
  }
  return summary;
}

function toShopSaleDto(
  doc: IShopSale & { _id: Types.ObjectId },
  actorMap: Map<string, string>,
): ShopSaleDTO {
  return {
    id: doc._id.toString(),
    date: doc.date,
    month: doc.month,
    session: doc.session,
    quantityMl: doc.quantityMl,
    pricePaisePerLitre: doc.pricePaisePerLitre,
    amountPaise: doc.amountPaise,
    paymentMethod: doc.paymentMethod,
    recordedBy: toActorRef(doc.recordedBy, actorMap),
    updatedBy: toActorRef(doc.updatedBy, actorMap),
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

// GET /admin/shop-sales?month=YYYY-MM&date=YYYY-MM-DD&page=1&limit=50
shopSalesRouter.get(
  '/admin/shop-sales',
  requireAuth,
  requireRole('admin'),
  validateQuery(shopSalesQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const q = req.query as unknown as ShopSalesQuery;
      const month = q.month ?? getIstMonth();
      const filter: Record<string, unknown> = { month };
      if (q.date) {
        filter.date = q.date;
      }

      const skip = (q.page - 1) * q.limit;

      const [pricePaisePerLitre, todayRows, monthRows, pageDocs, total] = await Promise.all([
        getEffectiveMilkPrice(month),
        ShopSaleModel.find({ date: todayIst })
          .select('quantityMl amountPaise paymentMethod')
          .lean<Array<{ quantityMl: number; amountPaise: number; paymentMethod: 'cash' | 'upi' }>>()
          .exec(),
        ShopSaleModel.find({ month })
          .select('date quantityMl amountPaise paymentMethod')
          .lean<Array<{ date: string; quantityMl: number; amountPaise: number; paymentMethod: 'cash' | 'upi' }>>()
          .exec(),
        ShopSaleModel.find(filter)
          .sort({ date: -1, createdAt: -1 })
          .skip(skip)
          .limit(q.limit)
          .lean<Array<IShopSale & { _id: Types.ObjectId }>>()
          .exec(),
        ShopSaleModel.countDocuments(filter).exec(),
      ]);

      const actorIds: Array<Types.ObjectId | null | undefined> = [];
      for (const d of pageDocs) {
        actorIds.push(d.recordedBy, d.updatedBy);
      }
      const actorMap = await fetchActorNameMap(actorIds);

      const byDayMap = new Map<string, ShopSalesDaySummary>();
      for (const row of monthRows) {
        const cur = byDayMap.get(row.date) ?? {
          date: row.date,
          totalMl: 0,
          totalAmountPaise: 0,
          cashPaise: 0,
          upiPaise: 0,
          entryCount: 0,
        };
        cur.totalMl += row.quantityMl;
        cur.totalAmountPaise += row.amountPaise;
        cur.entryCount += 1;
        if (row.paymentMethod === 'cash') cur.cashPaise += row.amountPaise;
        else cur.upiPaise += row.amountPaise;
        byDayMap.set(row.date, cur);
      }
      const byDay = Array.from(byDayMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      const response: ShopSalesResponse = {
        todayIst,
        month,
        pricePaisePerLitre,
        todaySummary: aggregateSummary(todayRows),
        monthSummary: aggregateSummary(monthRows),
        byDay,
        items: pageDocs.map((d) => toShopSaleDto(d, actorMap)),
        total,
        page: q.page,
        limit: q.limit,
      };

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/shop-sales
shopSalesRouter.post(
  '/admin/shop-sales',
  requireAuth,
  requireRole('admin'),
  validateBody(createShopSaleSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateShopSaleInput;
      const todayIst = getIstDate();
      const date = body.date ?? todayIst;

      if (isFutureIstDate(date)) {
        throw new HttpError(400, 'Cannot record shop milk sales for a future date.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const month = date.slice(0, 7);
      const pricePaisePerLitre = await getEffectiveMilkPrice(month);
      if (pricePaisePerLitre === null) {
        throw new HttpError(
          400,
          `Set the global milk price for ${month} in Global settings before adding shop sales.`,
          { code: 'MILK_PRICE_NOT_SET' },
        );
      }

      let session: MilkSession;
      if (body.session) {
        session = body.session;
      } else {
        const settings = await getGlobalSettings();
        session = getDefaultIstSession(
          settings.eveningStartHourIst,
          settings.eveningStartMinuteIst,
        );
      }

      const amountPaise = computeMilkAmountPaise(body.quantityMl, pricePaisePerLitre);
      const created = await ShopSaleModel.create({
        date,
        month,
        session,
        quantityMl: body.quantityMl,
        pricePaisePerLitre,
        amountPaise,
        paymentMethod: body.paymentMethod,
        recordedBy: req.user!._id,
        updatedBy: null,
      });

      const actorMap = await fetchActorNameMap([created.recordedBy]);
      res.status(201).json(toShopSaleDto(created.toObject(), actorMap));
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/shop-sales/:id
shopSalesRouter.patch(
  '/admin/shop-sales/:id',
  requireAuth,
  requireRole('admin'),
  validateBody(updateShopSaleSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid shop sale ID');
      }

      const existing = await ShopSaleModel.findById(id).exec();
      if (!existing) {
        throw new HttpError(404, 'Shop sale not found');
      }

      const body = req.body as UpdateShopSaleInput;
      const nextDate = body.date ?? existing.date;
      if (isFutureIstDate(nextDate)) {
        throw new HttpError(400, 'Cannot set a shop milk sale to a future date.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const nextMonth = nextDate.slice(0, 7);
      let nextPrice = existing.pricePaisePerLitre;
      if (nextMonth !== existing.month) {
        const effectivePrice = await getEffectiveMilkPrice(nextMonth);
        if (effectivePrice === null) {
          throw new HttpError(
            400,
            `Set the global milk price for ${nextMonth} in Global settings first.`,
            { code: 'MILK_PRICE_NOT_SET' },
          );
        }
        nextPrice = effectivePrice;
      }

      const nextQuantityMl = body.quantityMl ?? existing.quantityMl;
      existing.date = nextDate;
      existing.month = nextMonth;
      if (body.session !== undefined) existing.session = body.session;
      existing.quantityMl = nextQuantityMl;
      existing.pricePaisePerLitre = nextPrice;
      existing.amountPaise = computeMilkAmountPaise(nextQuantityMl, nextPrice);
      if (body.paymentMethod !== undefined) existing.paymentMethod = body.paymentMethod;
      existing.updatedBy = req.user!._id;

      await existing.save();

      const actorMap = await fetchActorNameMap([existing.recordedBy, existing.updatedBy]);
      res.status(200).json(toShopSaleDto(existing.toObject(), actorMap));
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/shop-sales/:id
shopSalesRouter.delete(
  '/admin/shop-sales/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid shop sale ID');
      }

      const deleted = await ShopSaleModel.findByIdAndDelete(id).exec();
      if (!deleted) {
        throw new HttpError(404, 'Shop sale not found');
      }

      res.status(200).json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  },
);
