import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  bulkMilkEntriesSchema,
  computeMilkAmountPaise,
  deliveryMilkEntrySchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  monthQuerySchema,
  objectIdSchema,
  updateMilkEntrySchema,
  type BasicCustomerDTO,
  type BulkMilkEntriesInput,
  type CustomerMilkEntriesResponse,
  type DeliveryMilkEntryInput,
  type MilkEntryDTO,
  type UpdateMilkEntryInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { CustomerMilkEntryModel, type ICustomerMilkEntry } from '../models/CustomerMilkEntry.js';
import { UserModel } from '../models/User.js';
import {
  getEffectiveCustomerMilkPrice,
  getEffectiveMilkPrice,
} from '../services/billingService.js';
import {
  notifyAdminBulkMilkEntry,
  notifyDeliveryMilkEntry,
} from '../services/notificationService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const milkEntriesRouter = Router();

type MilkEntryLean = ICustomerMilkEntry & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

function assertCanReadCustomer(actor: NonNullable<Express.Request['user']>, customerId: Types.ObjectId) {
  if (actor.role === 'admin' || actor.role === 'delivery') return;
  if (actor.role === 'customer' && actor._id.equals(customerId)) return;
  throw new HttpError(403, 'You do not have permission to view these records', {
    code: 'FORBIDDEN',
  });
}

function duplicateSessionMessage(session: 'morning' | 'evening'): string {
  return session === 'morning'
    ? 'Morning milk is already recorded for this customer today.'
    : 'Evening milk is already recorded for this customer today.';
}

async function hydrateEntryDTOs(
  entries: MilkEntryLean[],
  pricePaisePerLitre: number | null,
): Promise<MilkEntryDTO[]> {
  const actorIds: (Types.ObjectId | null)[] = [];
  for (const e of entries) {
    actorIds.push(e.createdBy, e.updatedBy);
  }
  const actorMap = await fetchActorNameMap(actorIds);
  return entries.map((e) => ({
    id: e._id.toString(),
    customerId: e.customerId.toString(),
    date: e.date,
    month: e.month,
    session: e.session,
    quantityMl: e.quantityMl,
    amountPaise:
      pricePaisePerLitre !== null ? computeMilkAmountPaise(e.quantityMl, pricePaisePerLitre) : null,
    addedBy: toActorRef(e.createdBy, actorMap),
    editedBy: toActorRef(e.updatedBy, actorMap),
    createdAt: new Date(e.createdAt).toISOString(),
    updatedAt: new Date(e.updatedAt).toISOString(),
  }));
}

// GET /customers — active customers basic list (Admin & Delivery picker)
milkEntriesRouter.get(
  '/customers',
  requireAuth,
  requireRole('admin', 'delivery'),
  async (req, res, next) => {
    try {
      const filter: Record<string, unknown> = { role: 'customer', isActive: true };
      if (req.user!.role === 'delivery') {
        filter.customerType = { $ne: 'bulk' };
      }
      const docs = await UserModel.find(filter)
        .select('_id name phone isActive')
        .sort({ name: 1 })
        .lean<{ _id: Types.ObjectId; name: string; phone: string; isActive: boolean }[]>()
        .exec();

      const customers: BasicCustomerDTO[] = docs.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        phone: d.phone,
        isActive: d.isActive,
      }));
      res.status(200).json({ customers });
    } catch (err) {
      next(err);
    }
  },
);

