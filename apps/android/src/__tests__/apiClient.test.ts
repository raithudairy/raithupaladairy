import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiFetch,
  clearSession,
  getAccessToken,
  logoutSession,
  persistSession,
  setApiBaseUrlForTests,
  setConnectingChangeHandler,
  setRetryTimingForTests,
  setSessionInvalidatedHandler,
  type ConnectingState,
} from '../lib/api';
import { normalizeApiBaseUrl } from '../lib/config';
import {
  REFRESH_TOKEN_KEY,
  getRefreshToken,
  setSecureStorageAdapterForTests,
} from '../lib/tokenStorage';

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

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('normalizeApiBaseUrl', () => {
  it('strips trailing slashes', () => {
    expect(normalizeApiBaseUrl('https://api.example.com///', false)).toBe('https://api.example.com');
  });

  it('allows http:// only in development builds', () => {
    expect(normalizeApiBaseUrl('http://192.168.1.5:4000/', true)).toBe('http://192.168.1.5:4000');
  });

  it('rejects http:// in production builds', () => {
    expect(() => normalizeApiBaseUrl('http://api.example.com', false)).toThrow(/HTTPS/i);
  });
});

describe('apiFetch', () => {
  let store: ReturnType<typeof createMemorySecureStore>;

  beforeEach(async () => {
    store = createMemorySecureStore();
    setSecureStorageAdapterForTests(store);
    setApiBaseUrlForTests('https://api.test.local');
    setRetryTimingForTests({ slowThresholdMs: 20, retryDelaysMs: [5, 5] });
    setSessionInvalidatedHandler(null);
    setConnectingChangeHandler(null);
    await clearSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setSecureStorageAdapterForTests(null);
    setApiBaseUrlForTests(null);
  });

  it('attaches Bearer access token and parses JSON response', async () => {
    await persistSession({
      accessToken: 'acc-123',
      refreshToken: 'ref-123',
      user: {
        id: 'u1',
        name: 'Lakshmi',
        phone: '+919848011223',
        email: null,
        emailVerified: false,
        role: 'customer',
        isActive: true,
        deactivatedAt: null,
        deactivationReason: null,
        mustChangePassword: false,
        preferredLanguage: 'en',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const data = await apiFetch<{ ok: boolean }>('/me');
    expect(data).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    const headers = init?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer acc-123');
    expect(store.map.get(REFRESH_TOKEN_KEY)).toBe('ref-123');
  });

  it('parses structured ApiError with code and Retry-After', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            statusCode: 429,
            code: 'ACCOUNT_LOCKED',
            message: 'Too many attempts.',
          },
        },
        429,
        { 'Retry-After': '120' },
      ),
    );

    await expect(
      apiFetch('/auth/login', { method: 'POST', skipAuth: true, body: '{}' }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      statusCode: 429,
      code: 'ACCOUNT_LOCKED',
      retryAfterSeconds: 120,
    });
  });

  it('clears tokens and triggers deactivated handler on ACCOUNT_DEACTIVATED', async () => {
    await persistSession({
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: {
        id: 'u1',
        name: 'Ravi',
        phone: '+919848011223',
        email: null,
        emailVerified: false,
        role: 'customer',
        isActive: true,
        deactivatedAt: null,
        deactivationReason: null,
        mustChangePassword: false,
        preferredLanguage: 'en',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    });

    const onInvalidated = vi.fn();
    setSessionInvalidatedHandler(onInvalidated);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            statusCode: 403,
            code: 'ACCOUNT_DEACTIVATED',
            message: 'Your account is deactivated.',
          },
        },
        403,
      ),
    );

    await expect(apiFetch('/me')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
    expect(onInvalidated).toHaveBeenCalledWith('deactivated');
  });

  it('emits Connecting state and retries GET automatically on 503 wake-up error', async () => {
    const events: ConnectingState[] = [];
    setConnectingChangeHandler((s) => events.push(s));

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Waking up', { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ status: 'ok' }));

    const result = await apiFetch<{ status: string }>('/health', { skipAuth: true });
    expect(result).toEqual({ status: 'ok' });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(events.some((e) => e.isConnecting)).toBe(true);
    expect(events[events.length - 1]?.isConnecting).toBe(false);
  });

  it('logout revokes refreshToken via body and clears SecureStore even if network fails', async () => {
    await persistSession({
      accessToken: 'acc-logout',
      refreshToken: 'ref-logout',
      user: {
        id: 'u1',
        name: 'Test',
        phone: '+919848011223',
        email: null,
        emailVerified: false,
        role: 'customer',
        isActive: true,
        deactivatedAt: null,
        deactivationReason: null,
        mustChangePassword: false,
        preferredLanguage: 'en',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Network request failed'));

    await logoutSession();
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.test.local/auth/logout',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'ref-logout' }),
      }),
    );
    expect(getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
  });
});
