import mongoose, { type Model, type Types } from 'mongoose';
import { MILK_SESSIONS, type MilkSession } from '@raithupaladairy/shared';

export interface ICustomerMilkEntry {
  customerId: Types.ObjectId;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  clientRequestId: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerMilkEntrySchema = new mongoose.Schema<ICustomerMilkEntry>(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    month: { type: String, required: true },
    session: { type: String, enum: MILK_SESSIONS, required: true },
    quantityMl: { type: Number, required: true, min: 1 },
    clientRequestId: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'customer_milk_entries',
    timestamps: true,
  },
);

customerMilkEntrySchema.index({ customerId: 1, date: 1, session: 1 }, { unique: true });
customerMilkEntrySchema.index({ customerId: 1, month: 1, date: 1 });
customerMilkEntrySchema.index({ date: 1, session: 1 });
customerMilkEntrySchema.index({ createdBy: 1, month: 1 });
customerMilkEntrySchema.index(
  { createdBy: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);

export const CustomerMilkEntryModel: Model<ICustomerMilkEntry> =
  mongoose.models.CustomerMilkEntry ||
  mongoose.model<ICustomerMilkEntry>('CustomerMilkEntry', customerMilkEntrySchema);
