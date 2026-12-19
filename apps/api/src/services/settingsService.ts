import {
  DEFAULT_FARMER_READING_BOUNDS,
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
