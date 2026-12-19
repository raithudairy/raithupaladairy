import { describe, expect, it } from 'vitest';
import {
  ANDROID_NOTIFICATION_CHANNEL_ID,
  buildExpoPushMessages,
  chunkArray,
  collectInvalidTokens,
  getPushTitleForType,
} from '../services/pushService.js';

describe('pushService helpers', () => {
  it('builds high-priority heads-up Expo push messages with sound and dairy-alerts channel', () => {
    const msgs = buildExpoPushMessages({
      tokens: ['ExponentPushToken[abc123]', 'ExponentPushToken[xyz789]'],
      type: 'milk_entry',
      body: 'Morning milk recorded: 1½ L on 20 Dec 2026.',
      link: '/customer/milk',
    });

    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toEqual({
      to: 'ExponentPushToken[abc123]',
      title: getPushTitleForType('milk_entry'),
      body: 'Morning milk recorded: 1½ L on 20 Dec 2026.',
      sound: 'default',
      priority: 'high',
      channelId: ANDROID_NOTIFICATION_CHANNEL_ID,
      data: { type: 'milk_entry', link: '/customer/milk' },
    });
  });

  it('chunks messages into batches respecting Expo 100-message limit', () => {
    const items = Array.from({ length: 205 }, (_, i) => i);
    const chunks = chunkArray(items, 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 5]);
  });

  it('collects only DeviceNotRegistered tokens for cleanup', () => {
    const batch = buildExpoPushMessages({
      tokens: ['ExponentPushToken[ok]', 'ExponentPushToken[gone]', 'ExponentPushToken[rate]'],
      type: 'bill_generated',
      body: 'Bill ready',
    });

    const invalid = collectInvalidTokens(batch, [
      { status: 'ok' },
      { status: 'error', details: { error: 'DeviceNotRegistered' } },
      { status: 'error', details: { error: 'MessageRateExceeded' } },
    ]);

    expect(invalid).toEqual(['ExponentPushToken[gone]']);
  });
});