// GET /customers/:customerId/milk-entries?month=YYYY-MM
milkEntriesRouter.get(
  '/customers/:customerId/milk-entries',
  requireAuth,
  requireRole('admin', 'delivery', 'customer'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      assertCanReadCustomer(req.user!, customerId);

      const month = (req.query as { month?: string }).month ?? getIstMonth();
      const [entries, { pricePaisePerLitre }] = await Promise.all([
        CustomerMilkEntryModel.find({ customerId, month })
          .sort({ date: -1, session: 1 })
          .lean<MilkEntryLean[]>()
          .exec(),
        getEffectiveCustomerMilkPrice(customerId, month),
      ]);

      let totalMl = 0;
      let morningMl = 0;
      let eveningMl = 0;
      for (const e of entries) {
        totalMl += e.quantityMl;
        if (e.session === 'morning') morningMl += e.quantityMl;
        else eveningMl += e.quantityMl;
      }

      const hydrated = await hydrateEntryDTOs(entries, pricePaisePerLitre);
      const response: CustomerMilkEntriesResponse = {
        customerId: customerId.toString(),
        month,
        pricePaisePerLitre,
        totalMl,
        morningMl,
        eveningMl,
        estimatedChargesPaise:
          pricePaisePerLitre !== null ? computeMilkAmountPaise(totalMl, pricePaisePerLitre) : null,
        entries: hydrated,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /customers/:customerId/milk-entries/bulk — Admin multi-day transaction
milkEntriesRouter.post(
  '/customers/:customerId/milk-entries/bulk',
  requireAuth,
  requireRole('admin'),
  validateBody(bulkMilkEntriesSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      const { session: milkSession, quantityMl, dates } = req.body as BulkMilkEntriesInput;
      const uniqueDates = Array.from(new Set(dates)).sort();

      const futureDates = uniqueDates.filter((d) => isFutureIstDate(d));
      if (futureDates.length > 0) {
        throw new HttpError(
          400,
          `Future dates are not allowed: ${futureDates.join(', ')}`,
          { code: 'FUTURE_DATE_FORBIDDEN' },
        );
      }

      const customer = await UserModel.findOne({ _id: customerId, role: 'customer' })
        .select('_id')
        .lean()
        .exec();
      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      let createdDocs: MilkEntryLean[] = [];
      let conflictingDates: string[] = [];

      await session.withTransaction(async () => {
        const existing = await CustomerMilkEntryModel.find({
          customerId,
          session: milkSession,
          date: { $in: uniqueDates },
        })
          .select('date')
          .session(session)
          .lean<{ date: string }[]>()
          .exec();

        if (existing.length > 0) {
          conflictingDates = existing.map((e) => e.date).sort();
          throw new HttpError(
            409,
            `${milkSession === 'morning' ? 'Morning' : 'Evening'} milk is already recorded for: ${conflictingDates.join(', ')}`,
            { code: 'DUPLICATE_MILK_ENTRY' },
          );
        }

        const inserted = await CustomerMilkEntryModel.insertMany(
          uniqueDates.map((date) => ({
            customerId,
            date,
            month: date.slice(0, 7),
            session: milkSession,
            quantityMl,
            createdBy: req.user!._id,
            updatedBy: null,
          })),
          { session },
        );

        createdDocs = inserted.map((d) => d.toObject() as MilkEntryLean);
      });

      await notifyAdminBulkMilkEntry({
        customerId,
        session: milkSession,
        quantityMl,
        dates: uniqueDates,
      });

      const firstMonth = uniqueDates[0]!.slice(0, 7);
      const { pricePaisePerLitre: price } = await getEffectiveCustomerMilkPrice(
        customerId,
        firstMonth,
      );
      const hydrated = await hydrateEntryDTOs(createdDocs, price);
      res.status(201).json({
        createdCount: hydrated.length,
        entries: hydrated,
      });
    } catch (err) {
      if (err instanceof HttpError && err.code === 'DUPLICATE_MILK_ENTRY') {
        // Include conflictingDates directly in error body for UI highlighting
        const msg = err.message;
        const datesPart = msg.split(': ')[1] ?? '';
        const conflicts = datesPart ? datesPart.split(', ').filter(Boolean) : [];
        res.status(409).json({
          error: {
            statusCode: 409,
            code: 'DUPLICATE_MILK_ENTRY',
            message: err.message,
            conflictingDates: conflicts,
          },
        });
        return;
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: unknown }).code === 11000
      ) {
        res.status(409).json({
          error: {
            statusCode: 409,
            code: 'DUPLICATE_MILK_ENTRY',
            message: 'One or more selected dates already have a milk entry for this session.',
          },
        });
        return;
      }
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// POST /delivery/milk-entries — Delivery person adds TODAY (server IST) only
milkEntriesRouter.post(
  '/delivery/milk-entries',
  requireAuth,
  requireRole('delivery'),
  validateBody(deliveryMilkEntrySchema),
  async (req, res, next) => {
    try {
      const {
        customerId: rawCustomerId,
        session: milkSession,
        quantityMl,
        clientRequestId,
        queuedDateIst,
      } = req.body as DeliveryMilkEntryInput;
      const customerId = new mongoose.Types.ObjectId(rawCustomerId);

      const todayIst = getIstDate();
      const month = todayIst.slice(0, 7);

      // Idempotent offline retry: if this exact clientRequestId was already saved by this worker,
      // return the existing entry (200) with no duplicate row and no duplicate notification.
      if (clientRequestId) {
        const replayed = await CustomerMilkEntryModel.findOne({
          createdBy: req.user!._id,
          clientRequestId,
        })
          .lean<MilkEntryLean>()
          .exec();
        if (replayed) {
          const price = await getEffectiveMilkPrice(replayed.month);
          const [entry] = await hydrateEntryDTOs([replayed], price);
          res.status(200).json({ entry, deduplicated: true });
          return;
        }
      }

      // Per spec §8: reject queued offline entries whose date is no longer today in IST
      if (queuedDateIst && queuedDateIst !== todayIst) {
        throw new HttpError(
          400,
          `This queued entry is from ${queuedDateIst}, which is no longer today (${todayIst} IST). It was not saved.`,
          { code: 'DATE_EXPIRED' },
        );
      }

      const customer = await UserModel.findOne({
        _id: customerId,
        role: 'customer',
        isActive: true,
      })
        .select('_id name')
        .lean()
        .exec();
      if (!customer) {
        throw new HttpError(404, 'Active customer not found', { code: 'NOT_FOUND' });
      }

      const existing = await CustomerMilkEntryModel.findOne({
        customerId,
        date: todayIst,
        session: milkSession,
      })
        .lean()
        .exec();
      if (existing) {
        throw new HttpError(409, duplicateSessionMessage(milkSession), {
          code: 'DUPLICATE_MILK_ENTRY',
        });
      }

      const created = await CustomerMilkEntryModel.create({
        customerId,
        date: todayIst,
        month,
        session: milkSession,
        quantityMl,
        clientRequestId: clientRequestId ?? null,
        createdBy: req.user!._id,
        updatedBy: null,
      });

      await notifyDeliveryMilkEntry({
        customerId,
        customerName: customer.name,
        deliveryWorkerId: req.user!._id,
        deliveryWorkerName: req.user!.name,
        date: todayIst,
        session: milkSession,
        quantityMl,
        recordedAt: created.createdAt,
      });

      const { pricePaisePerLitre: price } = await getEffectiveCustomerMilkPrice(
        customerId,
        month,
      );
      const [entry] = await hydrateEntryDTOs([created.toObject() as MilkEntryLean], price);
      res.status(201).json({ entry, deduplicated: false });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: unknown }).code === 11000
      ) {
        const clientRequestId = (req.body as { clientRequestId?: string })?.clientRequestId;
        if (clientRequestId) {
          const replayed = await CustomerMilkEntryModel.findOne({
            createdBy: req.user!._id,
            clientRequestId,
          })
            .lean<MilkEntryLean>()
            .exec();
          if (replayed) {
            const price = await getEffectiveMilkPrice(replayed.month);
            const [entry] = await hydrateEntryDTOs([replayed], price);
            res.status(200).json({ entry, deduplicated: true });
            return;
          }
        }
        const milkSession = (req.body as { session?: 'morning' | 'evening' })?.session ?? 'morning';
        next(new HttpError(409, duplicateSessionMessage(milkSession), { code: 'DUPLICATE_MILK_ENTRY' }));
        return;
      }
      next(err);
    }
  },
);

