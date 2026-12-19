import mongoose, { type Model, type Types } from 'mongoose';

export interface IWage {
  workerId: Types.ObjectId;
  dailyWagePaise: number;
  effectiveFrom: string;
  setBy: Types.ObjectId;
  setAt: Date;
}

const wageSchema = new mongoose.Schema<IWage>(
  {
    workerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    dailyWagePaise: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: String, required: true },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    setAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'wages',
    timestamps: false,
  },
);

wageSchema.index({ workerId: 1, effectiveFrom: 1 }, { unique: true });
wageSchema.index({ workerId: 1, effectiveFrom: -1 });

export const WageModel: Model<IWage> =
  mongoose.models.Wage || mongoose.model<IWage>('Wage', wageSchema);
