import mongoose, { type Model, type Types } from 'mongoose';
import { PAYMENT_METHODS, type PaymentMethod } from '@raithupaladairy/shared';

export interface IFarmerPayment {
  farmerId: Types.ObjectId;
  month: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const farmerPaymentSchema = new mongoose.Schema<IFarmerPayment>(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidOn: { type: String, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, default: null, trim: true, maxlength: 120 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'farmer_payments',
    timestamps: true,
  },
);

farmerPaymentSchema.index({ farmerId: 1, month: 1, paidOn: 1 });

export const FarmerPaymentModel: Model<IFarmerPayment> =
  mongoose.models.FarmerPayment ||
  mongoose.model<IFarmerPayment>('FarmerPayment', farmerPaymentSchema);
