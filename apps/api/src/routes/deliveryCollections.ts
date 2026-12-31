import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  createDeliveryCollectionSchema,
  formatInr,
  getIstMonth,
  objectIdSchema,
  settleDeliveryCollectionSchema,
  type CreateDeliveryCollectionInput,
  type DeliveryCollectionDTO,
  type DeliveryCollectionsResponse,
  type SettleDeliveryCollectionInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { DeliveryCollectionModel, type IDeliveryCollection } from '../models/DeliveryCollection.js';
import { NotificationModel } from '../models/Notification.js';
import { UserModel } from '../models/User.js';
import { generateReceiptNumber } from '../services/billingService.js';

export const deliveryCollectionsRouter = Router();

type CollectionLean = IDeliveryCollection & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

async function hydrateCollections(docs: CollectionLean[]): Promise<DeliveryCollectionDTO[]> {
  const userIds = new Set<string>();
  for (const d of docs) {
    userIds.add(d.deliveryPersonId.toString());
    userIds.add(d.customerId.toString());
    if (d.settledBy) userIds.add(d.settledBy.toString());
  }
  const users =
    userIds.size > 0
      ? await UserModel.find({ _id: { $in: Array.from(userIds).map((id) => new mongoose.Types.ObjectId(id)) } })
          .select('_id name customerCode')
          .lean<{ _id: Types.ObjectId; name: string; customerCode?: string | null }[]>()
          .exec()
      : [];
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return docs.map((d) => {
    const dp = userMap.get(d.deliveryPersonId.toString());
    const cust = userMap.get(d.customerId.toString());
    const settler = d.settledBy ? userMap.get(d.settledBy.toString()) : null;
    return {
      id: d._id.toString(),
      deliveryPersonId: d.deliveryPersonId.toString(),
      deliveryPersonName: dp?.name ?? 'Delivery Person',
      customerId: d.customerId.toString(),
      customerName: cust?.name ?? 'Customer',
      customerCode: cust?.customerCode ?? null,
      amountPaise: d.amountPaise,
      method: d.method,
      paidOn: d.paidOn,
      month: d.month,
      note: d.note ?? null,
      status: d.status,
      settledAt: d.settledAt ? new Date(d.settledAt).toISOString() : null,
      settledByName: settler?.name ?? null,
      customerPaymentId: d.customerPaymentId ? d.customerPaymentId.toString() : null,
      createdAt: new Date(d.createdAt).toISOString(),
    };
  });
}

