import mongoose, { type Model, type Types } from 'mongoose';
import {
  BUFFALO_STATES,
  BUFFALO_STATUSES,
  type BuffaloState,
  type BuffaloStatus,
} from '@raithupaladairy/shared';

/**
 * Minimal buffalo model needed for Phase 4A (Buffalo worker dashboard & production logging).
 * Full Buffalo admin management, calves, promotion & status history arrive in Phase 5.
 */
export interface IBuffalo {
  name: string;
  breed: string;
  sellerReportedMl: number;
  deliveryDate: string | null;
  status: BuffaloStatus;
  state: BuffaloState;
  stateDate: string | null;
  stateReason: string | null;
  motherId: Types.ObjectId | null;
  dob: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const buffaloSchema = new mongoose.Schema<IBuffalo>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    breed: { type: String, required: true, trim: true, maxlength: 100 },
    sellerReportedMl: { type: Number, required: true, default: 0, min: 0 },
    deliveryDate: { type: String, default: null },
    status: { type: String, enum: BUFFALO_STATUSES, default: 'milk_giving' },
    state: { type: String, enum: BUFFALO_STATES, default: 'active' },
    stateDate: { type: String, default: null },
    stateReason: { type: String, default: null, trim: true, maxlength: 300 },
    motherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buffalo', default: null },
    dob: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'buffaloes',
    timestamps: true,
  },
);

buffaloSchema.index({ state: 1, status: 1, name: 1 });
buffaloSchema.index({ motherId: 1 });

export const BuffaloModel: Model<IBuffalo> =
  mongoose.models.Buffalo || mongoose.model<IBuffalo>('Buffalo', buffaloSchema);
