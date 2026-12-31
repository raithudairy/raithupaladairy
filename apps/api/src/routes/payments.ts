import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  createOpeningBalanceSchema,
  createPaymentSchema,
  monthQuerySchema,
  objectIdSchema,
  updateOpeningBalanceSchema,
  updatePaymentSchema,
  type CreateOpeningBalanceInput,
  type CreatePaymentInput,
  type CustomerPaymentDTO,
  type CustomerPaymentsResponse,
  type OpeningBalanceDTO,
  type ReceiptDTO,
  type UpdateOpeningBalanceInput,
  type UpdatePaymentInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerPaymentModel, type ICustomerPayment } from '../models/CustomerPayment.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { UserModel } from '../models/User.js';
import {
  computePaymentStatus,
  generateReceiptNumber,
  getCustomerLedgerBalance,
  getPaidForMonthPaise,
} from '../services/billingService.js';
import { enqueuePaymentReceiptEmailIfVerified } from '../services/emailQueueService.js';
import { notifyPaymentRecorded } from '../services/notificationService.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const paymentsRouter = Router();

type PaymentLean = ICustomerPayment & { _id: Types.ObjectId };

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

function assertCanReadCustomer(
  actor: NonNullable<Express.Request['user']>,
  customerId: Types.ObjectId,
) {
  if (actor.role === 'admin' || actor.role === 'delivery') return;
  if (actor.role === 'customer' && actor._id.equals(customerId)) return;
  throw new HttpError(403, 'You do not have permission to view these payments', {
    code: 'FORBIDDEN',
  });
}

function serializePaymentForAudit(p: ICustomerPayment): Record<string, unknown> {
  return {
    receiptNumber: p.receiptNumber,
    customerId: p.customerId.toString(),
    billMonth: p.billMonth,
    amountPaise: p.amountPaise,
    paidOn: p.paidOn,
    method: p.method,
    reference: p.reference ?? null,
  };
}

async function hydratePayments(docs: PaymentLean[]): Promise<CustomerPaymentDTO[]> {
  const actorIds: (Types.ObjectId | null)[] = [];
  for (const p of docs) {
    actorIds.push(p.recordedBy, p.updatedBy);
  }
  const actorMap = await fetchActorNameMap(actorIds);
  return docs.map((p) => ({
    id: p._id.toString(),
    receiptNumber: p.receiptNumber,
    customerId: p.customerId.toString(),
    billMonth: p.billMonth,
    amountPaise: p.amountPaise,
    paidOn: p.paidOn,
    method: p.method,
    reference: p.reference ?? null,
    recordedBy: toActorRef(p.recordedBy, actorMap),
    updatedBy: toActorRef(p.updatedBy, actorMap),
    createdAt: new Date(p.createdAt).toISOString(),
    updatedAt: new Date(p.updatedAt).toISOString(),
  }));
}