// GET /delivery-collections?deliveryPersonId=...&month=YYYY-MM
deliveryCollectionsRouter.get(
  '/delivery-collections',
  requireAuth,
  requireRole('admin', 'delivery'),
  async (req, res, next) => {
    try {
      const user = req.user!;
      const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getIstMonth();

      const filter: Record<string, unknown> = {};
      if (user.role === 'delivery') {
        filter.deliveryPersonId = user._id;
      } else if (typeof req.query.deliveryPersonId === 'string' && req.query.deliveryPersonId) {
        filter.deliveryPersonId = parseObjectId(req.query.deliveryPersonId, 'delivery person ID');
      }

      const [pendingDocs, monthDocs] = await Promise.all([
        DeliveryCollectionModel.find({ ...filter, status: 'pending' })
          .sort({ createdAt: -1 })
          .lean<CollectionLean[]>()
          .exec(),
        DeliveryCollectionModel.find({ ...filter, month })
          .sort({ createdAt: -1 })
          .limit(100)
          .lean<CollectionLean[]>()
          .exec(),
      ]);

      let pendingCashPaise = 0;
      let pendingUpiPaise = 0;
      for (const d of pendingDocs) {
        if (d.method === 'cash') pendingCashPaise += d.amountPaise;
        else pendingUpiPaise += d.amountPaise;
      }

      const settledThisMonthPaise = monthDocs
        .filter((d) => d.status === 'settled')
        .reduce((sum, d) => sum + d.amountPaise, 0);

      // Deduplicate pending + month items (pending from earlier months stay visible!)
      const seen = new Set<string>();
      const combined: CollectionLean[] = [];
      for (const d of [...pendingDocs, ...monthDocs]) {
        const id = d._id.toString();
        if (!seen.has(id)) {
          seen.add(id);
          combined.push(d);
        }
      }

      const response: DeliveryCollectionsResponse = {
        pendingCashPaise,
        pendingUpiPaise,
        pendingCount: pendingDocs.length,
        settledThisMonthPaise,
        items: await hydrateCollections(combined),
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /delivery-collections — Delivery person logs a payment collected on route
deliveryCollectionsRouter.post(
  '/delivery-collections',
  requireAuth,
  requireRole('delivery'),
  validateBody(createDeliveryCollectionSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateDeliveryCollectionInput;
      const customerId = parseObjectId(body.customerId, 'customer ID');
      const customer = await UserModel.findOne({ _id: customerId, role: 'customer' })
        .select('_id name')
        .lean<{ _id: Types.ObjectId; name: string } | null>()
        .exec();
      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      const month = body.paidOn.slice(0, 7);
      const doc = await DeliveryCollectionModel.create({
        deliveryPersonId: req.user!._id,
        customerId,
        amountPaise: body.amountPaise,
        method: body.method,
        paidOn: body.paidOn,
        month,
        note: body.note ?? null,
        status: 'pending',
      });

      // Notify admins about pending handover
      const admins = await UserModel.find({ role: 'admin', isActive: true })
        .select('_id')
        .lean<{ _id: Types.ObjectId }[]>()
        .exec();
      if (admins.length > 0) {
        await NotificationModel.insertMany(
          admins.map((a) => ({
            userId: a._id,
            type: 'payment_recorded' as const,
            message: `${req.user!.name} collected ${formatInr(body.amountPaise)} (${body.method.toUpperCase()}) from ${customer.name}. Confirm cash handover.`,
            link: `/admin/people/delivery/${req.user!._id.toString()}`,
            isRead: false,
          })),
        ).catch(() => undefined);
      }

      const [hydrated] = await hydrateCollections([doc.toObject() as CollectionLean]);
      res.status(201).json({ item: hydrated });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/delivery-collections/:id/settle — Admin confirms or rejects handover
deliveryCollectionsRouter.post(
  '/admin/delivery-collections/:id/settle',
  requireAuth,
  requireRole('admin'),
  validateBody(settleDeliveryCollectionSchema),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'collection ID');
      const body = req.body as SettleDeliveryCollectionInput;

      const doc = await DeliveryCollectionModel.findById(id).exec();
      if (!doc) {
        throw new HttpError(404, 'Collection record not found', { code: 'NOT_FOUND' });
      }
      if (doc.status !== 'pending') {
        throw new HttpError(409, `Collection is already ${doc.status}`, { code: 'CONFLICT' });
      }

      let customerPaymentId: Types.ObjectId | null = null;
      if (body.action === 'settle') {
        // Attach payment automatically if customer has a bill for that month (or latest bill)
        const targetBill =
          (await BillModel.findOne({ customerId: doc.customerId, month: doc.month })
            .select('_id month')
            .lean<{ _id: Types.ObjectId; month: string } | null>()
            .exec()) ??
          (await BillModel.findOne({ customerId: doc.customerId })
            .sort({ month: -1 })
            .select('_id month')
            .lean<{ _id: Types.ObjectId; month: string } | null>()
            .exec());

        if (targetBill) {
          const receiptNumber = await generateReceiptNumber(doc.paidOn);
          const payment = await CustomerPaymentModel.create({
            receiptNumber,
            customerId: doc.customerId,
            billMonth: targetBill.month,
            amountPaise: doc.amountPaise,
            paidOn: doc.paidOn,
            method: doc.method,
            reference: `Route handover (${doc.note ?? doc.method.toUpperCase()})`,
            recordedBy: req.user!._id,
            updatedBy: null,
          });
          await CustomerLedgerModel.create({
            customerId: doc.customerId,
            type: 'credit',
            amountPaise: doc.amountPaise,
            refType: 'payment',
            refId: payment._id,
            month: targetBill.month,
            note: `Route collection (${receiptNumber})`,
            createdBy: req.user!._id,
          });
          customerPaymentId = payment._id;
        }
        doc.status = 'settled';
      } else {
        doc.status = 'rejected';
      }

      doc.settledAt = new Date();
      doc.settledBy = req.user!._id;
      if (body.note !== undefined) doc.note = body.note;
      doc.customerPaymentId = customerPaymentId;
      await doc.save();

      const [hydrated] = await hydrateCollections([doc.toObject() as CollectionLean]);
      res.status(200).json({ item: hydrated, paymentCreated: customerPaymentId !== null });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /delivery-collections/:id — Delete a pending collection
deliveryCollectionsRouter.delete(
  '/delivery-collections/:id',
  requireAuth,
  requireRole('admin', 'delivery'),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'collection ID');
      const doc = await DeliveryCollectionModel.findById(id).exec();
      if (!doc) {
        throw new HttpError(404, 'Collection record not found', { code: 'NOT_FOUND' });
      }
      if (req.user!.role === 'delivery' && !doc.deliveryPersonId.equals(req.user!._id)) {
        throw new HttpError(403, 'Not authorized', { code: 'FORBIDDEN' });
      }
      if (doc.status !== 'pending') {
        throw new HttpError(409, 'Only pending collections can be deleted', { code: 'CONFLICT' });
      }
      await doc.deleteOne();
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);
