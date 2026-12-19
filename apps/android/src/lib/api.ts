import type { AuthResponse } from '@raithupaladairy/shared';
import { API_BASE_URL } from './config';
import { clearRefreshToken, getRefreshToken, setRefreshToken } from './tokenStorage';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code?: string;
  public readonly retryAfterSeconds?: number;
  public readonly fieldErrors?: Record<string, string[] | undefined>;

  constructor(
    statusCode: number,
    message: string,
    code?: string,
    fieldErrors?: Record<string, string[] | undefined>,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.fieldErrors = fieldErrors;
    this.name = 'ApiError';
  }
}

export type SessionInvalidatedReason = 'expired' | 'deactivated';

export interface ConnectingState {
  isConnecting: boolean;
  attempt: number;
  message: string | null;
}

const SLOW_THRESHOLD_MS = 2500;
const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const DEFAULT_GET_RETRY_DELAYS_MS = [1500, 3000, 5000];

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;
let onSessionInvalidated: ((reason: SessionInvalidatedReason) => void) | null = null;
let onConnectingChange: ((state: ConnectingState) => void) | null = null;
let customBaseUrl: string | null = null;
let slowThresholdMs = SLOW_THRESHOLD_MS;
let retryDelaysMs: number[] = DEFAULT_GET_RETRY_DELAYS_MS;

function getBaseUrl(): string {
  return (customBaseUrl ?? API_BASE_URL).replace(/\/+$/, '');
}

/** Test helpers */
export function setApiBaseUrlForTests(url: string | null): void {
  customBaseUrl = url;
}

export function setRetryTimingForTests(opts: {
  slowThresholdMs?: number;
  retryDelaysMs?: number[];
}): void {
  slowThresholdMs = opts.slowThresholdMs ?? SLOW_THRESHOLD_MS;
  retryDelaysMs = opts.retryDelaysMs ?? DEFAULT_GET_RETRY_DELAYS_MS;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setSessionInvalidatedHandler(
  handler: ((reason: SessionInvalidatedReason) => void) | null,
): void {
  onSessionInvalidated = handler;
}

export function setConnectingChangeHandler(
  handler: ((state: ConnectingState) => void) | null,
): void {
  onConnectingChange = handler;
}

function emitConnecting(state: ConnectingState): void {
  onConnectingChange?.(state);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return false;
  if (err instanceof Error) {
    // React Native / Node fetch network failures & timeouts
    return (
      err.name === 'TypeError' ||
      err.name === 'AbortError' ||
      /network request failed|failed to fetch|timeout|econnrefused|enotfound/i.test(err.message)
    );
  }
  return false;
}

export async function parseApiError(response: Response): Promise<ApiError> {
  const retryHeader = response.headers.get('Retry-After');
  const headerSeconds = retryHeader ? Number(retryHeader) : NaN;
  const fallbackRetry =
    Number.isFinite(headerSeconds) && headerSeconds > 0 ? Math.ceil(headerSeconds) : undefined;

  try {
    const body = (await response.json()) as {
      error?: {
        statusCode?: number;
        code?: string;
        message?: string;
        retryAfterSeconds?: number;
        fieldErrors?: Record<string, string[] | undefined>;
      };
    };
    const err = body.error;
    const retryAfterSeconds =
      typeof err?.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0
        ? err.retryAfterSeconds
        : fallbackRetry;
    return new ApiError(
      err?.statusCode ?? response.status,
      err?.message ?? `HTTP ${response.status} ${response.statusText}`,
      err?.code,
      err?.fieldErrors,
      retryAfterSeconds,
    );
  } catch {
    return new ApiError(
      response.status,
      `HTTP ${response.status} ${response.statusText}`,
      undefined,
      undefined,
      fallbackRetry,
    );
  }
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const cloned = response.clone();
    const body = (await cloned.json()) as { error?: { code?: string } };
    return body.error?.code;
  } catch {
    return undefined;
  }
}

/**
 * Saves an AuthResponse session: access token in memory, refresh token in expo-secure-store.
 */
export async function persistSession(session: AuthResponse): Promise<void> {
  inMemoryAccessToken = session.accessToken;
  if (session.refreshToken) {
    await setRefreshToken(session.refreshToken);
  }
}

/**
 * Clears in-memory access token and deletes refresh token from expo-secure-store.
 */
export async function clearSession(): Promise<void> {
  inMemoryAccessToken = null;
  await clearRefreshToken();
}

/**
 * Single-flight token refresh using the refresh token stored in expo-secure-store.
 * Sends { refreshToken } in the JSON request body (no cookies / no CORS dependency).
 */
export async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const storedRefreshToken = await getRefreshToken();
    if (!storedRefreshToken) {
      inMemoryAccessToken = null;
      return null;
    }

    const baseUrl = getBaseUrl();
    const maxAttempts = retryDelaysMs.length + 1;
    let slowTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      emitConnecting({
        isConnecting: true,
        attempt: 1,
        message: 'Connecting to server...',
      });
    }, slowThresholdMs);

    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const response = await fetch(`${baseUrl}/auth/refresh`, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ refreshToken: storedRefreshToken }),
          });

          if (TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts) {
            emitConnecting({
              isConnecting: true,
              attempt: attempt + 1,
              message: 'Connecting to server...',
            });
            await sleep(retryDelaysMs[attempt - 1] ?? 2000);
            continue;
          }

          if (!response.ok) {
            const code = await readErrorCode(response);
            await clearSession();
            if (code === 'ACCOUNT_DEACTIVATED') {
              onSessionInvalidated?.('deactivated');
            }
            return null;
          }

          const data = (await response.json()) as AuthResponse;
          await persistSession(data);
          return data;
        } catch (err) {
          if (isTransientNetworkError(err) && attempt < maxAttempts) {
            emitConnecting({
              isConnecting: true,
              attempt: attempt + 1,
              message: 'Connecting to server...',
            });
            await sleep(retryDelaysMs[attempt - 1] ?? 2000);
            continue;
          }
          // Network outage during cold start or offline launch: keep stored refreshToken
          // so the user can retry once connectivity returns instead of being signed out.
          return null;
        }
      }
      return null;
    } finally {
      if (slowTimer) {
        clearTimeout(slowTimer);
        slowTimer = null;
      }
      emitConnecting({ isConnecting: false, attempt: 0, message: null });
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefresh?: boolean;
  /** Allow automatic retry for transient Render wake-up errors (default: true for GET/HEAD). */
  retryOnWakeUp?: boolean;
}

