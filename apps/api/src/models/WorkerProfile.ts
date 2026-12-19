import mongoose, { type Model, type Types } from 'mongoose';
import { WORKER_TYPES, type WorkerType } from '@raithupaladairy/shared';

export interface IWorkerProfile {
  userId: Types.ObjectId;
  workerType: WorkerType;
  createdAt: Date;
  updatedAt: Date;
}

const workerProfileSchema = new mongoose.Schema<IWorkerProfile>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    workerType: { type: String, enum: WORKER_TYPES, required: true, immutable: true },
  },
  {
    collection: 'worker_profiles',
    timestamps: true,
  },
);

workerProfileSchema.index({ userId: 1 }, { unique: true });
workerProfileSchema.index({ workerType: 1 });

export const WorkerProfileModel: Model<IWorkerProfile> =
  mongoose.models.WorkerProfile ||
  mongoose.model<IWorkerProfile>('WorkerProfile', workerProfileSchema);
