import mongoose, { type Model, type Types } from 'mongoose';

export interface IDayClosing {
  date: string;
  expectedCashPaise: number;
  actualCashPaise: number;
  variancePaise: number;
  note: string | null;
  closedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dayClosingSchema = new mongoose.Schema<IDayClosing>(
  {
    date: { type: String, required: true, unique: true },
    expectedCashPaise: { type: Number, required: true },
    actualCashPaise: { type: Number, required: true, min: 0 },
    variancePaise: { type: Number, required: true },
    note: { type: String, default: null, trim: true, maxlength: 300 },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'day_closings',
    timestamps: true,
  },
);

export const DayClosingModel: Model<IDayClosing> =
  mongoose.models.DayClosing || mongoose.model<IDayClosing>('DayClosing', dayClosingSchema);
