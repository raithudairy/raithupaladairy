import mongoose, { type Model, type Types } from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  type ExpenseCategory,
  type ExpensePaymentMethod,
} from '@raithupaladairy/shared';

export interface IExpense {
  category: ExpenseCategory;
  title: string;
  amountPaise: number;
  description: string | null;
  date: string;
  month: string;
  paymentMethod: ExpensePaymentMethod;
  recordedBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new mongoose.Schema<IExpense>(
  {
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    amountPaise: { type: Number, required: true, min: 1 },
    description: { type: String, default: null, trim: true, maxlength: 500 },
    date: { type: String, required: true },
    month: { type: String, required: true },
    paymentMethod: { type: String, enum: EXPENSE_PAYMENT_METHODS, required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'expenses',
    timestamps: true,
  },
);

expenseSchema.index({ month: 1, category: 1, date: -1, createdAt: -1 });
expenseSchema.index({ date: 1, category: 1 });

export const ExpenseModel: Model<IExpense> =
  mongoose.models.Expense || mongoose.model<IExpense>('Expense', expenseSchema);
