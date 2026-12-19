import mongoose, { type Model, type Types } from 'mongoose';
import { MILK_SESSIONS, type MilkSession } from '@raithupaladairy/shared';

export interface IBuffaloProduction {
  buffaloId: Types.ObjectId;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const buffaloProductionSchema = new mongoose.Schema<IBuffaloProduction>(
  {
    buffaloId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buffalo', required: true },
    date: { type: String, required: true },
    month: { type: String, required: true },
    session: { type: String, enum: MILK_SESSIONS, required: true },
    quantityMl: { type: Number, required: true, min: 1 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'buffalo_production',
    timestamps: true,
  },
);

buffaloProductionSchema.index({ buffaloId: 1, date: 1, session: 1 }, { unique: true });
buffaloProductionSchema.index({ buffaloId: 1, month: 1, date: 1 });
buffaloProductionSchema.index({ createdBy: 1, month: 1 });

export const BuffaloProductionModel: Model<IBuffaloProduction> =
  mongoose.models.BuffaloProduction ||
  mongoose.model<IBuffaloProduction>('BuffaloProduction', buffaloProductionSchema);
