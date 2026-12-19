import mongoose, { type Model, type Types } from 'mongoose';

export interface IBill {
  customerId: Types.ObjectId;
  month: string;
  priceSnapshotPaise: number;
  totalMl: number;
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
  generatedBy: Types.ObjectId;
  generatedAt: Date;
  regeneratedBy: Types.ObjectId | null;
  regeneratedAt: Date | null;
}

const billSchema = new mongoose.Schema<IBill>(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true },
    priceSnapshotPaise: { type: Number, required: true, min: 1 },
    totalMl: { type: Number, required: true, min: 0 },
    milkChargesPaise: { type: Number, required: true, min: 0 },
    previousDuePaise: { type: Number, required: true, min: 0 },
    advanceAppliedPaise: { type: Number, required: true, min: 0 },
    finalAmountPaise: { type: Number, required: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    generatedAt: { type: Date, default: () => new Date() },
    regeneratedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    regeneratedAt: { type: Date, default: null },
  },
  {
    collection: 'bills',
    timestamps: false,
  },
);

billSchema.index({ customerId: 1, month: 1 }, { unique: true });
billSchema.index({ month: 1 });

export const BillModel: Model<IBill> =
  mongoose.models.Bill || mongoose.model<IBill>('Bill', billSchema);