// PATCH /milk-entries/:entryId — Admin only (NO financial_audit_logs per spec §5.7)
milkEntriesRouter.patch(
  '/milk-entries/:entryId',
  requireAuth,
  requireRole('admin'),
  validateBody(updateMilkEntrySchema),
  async (req, res, next) => {
    try {
      const entryId = parseObjectId(req.params.entryId, 'entry ID');
      const updates = req.body as UpdateMilkEntryInput;

      const entry = await CustomerMilkEntryModel.findById(entryId).exec();
      if (!entry) {
        throw new HttpError(404, 'Milk entry not found', { code: 'NOT_FOUND' });
      }

      if (updates.session !== undefined && updates.session !== entry.session) {
        const dup = await CustomerMilkEntryModel.findOne({
          customerId: entry.customerId,
          date: entry.date,
          session: updates.session,
          _id: { $ne: entry._id },
        })
          .lean()
          .exec();
        if (dup) {
          throw new HttpError(
            409,
            `${updates.session === 'morning' ? 'Morning' : 'Evening'} milk is already recorded for ${entry.date}.`,
            { code: 'DUPLICATE_MILK_ENTRY' },
          );
        }
        entry.session = updates.session;
      }

      if (updates.quantityMl !== undefined) {
        entry.quantityMl = updates.quantityMl;
      }
      entry.updatedBy = req.user!._id;
      await entry.save();

      const { pricePaisePerLitre: price } = await getEffectiveCustomerMilkPrice(
        entry.customerId,
        entry.month,
      );
      const [dto] = await hydrateEntryDTOs([entry.toObject() as MilkEntryLean], price);
      res.status(200).json({ entry: dto });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /milk-entries/:entryId — Admin permanent hard delete (NO audit / deletion trace per spec §5.7)
milkEntriesRouter.delete(
  '/milk-entries/:entryId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const entryId = parseObjectId(req.params.entryId, 'entry ID');
      const deleted = await CustomerMilkEntryModel.findByIdAndDelete(entryId).lean().exec();
      if (!deleted) {
        throw new HttpError(404, 'Milk entry not found', { code: 'NOT_FOUND' });
      }
      res.status(200).json({ ok: true, id: entryId.toString() });
    } catch (err) {
      next(err);
    }
  },
);
