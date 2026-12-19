import mongoose, { type Model, type Types } from 'mongoose';
import { PAYMENT_METHODS, type PaymentMethod } from '@raithupaladairy/shared';

export interface ICustomerPayment {
  receiptNumber: string;
  customerId: Types.ObjectId;
  billMonth: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerPaymentSchema = new mongoose.Schema<ICustomerPayment>(
  {
    receiptNumber: { type: String, required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    billMonth: { type: String, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidOn: { type: String, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, default: null, trim: true, maxlength: 120 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'customer_payments',
    timestamps: true,
  },
);

customerPaymentSchema.index({ receiptNumber: 1 }, { unique: true });
customerPaymentSchema.index({ customerId: 1, billMonth: 1, paidOn: 1 });
customerPaymentSchema.index({ paidOn: 1 });

export const CustomerPaymentModel: Model<ICustomerPayment> =
  mongoose.models.CustomerPayment ||
  mongoose.model<ICustomerPayment>('CustomerPayment', customerPaymentSchema);
