import mongoose, { type Model, type Types } from 'mongoose';

export interface IBuffaloWorkerSalary {
  workerId: Types.ObjectId;
  monthlySalaryPaise: number;
  effectiveFromMonth: string;
  setBy: Types.ObjectId;
  setAt: Date;
}

const buffaloWorkerSalarySchema = new mongoose.Schema<IBuffaloWorkerSalary>(
  {
    workerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    monthlySalaryPaise: { type: Number, required: true, min: 0 },
    effectiveFromMonth: { type: String, required: true },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    setAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'buffalo_worker_salaries',
    timestamps: false,
  },
);

buffaloWorkerSalarySchema.index({ workerId: 1, effectiveFromMonth: 1 }, { unique: true });
buffaloWorkerSalarySchema.index({ workerId: 1, effectiveFromMonth: -1 });

export const BuffaloWorkerSalaryModel: Model<IBuffaloWorkerSalary> =
  mongoose.models.BuffaloWorkerSalary ||
  mongoose.model<IBuffaloWorkerSalary>('BuffaloWorkerSalary', buffaloWorkerSalarySchema);