function buildHeaders(
  baseHeaders: HeadersInit | undefined,
  body: RequestInit['body'],
  token: string | null,
  skipAuth: boolean | undefined,
): Headers {
  const h = new Headers(baseHeaders);
  if (!h.has('Accept')) h.set('Accept', 'application/json');
  if (body && !h.has('Content-Type')) h.set('Content-Type', 'application/json');
  if (!skipAuth && token) h.set('Authorization', `Bearer ${token}`);
  return h;
}

async function fetchWithWakeUpRetry(
  url: string,
  init: RequestInit,
  canRetry: boolean,
): Promise<Response> {
  const maxAttempts = canRetry ? retryDelaysMs.length + 1 : 1;
  let showedConnecting = false;
  let slowTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    showedConnecting = true;
    emitConnecting({
      isConnecting: true,
      attempt: 1,
      message: 'Connecting to server...',
    });
  }, slowThresholdMs);

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, init);
        if (canRetry && TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts) {
          showedConnecting = true;
          emitConnecting({
            isConnecting: true,
            attempt: attempt + 1,
            message: 'Connecting to server...',
          });
          await sleep(retryDelaysMs[attempt - 1] ?? 2000);
          continue;
        }
        return response;
      } catch (err) {
        if (canRetry && isTransientNetworkError(err) && attempt < maxAttempts) {
          showedConnecting = true;
          emitConnecting({
            isConnecting: true,
            attempt: attempt + 1,
            message: 'Connecting to server...',
          });
          await sleep(retryDelaysMs[attempt - 1] ?? 2000);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Unable to connect to server');
  } finally {
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
    if (showedConnecting) {
      emitConnecting({ isConnecting: false, attempt: 0, message: null });
    }
  }
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipAuth, skipRefresh, retryOnWakeUp, headers, ...rest } = options;
  const method = (rest.method ?? 'GET').toUpperCase();
  const canRetry = retryOnWakeUp ?? (method === 'GET' || method === 'HEAD');
  const url = `${getBaseUrl()}${path}`;

  let response = await fetchWithWakeUpRetry(
    url,
    {
      ...rest,
      method,
      headers: buildHeaders(headers, rest.body, inMemoryAccessToken, skipAuth),
    },
    canRetry,
  );

  // Handle deactivated account on 403 or 401 when authenticated
  if (!skipAuth && (response.status === 401 || response.status === 403)) {
    const code = await readErrorCode(response);
    if (code === 'ACCOUNT_DEACTIVATED') {
      await clearSession();
      onSessionInvalidated?.('deactivated');
      throw await parseApiError(response);
    }

    if (response.status === 401 && !skipRefresh) {
      const refreshed = await refreshSession();
      if (refreshed) {
        response = await fetchWithWakeUpRetry(
          url,
          {
            ...rest,
            method,
            headers: buildHeaders(headers, rest.body, refreshed.accessToken, skipAuth),
          },
          canRetry,
        );

        if (response.status === 401 || response.status === 403) {
          const retryCode = await readErrorCode(response);
          if (retryCode === 'ACCOUNT_DEACTIVATED') {
            await clearSession();
            onSessionInvalidated?.('deactivated');
          }
        }
      } else {
        // Only invalidate session if refresh cleared the token (revoked/expired/missing).
        // If offline with a stored token still present, let the caller show a retryable error.
        const stillHasToken = await getRefreshToken();
        if (!stillHasToken) {
          onSessionInvalidated?.('expired');
        }
      }
    }
  }

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as T;
}

/**
 * Ensures we have a fresh access token (used before native file downloads).
 */
export async function getValidAccessToken(): Promise<string | null> {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  const refreshed = await refreshSession();
  return refreshed?.accessToken ?? null;
}

/**
 * Builds the full URL for an API path (used by expo-file-system downloads).
 */
export function buildApiUrl(path: string): string {
  return `${getBaseUrl()}${path}`;
}

/**
 * Wakes up a sleeping Render free-tier API instance with retries.
 * Returns true once /health responds OK.
 */
export async function pingHealthWithRetry(): Promise<boolean> {
  try {
    const response = await fetchWithWakeUpRetry(
      `${getBaseUrl()}/health`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      true,
    );
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Revokes the current refresh token on the server and clears local SecureStore tokens.
 */
export async function logoutSession(): Promise<void> {
  const storedRefreshToken = await getRefreshToken();
  try {
    if (storedRefreshToken) {
      await fetch(`${getBaseUrl()}/auth/logout`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken: storedRefreshToken }),
      });
    }
  } catch {
    // Ignore network errors so user can always sign out locally
  } finally {
    await clearSession();
  }
}