// GET /customers/:customerId/payments?month=YYYY-MM
paymentsRouter.get(
  '/customers/:customerId/payments',
  requireAuth,
  requireRole('admin', 'delivery', 'customer'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      assertCanReadCustomer(req.user!, customerId);

      const month = (req.query as { month?: string }).month ?? null;
      const filter: Record<string, unknown> = { customerId };
      if (month) filter.billMonth = month;

      const [docs, ledger, billDoc] = await Promise.all([
        CustomerPaymentModel.find(filter)
          .sort({ paidOn: -1, createdAt: -1 })
          .lean<PaymentLean[]>()
          .exec(),
        getCustomerLedgerBalance(customerId),
        month
          ? BillModel.findOne({ customerId, month }).select('finalAmountPaise').lean().exec()
          : Promise.resolve(null),
      ]);

      const payments = await hydratePayments(docs);
      const monthPaidPaise = docs.reduce((sum, p) => sum + p.amountPaise, 0);
      const billFinalAmountPaise = billDoc ? billDoc.finalAmountPaise : null;

      const response: CustomerPaymentsResponse = {
        customerId: customerId.toString(),
        month,
        payments,
        monthPaidPaise,
        billFinalAmountPaise,
        paymentStatus:
          billFinalAmountPaise !== null
            ? computePaymentStatus(billFinalAmountPaise, monthPaidPaise)
            : null,
        ledger,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /customers/:customerId/payments — Admin only; bill must exist first
paymentsRouter.post(
  '/customers/:customerId/payments',
  requireAuth,
  requireRole('admin'),
  validateBody(createPaymentSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    let createdDoc!: PaymentLean;

    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      const input = req.body as CreatePaymentInput;

      await session.withTransaction(async () => {
        const bill = await BillModel.findOne({
          customerId,
          month: input.billMonth,
        })
          .session(session)
          .lean()
          .exec();

        if (!bill) {
          throw new HttpError(400, 'Generate the bill first before recording a payment.', {
            code: 'BILL_REQUIRED',
          });
        }

        const receiptNumber = await generateReceiptNumber(input.paidOn, session);

        const [paymentDoc] = await CustomerPaymentModel.create(
          [
            {
              receiptNumber,
              customerId,
              billMonth: input.billMonth,
              amountPaise: input.amountPaise,
              paidOn: input.paidOn,
              method: input.method,
              reference: input.reference && input.reference.length > 0 ? input.reference : null,
              recordedBy: req.user!._id,
              updatedBy: null,
            },
          ],
          { session },
        );

        await CustomerLedgerModel.create(
          [
            {
              customerId,
              type: 'credit',
              amountPaise: input.amountPaise,
              refType: 'payment',
              refId: paymentDoc._id,
              month: input.billMonth,
              note: `Payment ${receiptNumber} (${input.method})`,
              createdBy: req.user!._id,
            },
          ],
          { session },
        );

        await FinancialAuditLogModel.create(
          [
            {
              entityType: 'customer_payment',
              entityId: paymentDoc._id,
              action: 'create',
              actorId: req.user!._id,
              before: null,
              after: serializePaymentForAudit(paymentDoc.toObject()),
              reason: null,
            },
          ],
          { session },
        );

        createdDoc = paymentDoc.toObject() as PaymentLean;
      });

      const [payment] = await hydratePayments([createdDoc]);
      const [ledger, totalPaidForMonthPaise] = await Promise.all([
        getCustomerLedgerBalance(customerId),
        getPaidForMonthPaise(customerId, createdDoc.billMonth),
      ]);

      await Promise.all([
        notifyPaymentRecorded({
          customerId,
          billMonth: createdDoc.billMonth,
          amountPaise: createdDoc.amountPaise,
          receiptNumber: createdDoc.receiptNumber,
        }),
        enqueuePaymentReceiptEmailIfVerified({
          customerId,
          receiptNumber: createdDoc.receiptNumber,
          billMonth: createdDoc.billMonth,
          amountPaise: createdDoc.amountPaise,
          paidOn: createdDoc.paidOn,
          method: createdDoc.method,
          reference: createdDoc.reference ?? null,
          totalPaidForMonthPaise,
          remainingBalancePaise: ledger.duePaise,
          advancePaise: ledger.advancePaise,
        }),
      ]);

      res.status(201).json({ payment, ledger });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// PATCH /customer-payments/:paymentId — Admin only
paymentsRouter.patch(
  '/customer-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  validateBody(updatePaymentSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    let updatedDoc!: PaymentLean;

    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const updates = req.body as UpdatePaymentInput;

      await session.withTransaction(async () => {
        const payment = await CustomerPaymentModel.findById(paymentId).session(session).exec();
        if (!payment) {
          throw new HttpError(404, 'Payment not found', { code: 'NOT_FOUND' });
        }

        const beforeSnapshot = serializePaymentForAudit(payment.toObject());
        const oldAmount = payment.amountPaise;

        if (updates.amountPaise !== undefined) payment.amountPaise = updates.amountPaise;
        if (updates.paidOn !== undefined) payment.paidOn = updates.paidOn;
        if (updates.method !== undefined) payment.method = updates.method;
        if (updates.reference !== undefined) {
          payment.reference =
            updates.reference && updates.reference.trim().length > 0
              ? updates.reference.trim()
              : null;
        }
        payment.updatedBy = req.user!._id;
        await payment.save({ session });

        const delta = payment.amountPaise - oldAmount;
        if (delta !== 0) {
          await CustomerLedgerModel.create(
            [
              {
                customerId: payment.customerId,
                type: delta > 0 ? 'credit' : 'charge',
                amountPaise: Math.abs(delta),
                refType: 'payment_adjustment',
                refId: payment._id,
                month: payment.billMonth,
                note: `Payment ${payment.receiptNumber} edited`,
                createdBy: req.user!._id,
              },
            ],
            { session },
          );
        }

        await FinancialAuditLogModel.create(
          [
            {
              entityType: 'customer_payment',
              entityId: payment._id,
              action: 'update',
              actorId: req.user!._id,
              before: beforeSnapshot,
              after: serializePaymentForAudit(payment.toObject()),
              reason: null,
            },
          ],
          { session },
        );

        updatedDoc = payment.toObject() as PaymentLean;
      });

      const [payment] = await hydratePayments([updatedDoc]);
      const ledger = await getCustomerLedgerBalance(updatedDoc.customerId);
      res.status(200).json({ payment, ledger });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// DELETE /customer-payments/:paymentId — Admin only (reversal in ledger + audit log)
paymentsRouter.delete(
  '/customer-payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    let customerId!: Types.ObjectId;

    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');

      await session.withTransaction(async () => {
        const payment = await CustomerPaymentModel.findById(paymentId).session(session).exec();
        if (!payment) {
          throw new HttpError(404, 'Payment not found', { code: 'NOT_FOUND' });
        }

        const beforeSnapshot = serializePaymentForAudit(payment.toObject());
        customerId = payment.customerId;

        await CustomerPaymentModel.deleteOne({ _id: payment._id }, { session }).exec();

        await CustomerLedgerModel.create(
          [
            {
              customerId: payment.customerId,
              type: 'charge',
              amountPaise: payment.amountPaise,
              refType: 'payment_reversal',
              refId: payment._id,
              month: payment.billMonth,
              note: `Payment ${payment.receiptNumber} deleted`,
              createdBy: req.user!._id,
            },
          ],
          { session },
        );

        await FinancialAuditLogModel.create(
          [
            {
              entityType: 'customer_payment',
              entityId: payment._id,
              action: 'delete',
              actorId: req.user!._id,
              before: beforeSnapshot,
              after: null,
              reason: null,
            },
          ],
          { session },
        );
      });

      const ledger = await getCustomerLedgerBalance(customerId);
      res.status(200).json({ ok: true, id: paymentId.toString(), ledger });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// GET /customer-payments/:paymentId/receipt — Admin (download enabled) or owning Customer (view-only)
paymentsRouter.get(
  '/customer-payments/:paymentId/receipt',
  requireAuth,
  requireRole('admin', 'customer'),
  async (req, res, next) => {
    try {
      const paymentId = parseObjectId(req.params.paymentId, 'payment ID');
      const payment = await CustomerPaymentModel.findById(paymentId).lean<PaymentLean>().exec();
      if (!payment) {
        throw new HttpError(404, 'Payment not found', { code: 'NOT_FOUND' });
      }

      if (req.user!.role === 'customer' && !payment.customerId.equals(req.user!._id)) {
        throw new HttpError(403, 'You do not have permission to view this receipt', {
          code: 'FORBIDDEN',
        });
      }

      const [customer, bill, totalPaidForMonthPaise, allPaymentsAgg, ledger] = await Promise.all([
        UserModel.findById(payment.customerId)
          .select('_id name phone customerCode')
          .lean<{ _id: Types.ObjectId; name: string; phone: string; customerCode?: string | null }>()
          .exec(),
        BillModel.findOne({ customerId: payment.customerId, month: payment.billMonth })
          .select('finalAmountPaise')
          .lean<{ finalAmountPaise: number }>()
          .exec(),
        getPaidForMonthPaise(payment.customerId, payment.billMonth),
        CustomerPaymentModel.aggregate<{ _id: null; total: number }>([
          { $match: { customerId: payment.customerId } },
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]).exec(),
        getCustomerLedgerBalance(payment.customerId),
      ]);

      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      const receipt: ReceiptDTO = {
        receiptNumber: payment.receiptNumber,
        paymentId: payment._id.toString(),
        paidOn: payment.paidOn,
        method: payment.method,
        reference: payment.reference ?? null,
        amountPaise: payment.amountPaise,
        billMonth: payment.billMonth,
        customer: {
          id: customer._id.toString(),
          name: customer.name,
          phone: customer.phone,
          customerCode: customer.customerCode ?? null,
        },
        billFinalAmountPaise: bill?.finalAmountPaise ?? 0,
        totalPaidForMonthPaise,
        totalPaidSoFarPaise: allPaymentsAgg[0]?.total ?? 0,
        remainingBalancePaise: ledger.duePaise,
        advancePaise: ledger.advancePaise,
        canDownload: req.user!.role === 'admin',
        recordedAt: new Date(payment.createdAt).toISOString(),
      };

      res.status(200).json({ receipt });
    } catch (err) {
      next(err);
    }
  },
);

// GET /customers/:customerId/opening-balances
paymentsRouter.get(
  '/customers/:customerId/opening-balances',
  requireAuth,
  requireRole('admin', 'delivery', 'customer'),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      assertCanReadCustomer(req.user!, customerId);

      const docs = await CustomerLedgerModel.find({
        customerId,
        refType: 'opening_balance',
      })
        .sort({ month: -1, createdAt: -1 })
        .lean<
          {
            _id: Types.ObjectId;
            customerId: Types.ObjectId;
            amountPaise: number;
            month: string;
            note: string | null;
            createdBy: Types.ObjectId;
            createdAt: Date;
          }[]
        >()
        .exec();

      const actorMap = await fetchActorNameMap(docs.map((d) => d.createdBy));
      const items: OpeningBalanceDTO[] = docs.map((d) => ({
        id: d._id.toString(),
        customerId: d.customerId.toString(),
        amountPaise: d.amountPaise,
        month: d.month,
        note: d.note ?? null,
        createdByName: toActorRef(d.createdBy, actorMap)?.name ?? null,
        createdAt: new Date(d.createdAt).toISOString(),
      }));

      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/customers/:customerId/opening-balances
paymentsRouter.post(
  '/admin/customers/:customerId/opening-balances',
  requireAuth,
  requireRole('admin'),
  validateBody(createOpeningBalanceSchema),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      const customer = await UserModel.findOne({ _id: customerId, role: 'customer' })
        .select('_id')
        .lean()
        .exec();
      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      const body = req.body as CreateOpeningBalanceInput;
      const doc = await CustomerLedgerModel.create({
        customerId,
        type: 'charge',
        amountPaise: body.amountPaise,
        refType: 'opening_balance',
        refId: new mongoose.Types.ObjectId(),
        month: body.month,
        note: body.note ?? 'Previous unpaid balance',
        createdBy: req.user!._id,
      });

      const ledger = await getCustomerLedgerBalance(customerId);
      const item: OpeningBalanceDTO = {
        id: doc._id.toString(),
        customerId: doc.customerId.toString(),
        amountPaise: doc.amountPaise,
        month: doc.month,
        note: doc.note ?? null,
        createdByName: req.user!.name,
        createdAt: new Date(doc.createdAt).toISOString(),
      };

      res.status(201).json({ item, ledger });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/opening-balances/:id
paymentsRouter.patch(
  '/admin/opening-balances/:id',
  requireAuth,
  requireRole('admin'),
  validateBody(updateOpeningBalanceSchema),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'opening balance ID');
      const body = req.body as UpdateOpeningBalanceInput;

      const doc = await CustomerLedgerModel.findOne({
        _id: id,
        refType: 'opening_balance',
      }).exec();
      if (!doc) {
        throw new HttpError(404, 'Opening balance entry not found', { code: 'NOT_FOUND' });
      }

      if (body.amountPaise !== undefined) doc.amountPaise = body.amountPaise;
      if (body.month !== undefined) doc.month = body.month;
      if (body.note !== undefined) doc.note = body.note;
      await doc.save();

      const ledger = await getCustomerLedgerBalance(doc.customerId);
      const actorMap = await fetchActorNameMap([doc.createdBy]);
      const item: OpeningBalanceDTO = {
        id: doc._id.toString(),
        customerId: doc.customerId.toString(),
        amountPaise: doc.amountPaise,
        month: doc.month,
        note: doc.note ?? null,
        createdByName: toActorRef(doc.createdBy, actorMap)?.name ?? null,
        createdAt: new Date(doc.createdAt).toISOString(),
      };

      res.status(200).json({ item, ledger });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/opening-balances/:id
paymentsRouter.delete(
  '/admin/opening-balances/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'opening balance ID');
      const doc = await CustomerLedgerModel.findOneAndDelete({
        _id: id,
        refType: 'opening_balance',
      }).exec();
      if (!doc) {
        throw new HttpError(404, 'Opening balance entry not found', { code: 'NOT_FOUND' });
      }
      const ledger = await getCustomerLedgerBalance(doc.customerId);
      res.status(200).json({ deleted: true, id: doc._id.toString(), ledger });
    } catch (err) {
      next(err);
    }
  },
);
