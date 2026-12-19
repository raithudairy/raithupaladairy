import mongoose, { type Model, type Types } from 'mongoose';
import { BUFFALO_STATUSES, type BuffaloStatus } from '@raithupaladairy/shared';

export interface IBuffaloStatusHistory {
  buffaloId: Types.ObjectId;
  status: BuffaloStatus;
  changedOn: string;
  changedBy: Types.ObjectId;
  createdAt: Date;
}

const buffaloStatusHistorySchema = new mongoose.Schema<IBuffaloStatusHistory>(
  {
    buffaloId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buffalo', required: true },
    status: { type: String, enum: BUFFALO_STATUSES, required: true },
    changedOn: { type: String, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'buffalo_status_history',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

buffaloStatusHistorySchema.index({ buffaloId: 1, changedOn: -1, createdAt: -1 });

export const BuffaloStatusHistoryModel: Model<IBuffaloStatusHistory> =
  mongoose.models.BuffaloStatusHistory ||
  mongoose.model<IBuffaloStatusHistory>('BuffaloStatusHistory', buffaloStatusHistorySchema);
