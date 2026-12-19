import mongoose, { type Model, type Types } from 'mongoose';
import {
  DEFAULT_FARMER_READING_BOUNDS,
  type FarmerReadingBounds,
} from '@raithupaladairy/shared';

export interface IAppSettings {
  key: string;
  eveningStartHourIst: number;
  eveningStartMinuteIst: number;
  farmerReadingBounds: FarmerReadingBounds;
  lastBackupAt: Date | null;
  updatedBy: Types.ObjectId | null;
  updatedAt: Date;
}

const appSettingsSchema = new mongoose.Schema<IAppSettings>(
  {
    key: { type: String, required: true, default: 'global' },
    eveningStartHourIst: { type: Number, default: 12, min: 0, max: 23 },
    eveningStartMinuteIst: { type: Number, default: 0, min: 0, max: 59 },
    farmerReadingBounds: {
      thermometerMin: { type: Number, default: DEFAULT_FARMER_READING_BOUNDS.thermometerMin },
      thermometerMax: { type: Number, default: DEFAULT_FARMER_READING_BOUNDS.thermometerMax },
      lactometerMin: { type: Number, default: DEFAULT_FARMER_READING_BOUNDS.lactometerMin },
      lactometerMax: { type: Number, default: DEFAULT_FARMER_READING_BOUNDS.lactometerMax },
    },
    lastBackupAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'app_settings',
    timestamps: { createdAt: false, updatedAt: true },
  },
);

appSettingsSchema.index({ key: 1 }, { unique: true });

export const AppSettingsModel: Model<IAppSettings> =
  mongoose.models.AppSettings ||
  mongoose.model<IAppSettings>('AppSettings', appSettingsSchema);
