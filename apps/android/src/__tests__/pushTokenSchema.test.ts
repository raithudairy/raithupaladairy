import { describe, expect, it } from 'vitest';
import { registerPushTokenSchema, unregisterPushTokenSchema } from '@raithupaladairy/shared';

describe('push token schemas', () => {
  it('accepts valid ExponentPushToken and ExpoPushToken formats', () => {
    expect(
      registerPushTokenSchema.safeParse({
        token: 'ExponentPushToken[abc123-_XYZ]',
        platform: 'android',
      }).success,
    ).toBe(true);
    expect(
      unregisterPushTokenSchema.safeParse({
        token: 'ExpoPushToken[abc123]',
      }).success,
    ).toBe(true);
  });

  it('rejects invalid token formats', () => {
    expect(registerPushTokenSchema.safeParse({ token: 'not-a-token' }).success).toBe(false);
    expect(unregisterPushTokenSchema.safeParse({ token: '' }).success).toBe(false);
  });
});
