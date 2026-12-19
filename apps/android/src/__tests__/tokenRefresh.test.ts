import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResponse } from '@raithupaladairy/shared';
import {
  apiFetch,
  clearSession,
  getAccessToken,
  persistSession,
  refreshSession,
  setApiBaseUrlForTests,
  setRetryTimingForTests,
  setSessionInvalidatedHandler,
} from '../lib/api';
import {
  getRefreshToken,
  setSecureStorageAdapterForTests,
} from '../lib/tokenStorage';

const sampleUser = {
  id: 'u-1',
  name: 'Lakshmi',
  phone: '+919848011223',
  email: null,
  emailVerified: false,
  role: 'customer' as const,
  isActive: true,
  deactivatedAt: null,
  deactivationReason: null,
  mustChangePassword: false,
  preferredLanguage: 'en' as const,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function createMemorySecureStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItemAsync: vi.fn(async (key: string) => map.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      map.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      map.delete(key);
    }),
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('token refresh (body refreshToken + expo-secure-store)', () => {
  let store: ReturnType<typeof createMemorySecureStore>;

  beforeEach(async () => {
    store = createMemorySecureStore();
    setSecureStorageAdapterForTests(store);
    setApiBaseUrlForTests('https://api.test.local');
    setRetryTimingForTests({ slowThresholdMs: 500, retryDelaysMs: [5] });
    setSessionInvalidatedHandler(null);
    await clearSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setSecureStorageAdapterForTests(null);
    setApiBaseUrlForTests(null);
  });

  it('refreshes using body refreshToken, stores rotated token in SecureStore, and retries original request', async () => {
    await persistSession({
      accessToken: 'expired-acc',
      refreshToken: 'old-ref',
      user: sampleUser,
    });

    const refreshed: AuthResponse = {
      accessToken: 'new-acc',
      refreshToken: 'new-ref',
      user: sampleUser,
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ error: { statusCode: 401, code: 'TOKEN_EXPIRED', message: 'Expired' } }, 401),
      )
      .mockResolvedValueOnce(jsonResponse(refreshed, 200))
      .mockResolvedValueOnce(jsonResponse({ user: sampleUser }, 200));

    const res = await apiFetch<{ user: typeof sampleUser }>('/me');
    expect(res.user.id).toBe('u-1');
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Refresh call used JSON body with old refreshToken
    expect(fetchSpy.mock.calls[1]![0]).toBe('https://api.test.local/auth/refresh');
    expect(fetchSpy.mock.calls[1]![1]?.body).toBe(JSON.stringify({ refreshToken: 'old-ref' }));

    // Rotated tokens persisted
    expect(getAccessToken()).toBe('new-acc');
    expect(await getRefreshToken()).toBe('new-ref');

    // Retried request used new access token
    const retryHeaders = fetchSpy.mock.calls[2]![1]?.headers as Headers;
    expect(retryHeaders.get('Authorization')).toBe('Bearer new-acc');
  });

  it('deduplicates concurrent refreshSession calls (single-flight)', async () => {
    await persistSession({
      accessToken: 'old-acc',
      refreshToken: 'old-ref',
      user: sampleUser,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          accessToken: 'fresh-acc',
          refreshToken: 'fresh-ref',
          user: sampleUser,
        },
        200,
      ),
    );

    const [a, b, c] = await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(a?.accessToken).toBe('fresh-acc');
    expect(b?.accessToken).toBe('fresh-acc');
    expect(c?.accessToken).toBe('fresh-acc');
    expect(await getRefreshToken()).toBe('fresh-ref');
  });

  it('clears SecureStore and notifies expired when refresh token is rejected', async () => {
    await persistSession({
      accessToken: 'old-acc',
      refreshToken: 'revoked-ref',
      user: sampleUser,
    });

    const onInvalidated = vi.fn();
    setSessionInvalidatedHandler(onInvalidated);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ error: { statusCode: 401, code: 'TOKEN_INVALID', message: 'Invalid' } }, 401),
      )
      .mockResolvedValueOnce(
        jsonResponse({ error: { statusCode: 401, code: 'TOKEN_REVOKED', message: 'Revoked' } }, 401),
      );

    await expect(apiFetch('/me')).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
    expect(onInvalidated).toHaveBeenCalledWith('expired');
  });

  it('keeps stored refresh token on transient network outage during refresh', async () => {
    await persistSession({
      accessToken: 'old-acc',
      refreshToken: 'keep-me-ref',
      user: sampleUser,
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));

    const res = await refreshSession();
    expect(res).toBeNull();
    expect(await getRefreshToken()).toBe('keep-me-ref');
  });
});
