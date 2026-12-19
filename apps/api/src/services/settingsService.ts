import {
  DEFAULT_FARMER_READING_BOUNDS,
  type AppSettingsDTO,
  type FarmerReadingBounds,
} from '@raithupaladairy/shared';
import { AppSettingsModel } from '../models/AppSettings.js';

export async function getFarmerReadingBounds(): Promise<FarmerReadingBounds> {
  const doc = await AppSettingsModel.findOne({ key: 'global' })
    .select('farmerReadingBounds')
    .lean<{ farmerReadingBounds?: Partial<FarmerReadingBounds> }>()
    .exec();

  return {
    thermometerMin:
      doc?.farmerReadingBounds?.thermometerMin ?? DEFAULT_FARMER_READING_BOUNDS.thermometerMin,
    thermometerMax:
      doc?.farmerReadingBounds?.thermometerMax ?? DEFAULT_FARMER_READING_BOUNDS.thermometerMax,
    lactometerMin:
      doc?.farmerReadingBounds?.lactometerMin ?? DEFAULT_FARMER_READING_BOUNDS.lactometerMin,
    lactometerMax:
      doc?.farmerReadingBounds?.lactometerMax ?? DEFAULT_FARMER_READING_BOUNDS.lactometerMax,
  };
}

export function toAppSettingsDto(doc: {
  eveningStartHourIst?: number;
  eveningStartMinuteIst?: number;
  farmerReadingBounds?: Partial<FarmerReadingBounds>;
  lastBackupAt?: Date | null;
  updatedAt?: Date | null;
} | null): AppSettingsDTO {
  return {
    eveningStartHourIst: doc?.eveningStartHourIst ?? 12,
    eveningStartMinuteIst: doc?.eveningStartMinuteIst ?? 0,
    farmerReadingBounds: {
      thermometerMin:
        doc?.farmerReadingBounds?.thermometerMin ?? DEFAULT_FARMER_READING_BOUNDS.thermometerMin,
      thermometerMax:
        doc?.farmerReadingBounds?.thermometerMax ?? DEFAULT_FARMER_READING_BOUNDS.thermometerMax,
      lactometerMin:
        doc?.farmerReadingBounds?.lactometerMin ?? DEFAULT_FARMER_READING_BOUNDS.lactometerMin,
      lactometerMax:
        doc?.farmerReadingBounds?.lactometerMax ?? DEFAULT_FARMER_READING_BOUNDS.lactometerMax,
    },
    lastBackupAt: doc?.lastBackupAt ? doc.lastBackupAt.toISOString() : null,
    updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : null,
  };
}

export async function getGlobalSettings(): Promise<AppSettingsDTO> {
  const doc = await AppSettingsModel.findOne({ key: 'global' }).lean().exec();
  return toAppSettingsDto(doc);
}
