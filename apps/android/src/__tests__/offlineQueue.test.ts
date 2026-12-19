import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import {
  EXPIRED_ENTRY_MESSAGE,
  OFFLINE_QUEUE_KEY,
  dismissOfflineEntry,
  enqueueOfflineDelivery,
  markExpiredItems,
  readOfflineQueue,
  setOfflineQueueStorageForTests,
  syncOfflineQueue,
} from '../lib/offlineQueue';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: vi.fn(async (key: string) => map.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      map.set(key, value);
    }),
  };
}

describe('delivery offlineQueue', () => {
  let storage: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    storage = createMemoryStorage();
    setOfflineQueueStorageForTests(storage);
  });

  afterEach(() => {
    setOfflineQueueStorageForTests(null);
  });

  it('enqueues entries with clientRequestId and deduplicates identical IDs', async () => {
    await enqueueOfflineDelivery({
      clientRequestId: 'req-0001',
      customerId: 'c1',
      customerName: 'Lakshmi',
      session: 'morning',
      quantityMl: 1000,
      queuedDateIst: '2026-12-20',
    });
    const afterDup = await enqueueOfflineDelivery({
      clientRequestId: 'req-0001',
      customerId: 'c1',
      customerName: 'Lakshmi',
      session: 'morning',
      quantityMl: 1000,
      queuedDateIst: '2026-12-20',
    });

    expect(afterDup).toHaveLength(1);
    expect(afterDup[0]?.status).toBe('pending_sync');
    expect(storage.map.has(OFFLINE_QUEUE_KEY)).toBe(true);
  });

  it('keeps expired entries from earlier IST days visible until dismissed', async () => {
    await enqueueOfflineDelivery({
      clientRequestId: 'req-old',
      customerId: 'c1',
      customerName: 'Ramesh',
      session: 'evening',
      quantityMl: 500,
      queuedDateIst: '2026-12-19',
    });

    const submit = vi.fn();
    const res = await syncOfflineQueue('2026-12-20', submit);

    expect(submit).not.toHaveBeenCalled();
    expect(res.expiredCount).toBe(1);
    expect(res.items[0]?.status).toBe('expired');
    expect(res.items[0]?.errorMessage).toBe(EXPIRED_ENTRY_MESSAGE);

    const afterDismiss = await dismissOfflineEntry('req-old');
    expect(afterDismiss).toHaveLength(0);
  });

  it('syncs today entries idempotently and removes 409 duplicates safely', async () => {
    await enqueueOfflineDelivery({
      clientRequestId: 'req-ok',
      customerId: 'c1',
      customerName: 'Lakshmi',
      session: 'morning',
      quantityMl: 1000,
      queuedDateIst: '2026-12-20',
    });
    await enqueueOfflineDelivery({
      clientRequestId: 'req-dup',
      customerId: 'c2',
      customerName: 'Sita',
      session: 'morning',
      quantityMl: 500,
      queuedDateIst: '2026-12-20',
    });

    const submit = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new ApiError(409, 'Already recorded', 'DUPLICATE'));

    const res = await syncOfflineQueue('2026-12-20', submit);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ clientRequestId: 'req-ok' });
    expect(submit.mock.calls[1]?.[0]).toMatchObject({ clientRequestId: 'req-dup' });
    expect(res.syncedCount).toBe(1);
    expect(res.duplicateCount).toBe(1);
    expect(await readOfflineQueue()).toHaveLength(0);
  });

  it('stops syncing and leaves remaining items pending_sync on network failure', async () => {
    await enqueueOfflineDelivery({
      clientRequestId: 'req-net',
      customerId: 'c1',
      customerName: 'Lakshmi',
      session: 'morning',
      quantityMl: 1000,
      queuedDateIst: '2026-12-20',
    });

    const submit = vi.fn().mockRejectedValueOnce(new TypeError('Network request failed'));
    const res = await syncOfflineQueue('2026-12-20', submit);

    expect(res.stoppedOffline).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.status).toBe('pending_sync');
  });

  it('markExpiredItems marks only older dates', () => {
    const marked = markExpiredItems(
      [
        {
          clientRequestId: 'a',
          customerId: 'c1',
          customerName: 'A',
          session: 'morning',
          quantityMl: 500,
          queuedDateIst: '2026-12-19',
          status: 'pending_sync',
          createdAt: '2026-12-19T00:00:00Z',
        },
        {
          clientRequestId: 'b',
          customerId: 'c2',
          customerName: 'B',
          session: 'morning',
          quantityMl: 500,
          queuedDateIst: '2026-12-20',
          status: 'pending_sync',
          createdAt: '2026-12-20T00:00:00Z',
        },
      ],
      '2026-12-20',
    );
    expect(marked[0]?.status).toBe('expired');
    expect(marked[1]?.status).toBe('pending_sync');
  });
});
