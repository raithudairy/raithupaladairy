import type { MilkSession } from '@raithupaladairy/shared';
import { ApiError } from './api';

/**
 * Delivery offline queue backed by non-sensitive AsyncStorage.
 * Auth tokens are NEVER stored here (always expo-secure-store).
 */
export const OFFLINE_QUEUE_KEY = 'rpd_delivery_offline_queue_v1';
export const EXPIRED_ENTRY_MESSAGE =
  'This entry is from an earlier day. Ask the admin to add it.';

export type OfflineQueueStatus = 'pending_sync' | 'expired' | 'failed';

export interface OfflineDeliveryItem {
  clientRequestId: string;
  customerId: string;
  customerName: string;
  session: MilkSession;
  quantityMl: number;
  queuedDateIst: string;
  status: OfflineQueueStatus;
  errorMessage?: string;
  createdAt: string;
}

export interface KeyValueStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

let customStorage: KeyValueStorageAdapter | null = null;
let cachedDefaultStorage: KeyValueStorageAdapter | null = null;

async function getStorage(): Promise<KeyValueStorageAdapter> {
  if (customStorage) return customStorage;
  if (!cachedDefaultStorage) {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    cachedDefaultStorage = {
      getItem: (key) => AsyncStorage.getItem(key),
      setItem: (key, value) => AsyncStorage.setItem(key, value),
    };
  }
  return cachedDefaultStorage;
}

export function setOfflineQueueStorageForTests(adapter: KeyValueStorageAdapter | null): void {
  customStorage = adapter;
}

export function makeClientRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `mob-${Date.now()}-${rand}`;
}

export async function readOfflineQueue(): Promise<OfflineDeliveryItem[]> {
  try {
    const storage = await getStorage();
    const raw = await storage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineDeliveryItem[]) : [];
  } catch {
    return [];
  }
}

export async function writeOfflineQueue(items: OfflineDeliveryItem[]): Promise<void> {
  const storage = await getStorage();
  await storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
}

export async function enqueueOfflineDelivery(
  entry: Omit<OfflineDeliveryItem, 'status' | 'createdAt' | 'errorMessage'> & {
    clientRequestId?: string;
  },
): Promise<OfflineDeliveryItem[]> {
  const current = await readOfflineQueue();
  const nextItem: OfflineDeliveryItem = {
    clientRequestId: entry.clientRequestId ?? makeClientRequestId(),
    customerId: entry.customerId,
    customerName: entry.customerName,
    session: entry.session,
    quantityMl: entry.quantityMl,
    queuedDateIst: entry.queuedDateIst,
    status: 'pending_sync',
    createdAt: new Date().toISOString(),
  };

  // Deduplicate if same clientRequestId already queued
  const exists = current.some((i) => i.clientRequestId === nextItem.clientRequestId);
  const next = exists ? current : [nextItem, ...current];
  await writeOfflineQueue(next);
  return next;
}

export async function dismissOfflineEntry(clientRequestId: string): Promise<OfflineDeliveryItem[]> {
  const current = await readOfflineQueue();
  const next = current.filter((i) => i.clientRequestId !== clientRequestId);
  await writeOfflineQueue(next);
  return next;
}

/**
 * Marks any queued entries from earlier IST days as 'expired' so they remain
 * visible to the delivery person with a Dismiss button (never silently dropped).
 */
export function markExpiredItems(
  items: OfflineDeliveryItem[],
  todayIst: string,
): OfflineDeliveryItem[] {
  return items.map((item) => {
    if (item.status !== 'expired' && item.queuedDateIst !== todayIst) {
      return {
        ...item,
        status: 'expired',
        errorMessage: EXPIRED_ENTRY_MESSAGE,
      };
    }
    return item;
  });
}

export interface SyncOfflineQueueResult {
  items: OfflineDeliveryItem[];
  syncedCount: number;
  duplicateCount: number;
  expiredCount: number;
  failedCount: number;
  stoppedOffline: boolean;
}

export async function syncOfflineQueue(
  todayIst: string,
  submit: (payload: {
    customerId: string;
    session: MilkSession;
    quantityMl: number;
    clientRequestId: string;
    queuedDateIst: string;
  }) => Promise<unknown>,
): Promise<SyncOfflineQueueResult> {
  const initial = markExpiredItems(await readOfflineQueue(), todayIst);
  let items = [...initial];
  let syncedCount = 0;
  let duplicateCount = 0;
  let expiredCount = initial.filter((i) => i.status === 'expired').length;
  let failedCount = 0;
  let stoppedOffline = false;

  // Sync oldest pending/failed entries first
  const candidates = items
    .filter((i) => i.status === 'pending_sync' || i.status === 'failed')
    .slice()
    .reverse();

  for (const item of candidates) {
    try {
      await submit({
        customerId: item.customerId,
        session: item.session,
        quantityMl: item.quantityMl,
        clientRequestId: item.clientRequestId,
        queuedDateIst: item.queuedDateIst,
      });
      items = items.filter((q) => q.clientRequestId !== item.clientRequestId);
      syncedCount += 1;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DATE_EXPIRED') {
        items = items.map((q) =>
          q.clientRequestId === item.clientRequestId
            ? { ...q, status: 'expired', errorMessage: EXPIRED_ENTRY_MESSAGE }
            : q,
        );
        expiredCount += 1;
      } else if (err instanceof ApiError && err.statusCode === 409) {
        // Already recorded on server (idempotent duplicate) — remove from queue safely
        items = items.filter((q) => q.clientRequestId !== item.clientRequestId);
        duplicateCount += 1;
      } else if (err instanceof ApiError) {
        items = items.map((q) =>
          q.clientRequestId === item.clientRequestId
            ? { ...q, status: 'failed', errorMessage: err.message }
            : q,
        );
        failedCount += 1;
      } else {
        // Network still unreachable — leave remaining items pending_sync
        stoppedOffline = true;
        break;
      }
    }
  }

  await writeOfflineQueue(items);
  return {
    items,
    syncedCount,
    duplicateCount,
    expiredCount,
    failedCount,
    stoppedOffline,
  };
}
