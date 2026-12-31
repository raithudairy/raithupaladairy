import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  createExpenseSchema,
  createExpenseTemplateSchema,
  expensesQuerySchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  updateExpenseSchema,
  type CreateExpenseInput,
  type CreateExpenseTemplateInput,
  type ExpenseCategory,
  type ExpenseCategorySummary,
  type ExpenseDTO,
  type ExpenseTemplateDTO,
  type ExpensesQuery,
  type ExpensesResponse,
  type UpdateExpenseInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ExpenseModel, type IExpense } from '../models/Expense.js';
import { ExpenseTemplateModel, type IExpenseTemplate } from '../models/ExpenseTemplate.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const expensesRouter = Router();

function toExpenseDto(
  doc: IExpense & { _id: Types.ObjectId },
  actorMap: Map<string, string>,
): ExpenseDTO {
  return {
    id: doc._id.toString(),
    category: doc.category,
    title: doc.title,
    amountPaise: doc.amountPaise,
    description: doc.description ?? null,
    date: doc.date,
    month: doc.month,
    paymentMethod: doc.paymentMethod,
    recordedBy: toActorRef(doc.recordedBy, actorMap),
    updatedBy: toActorRef(doc.updatedBy, actorMap),
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

// GET /admin/expenses?month=YYYY-MM&category=house|farm|field|shop&page=1&limit=50
expensesRouter.get(
  '/admin/expenses',
  requireAuth,
  requireRole('admin'),
  validateQuery(expensesQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const q = req.query as unknown as ExpensesQuery;
      const month = q.month ?? getIstMonth();
      const filter: Record<string, unknown> = { month };
      if (q.category) {
        filter.category = q.category;
      }

      const skip = (q.page - 1) * q.limit;

      const [monthAllRows, todayAllRows, pageDocs, total] = await Promise.all([
        ExpenseModel.find({ month })
          .select('category amountPaise paymentMethod')
          .lean<Array<{ category: ExpenseCategory; amountPaise: number; paymentMethod: 'cash' | 'upi' }>>()
          .exec(),
        ExpenseModel.find({ date: todayIst })
          .select('category amountPaise')
          .lean<Array<{ category: ExpenseCategory; amountPaise: number }>>()
          .exec(),
        ExpenseModel.find(filter)
          .sort({ date: -1, createdAt: -1 })
          .skip(skip)
          .limit(q.limit)
          .lean<Array<IExpense & { _id: Types.ObjectId }>>()
          .exec(),
        ExpenseModel.countDocuments(filter).exec(),
      ]);

      const catMap = new Map<ExpenseCategory, ExpenseCategorySummary>();
      for (const cat of EXPENSE_CATEGORIES) {
        catMap.set(cat, {
          category: cat,
          monthAmountPaise: 0,
          monthCashPaise: 0,
          monthUpiPaise: 0,
          monthCount: 0,
          todayAmountPaise: 0,
          todayCount: 0,
        });
      }

      let monthTotalPaise = 0;
      let monthCashPaise = 0;
      let monthUpiPaise = 0;
      for (const r of monthAllRows) {
        monthTotalPaise += r.amountPaise;
        if (r.paymentMethod === 'cash') monthCashPaise += r.amountPaise;
        else monthUpiPaise += r.amountPaise;

        const bucket = catMap.get(r.category)!;
        bucket.monthAmountPaise += r.amountPaise;
        bucket.monthCount += 1;
        if (r.paymentMethod === 'cash') bucket.monthCashPaise += r.amountPaise;
        else bucket.monthUpiPaise += r.amountPaise;
      }

      let todayTotalPaise = 0;
      for (const r of todayAllRows) {
        todayTotalPaise += r.amountPaise;
        const bucket = catMap.get(r.category)!;
        bucket.todayAmountPaise += r.amountPaise;
        bucket.todayCount += 1;
      }

      const actorIds: Array<Types.ObjectId | null | undefined> = [];
      for (const d of pageDocs) {
        actorIds.push(d.recordedBy, d.updatedBy);
      }
      const actorMap = await fetchActorNameMap(actorIds);

      const response: ExpensesResponse = {
        todayIst,
        month,
        category: q.category ?? null,
        monthTotalPaise,
        monthCashPaise,
        monthUpiPaise,
        monthCount: monthAllRows.length,
        todayTotalPaise,
        todayCount: todayAllRows.length,
        byCategory: EXPENSE_CATEGORIES.map((c) => catMap.get(c)!),
        items: pageDocs.map((d) => toExpenseDto(d, actorMap)),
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

// POST /admin/expenses
expensesRouter.post(
  '/admin/expenses',
  requireAuth,
  requireRole('admin'),
  validateBody(createExpenseSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateExpenseInput;
      if (isFutureIstDate(body.date)) {
        throw new HttpError(400, 'Cannot record expenses for a future date.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const month = body.date.slice(0, 7);
      const description = body.description?.trim() ? body.description.trim() : null;

      const created = await ExpenseModel.create({
        category: body.category,
        title: body.title.trim(),
        amountPaise: body.amountPaise,
        description,
        date: body.date,
        month,
        paymentMethod: body.paymentMethod,
        recordedBy: req.user!._id,
        updatedBy: null,
      });

      const actorMap = await fetchActorNameMap([created.recordedBy]);
      res.status(201).json(toExpenseDto(created.toObject(), actorMap));
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/expenses/:id
expensesRouter.patch(
  '/admin/expenses/:id',
  requireAuth,
  requireRole('admin'),
  validateBody(updateExpenseSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid expense ID');
      }

      const existing = await ExpenseModel.findById(id).exec();
      if (!existing) {
        throw new HttpError(404, 'Expense not found');
      }

      const body = req.body as UpdateExpenseInput;
      if (body.date !== undefined) {
        if (isFutureIstDate(body.date)) {
          throw new HttpError(400, 'Cannot set an expense to a future date.', {
            code: 'FUTURE_DATE_FORBIDDEN',
          });
        }
        existing.date = body.date;
        existing.month = body.date.slice(0, 7);
      }
      if (body.category !== undefined) existing.category = body.category;
      if (body.title !== undefined) existing.title = body.title.trim();
      if (body.amountPaise !== undefined) existing.amountPaise = body.amountPaise;
      if (body.description !== undefined) {
        existing.description = body.description?.trim() ? body.description.trim() : null;
      }
      if (body.paymentMethod !== undefined) existing.paymentMethod = body.paymentMethod;
      existing.updatedBy = req.user!._id;

      await existing.save();

      const actorMap = await fetchActorNameMap([existing.recordedBy, existing.updatedBy]);
      res.status(200).json(toExpenseDto(existing.toObject(), actorMap));
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/expenses/:id
expensesRouter.delete(
  '/admin/expenses/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid expense ID');
      }

      const deleted = await ExpenseModel.findByIdAndDelete(id).exec();
      if (!deleted) {
        throw new HttpError(404, 'Expense not found');
      }

      res.status(200).json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/expense-templates
expensesRouter.get(
  '/admin/expense-templates',
  requireAuth,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      const docs = await ExpenseTemplateModel.find({})
        .sort({ category: 1, title: 1 })
        .lean<Array<IExpenseTemplate & { _id: Types.ObjectId }>>()
        .exec();
      const templates: ExpenseTemplateDTO[] = docs.map((d) => ({
        id: d._id.toString(),
        category: d.category,
        title: d.title,
        amountPaise: d.amountPaise,
        paymentMethod: d.paymentMethod,
        description: d.description ?? null,
        createdAt: new Date(d.createdAt).toISOString(),
      }));
      res.status(200).json({ templates });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/expense-templates
expensesRouter.post(
  '/admin/expense-templates',
  requireAuth,
  requireRole('admin'),
  validateBody(createExpenseTemplateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateExpenseTemplateInput;
      const doc = await ExpenseTemplateModel.create({
        category: body.category,
        title: body.title.trim(),
        amountPaise: body.amountPaise,
        paymentMethod: body.paymentMethod,
        description: body.description ?? null,
        createdBy: req.user!._id,
      });
      const template: ExpenseTemplateDTO = {
        id: doc._id.toString(),
        category: doc.category,
        title: doc.title,
        amountPaise: doc.amountPaise,
        paymentMethod: doc.paymentMethod,
        description: doc.description ?? null,
        createdAt: new Date(doc.createdAt).toISOString(),
      };
      res.status(201).json({ template });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/expense-templates/:id
expensesRouter.delete(
  '/admin/expense-templates/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid template ID');
      }
      const deleted = await ExpenseTemplateModel.findByIdAndDelete(id).exec();
      if (!deleted) {
        throw new HttpError(404, 'Expense template not found');
      }
      res.status(200).json({ deleted: true, id });
    } catch (err) {
      next(err);
    }
  },
);
