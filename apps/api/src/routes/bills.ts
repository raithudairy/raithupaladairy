import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  MONTH_REGEX,
  generateBillSchema,
  getIstMonth,
  monthQuerySchema,
  objectIdSchema,
  type GenerateBillInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { UserModel } from '../models/User.js';
import {
  generateBulkBills,
  generateSingleBill,
  hydrateBillDTO,
  previewBulkBills,
  regenerateBill,
  type BillLean,
} from '../services/billingService.js';
import { buildBillPdfFilename, generateBillPdfBuffer } from '../services/pdfService.js';
import { fetchActorNameMap } from '../utils/actors.js';

export const billsRouter = Router();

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
  throw new HttpError(403, 'You do not have permission to view these bills', {
    code: 'FORBIDDEN',
  });
}

// GET /customers/:customerId/bills?month=YYYY-MM (returns single `bill` when month passed, plus `bills` history)
billsRouter.get(
  '/customers/:customerId/bills',
  requireAuth,
  requireRole('admin', 'delivery', 'customer'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      assertCanReadCustomer(req.user!, customerId);

      const month = (req.query as { month?: string }).month;
      const docs = await BillModel.find({ customerId })
        .sort({ month: -1 })
        .lean<BillLean[]>()
        .exec();

      const actorIds: (Types.ObjectId | null)[] = [];
      for (const b of docs) {
        actorIds.push(b.generatedBy, b.regeneratedBy);
      }
      const actorMap = await fetchActorNameMap(actorIds);
      const bills = await Promise.all(docs.map((b) => hydrateBillDTO(b, actorMap)));
      const bill = month ? bills.find((b) => b.month === month) ?? null : null;

      res.status(200).json({ customerId: customerId.toString(), month: month ?? null, bill, bills });
    } catch (err) {
      next(err);
    }
  },
);

// POST /customers/:customerId/bills/generate — Admin only, idempotent
billsRouter.post(
  '/customers/:customerId/bills/generate',
  requireAuth,
  requireRole('admin'),
  validateBody(generateBillSchema),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      const { month } = req.body as GenerateBillInput;

      const customer = await UserModel.findOne({ _id: customerId, role: 'customer' })
        .select('_id')
        .lean()
        .exec();
      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      const result = await generateSingleBill({
        customerId,
        month,
        actorId: req.user!._id,
      });

      res.status(result.created ? 201 : 200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// POST /customers/:customerId/bills/:month/regenerate — Admin only
billsRouter.post(
  '/customers/:customerId/bills/:month/regenerate',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const customerId = parseObjectId(req.params.customerId, 'customer ID');
      const month = req.params.month;
      if (typeof month !== 'string' || !MONTH_REGEX.test(month)) {
        throw new HttpError(400, 'Month must be YYYY-MM', { code: 'VALIDATION_ERROR' });
      }

      const result = await regenerateBill({
        customerId,
        month,
        actorId: req.user!._id,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/bills/preview?month=YYYY-MM
billsRouter.get(
  '/admin/bills/preview',
  requireAuth,
  requireRole('admin'),
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const month = (req.query as { month?: string }).month ?? getIstMonth();
      const preview = await previewBulkBills(month);
      res.status(200).json(preview);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/bills/generate-bulk
billsRouter.post(
  '/admin/bills/generate-bulk',
  requireAuth,
  requireRole('admin'),
  validateBody(generateBillSchema),
  async (req, res, next) => {
    try {
      const { month } = req.body as GenerateBillInput;
      const result = await generateBulkBills({
        month,
        actorId: req.user!._id,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// GET /bills/:billId/pdf — Admin or owning Customer only
billsRouter.get(
  '/bills/:billId/pdf',
  requireAuth,
  requireRole('admin', 'customer'),
  async (req, res, next) => {
    try {
      const billId = parseObjectId(req.params.billId, 'bill ID');
      const billDoc = await BillModel.findById(billId).lean<BillLean>().exec();
      if (!billDoc) {
        throw new HttpError(404, 'Bill not found', { code: 'NOT_FOUND' });
      }

      if (req.user!.role === 'customer' && !billDoc.customerId.equals(req.user!._id)) {
        throw new HttpError(403, 'You do not have permission to download this bill', {
          code: 'FORBIDDEN',
        });
      }

      const [customer, entries, bill] = await Promise.all([
        UserModel.findById(billDoc.customerId)
          .select('name phone customerCode')
          .lean<{ name: string; phone: string; customerCode?: string | null }>()
          .exec(),
        CustomerMilkEntryModel.find({
          customerId: billDoc.customerId,
          month: billDoc.month,
        })
          .sort({ date: 1, session: 1 })
          .select('date session quantityMl')
          .lean<{ date: string; session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        hydrateBillDTO(billDoc),
      ]);

      if (!customer) {
        throw new HttpError(404, 'Customer not found', { code: 'NOT_FOUND' });
      }

      const pdfBuffer = await generateBillPdfBuffer({
        customerName: customer.name,
        customerPhone: customer.phone,
        customerCode: customer.customerCode ?? null,
        bill,
        entries,
      });

      const { filename, asciiFallback } = buildBillPdfFilename(customer.name, bill.month);
      const encoded = encodeURIComponent(filename);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`,
      );
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.status(200).send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  },
);
