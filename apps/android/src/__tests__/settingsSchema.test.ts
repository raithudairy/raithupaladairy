import { describe, expect, it } from 'vitest';
import { updateAppSettingsSchema } from '@raithupaladairy/shared';

describe('updateAppSettingsSchema', () => {
  it('accepts valid session cut-off and farmer reading bounds', () => {
    const parsed = updateAppSettingsSchema.safeParse({
      eveningStartHourIst: 13,
      eveningStartMinuteIst: 30,
      farmerReadingBounds: {
        thermometerMin: 30,
        thermometerMax: 45,
        lactometerMin: 18,
        lactometerMax: 38,
      },
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects empty update payload', () => {
    expect(updateAppSettingsSchema.safeParse({}).success).toBe(false);
  });

  it('rejects out-of-range hour/minute and inverted bounds', () => {
    expect(updateAppSettingsSchema.safeParse({ eveningStartHourIst: 24 }).success).toBe(false);
    expect(updateAppSettingsSchema.safeParse({ eveningStartMinuteIst: 60 }).success).toBe(false);
    expect(
      updateAppSettingsSchema.safeParse({
        farmerReadingBounds: {
          thermometerMin: 40,
          thermometerMax: 30,
          lactometerMin: 15,
          lactometerMax: 40,
        },
      }).success,
    ).toBe(false);
  });
});
