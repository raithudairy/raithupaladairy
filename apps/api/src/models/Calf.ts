import mongoose, { type Model, type Types } from 'mongoose';
import { CALF_SEXES, type CalfSex } from '@raithupaladairy/shared';

export interface ICalf {
  motherId: Types.ObjectId;
  name: string;
  dob: string;
  sex: CalfSex;
  isGrown: boolean;
  grownOn: string | null;
  promotedBuffaloId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const calfSchema = new mongoose.Schema<ICalf>(
  {
    motherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buffalo', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    dob: { type: String, required: true },
    sex: { type: String, enum: CALF_SEXES, required: true },
    isGrown: { type: Boolean, default: false, required: true },
    grownOn: { type: String, default: null },
    promotedBuffaloId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buffalo', default: null },
  },
  {
    collection: 'calves',
    timestamps: true,
  },
);

// Enforces at most one current (not yet grown) calf per mother buffalo at the DB level
calfSchema.index(
  { motherId: 1 },
  { unique: true, partialFilterExpression: { isGrown: false } },
);
calfSchema.index({ motherId: 1, isGrown: 1 });

export const CalfModel: Model<ICalf> =
  mongoose.models.Calf || mongoose.model<ICalf>('Calf', calfSchema);
