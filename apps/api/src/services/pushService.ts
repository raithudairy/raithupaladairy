import type { Types } from 'mongoose';
import { APP_NAME, type NotificationType } from '@raithupaladairy/shared';
import { PushTokenModel } from '../models/PushToken.js';
import { UserModel } from '../models/User.js';

export const ANDROID_NOTIFICATION_CHANNEL_ID = 'dairy-alerts';
const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  priority: 'high';
  channelId: string;
  data?: Record<string, unknown>;
}

const TITLE_MAP: Record<NotificationType, string> = {
  new_customer: `${APP_NAME} · New Customer`,
  milk_entry: `${APP_NAME} · Milk Recorded`,
  grazing_absent: `${APP_NAME} · Attendance Alert`,
  bill_generated: `${APP_NAME} · Bill Ready`,
  payment_recorded: `${APP_NAME} · Payment Received`,
  worker_payment_recorded: `${APP_NAME} · Payment Recorded`,
  farmer_supply_recorded: `${APP_NAME} · Supply Recorded`,
  farmer_payment_recorded: `${APP_NAME} · Payment Recorded`,
};

export function getPushTitleForType(type: NotificationType): string {
  return TITLE_MAP[type] ?? APP_NAME;
}

export function buildExpoPushMessages(params: {
  tokens: string[];
  type: NotificationType;
  body: string;
  link?: string | null;
}): ExpoPushMessage[] {
  const title = getPushTitleForType(params.type);
  return params.tokens.map((to) => ({
    to,
    title,
    body: params.body,
    sound: 'default',
    priority: 'high',
    channelId: ANDROID_NOTIFICATION_CHANNEL_ID,
    data: {
      type: params.type,
      link: params.link ?? null,
    },
  }));
}

export function chunkArray<T>(items: T[], size = EXPO_BATCH_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

interface ExpoPushTicket {
  status?: 'ok' | 'error';
  details?: {
    error?: string;
  };
}

export function collectInvalidTokens(
  batch: ExpoPushMessage[],
  tickets: ExpoPushTicket[],
): string[] {
  const invalid: string[] = [];
  for (let i = 0; i < tickets.length; i += 1) {
    if (tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered') {
      const token = batch[i]?.to;
      if (token) invalid.push(token);
    }
  }
  return invalid;
}

/**
 * Sends high-priority heads-up push notifications (sound + banner) via Expo's Push API
 * to all registered devices for the given active users. Never throws.
 */
export async function sendPushToUsers(params: {
  userIds: Types.ObjectId[];
  type: NotificationType;
  message: string;
  link?: string | null;
}): Promise<void> {
  if (process.env.NODE_ENV === 'test' || params.userIds.length === 0) {
    return;
  }

  try {
    const activeUsers = await UserModel.find({
      _id: { $in: params.userIds },
      isActive: true,
    })
      .select('_id')
      .lean<{ _id: Types.ObjectId }[]>()
      .exec();

    if (activeUsers.length === 0) return;

    const tokenDocs = await PushTokenModel.find({
      userId: { $in: activeUsers.map((u) => u._id) },
    })
      .select('expoPushToken')
      .lean<{ expoPushToken: string }[]>()
      .exec();

    const uniqueTokens = [...new Set(tokenDocs.map((d) => d.expoPushToken))];
    if (uniqueTokens.length === 0) return;

    const messages = buildExpoPushMessages({
      tokens: uniqueTokens,
      type: params.type,
      body: params.message,
      link: params.link,
    });

    const invalidTokens: string[] = [];
    for (const batch of chunkArray(messages, EXPO_BATCH_SIZE)) {
      const res = await fetch(EXPO_PUSH_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
      });
      if (!res.ok) {
        console.warn(`[push] Expo Push API returned HTTP ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { data?: ExpoPushTicket[] };
      if (Array.isArray(json.data)) {
        invalidTokens.push(...collectInvalidTokens(batch, json.data));
      }
    }

    if (invalidTokens.length > 0) {
      await PushTokenModel.deleteMany({ expoPushToken: { $in: invalidTokens } }).exec();
    }
  } catch (err) {
    console.warn('[push] Failed to dispatch push notification:', err instanceof Error ? err.message : err);
  }
}
