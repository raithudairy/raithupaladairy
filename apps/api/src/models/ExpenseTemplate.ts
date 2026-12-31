import mongoose, { type Model, type Types } from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  type ExpenseCategory,
  type ExpensePaymentMethod,
} from '@raithupaladairy/shared';

export interface IExpenseTemplate {
  category: ExpenseCategory;
  title: string;
  amountPaise: number;
  paymentMethod: ExpensePaymentMethod;
  description: string | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseTemplateSchema = new mongoose.Schema<IExpenseTemplate>(
  {
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    amountPaise: { type: Number, required: true, min: 1 },
    paymentMethod: { type: String, enum: EXPENSE_PAYMENT_METHODS, required: true },
    description: { type: String, default: null, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'expense_templates',
    timestamps: true,
  },
);

expenseTemplateSchema.index({ category: 1, title: 1 });

export const ExpenseTemplateModel: Model<IExpenseTemplate> =
  mongoose.models.ExpenseTemplate ||
  mongoose.model<IExpenseTemplate>('ExpenseTemplate', expenseTemplateSchema);
