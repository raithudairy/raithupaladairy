import mongoose, { type Model, type Types } from 'mongoose';
import {
  PAYMENT_METHODS,
  WORKER_PAYMENT_KINDS,
  type PaymentMethod,
  type WorkerPaymentKind,
} from '@raithupaladairy/shared';

export interface IWorkerPayment {
  workerId: Types.ObjectId;
  kind: WorkerPaymentKind;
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

const workerPaymentSchema = new mongoose.Schema<IWorkerPayment>(
  {
    workerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: WORKER_PAYMENT_KINDS, required: true },
    month: { type: String, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paidOn: { type: String, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, default: null, trim: true, maxlength: 120 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'worker_payments',
    timestamps: true,
  },
);

workerPaymentSchema.index({ workerId: 1, month: 1, paidOn: 1 });

export const WorkerPaymentModel: Model<IWorkerPayment> =
  mongoose.models.WorkerPayment ||
  mongoose.model<IWorkerPayment>('WorkerPayment', workerPaymentSchema);
