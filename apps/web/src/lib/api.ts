import type { AuthResponse } from '@raithupaladairy/shared';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'
).replace(/\/$/, '');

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

export const SESSION_FLAG_KEY = 'rpd_session' as const;

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;
let onSessionInvalidated: (() => void) | null = null;

export function setSessionFlag(): void {
  try {
    window.localStorage.setItem(SESSION_FLAG_KEY, '1');
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

export function clearSessionFlag(): void {
  try {
    window.localStorage.removeItem(SESSION_FLAG_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasSessionFlag(): boolean {
  try {
    return window.localStorage.getItem(SESSION_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setSessionInvalidatedHandler(handler: (() => void) | null): void {
  onSessionInvalidated = handler;
}

async function parseError(response: Response): Promise<ApiError> {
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

export async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        inMemoryAccessToken = null;
        clearSessionFlag();
        return null;
      }
      const data = (await response.json()) as AuthResponse;
      inMemoryAccessToken = data.accessToken;
      setSessionFlag();
      return data;
    } catch {
      inMemoryAccessToken = null;
      clearSessionFlag();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefresh?: boolean;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipAuth, skipRefresh, headers, ...rest } = options;

  const buildHeaders = (token: string | null) => {
    const h = new Headers(headers);
    if (!h.has('Accept')) h.set('Accept', 'application/json');
    if (rest.body && !h.has('Content-Type')) h.set('Content-Type', 'application/json');
    if (!skipAuth && token) h.set('Authorization', `Bearer ${token}`);
    return h;
  };

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: buildHeaders(inMemoryAccessToken),
  });

  if (response.status === 401 && !skipAuth && !skipRefresh) {
    // Only attempt silent refresh for token expiry/invalid errors, not deactivated accounts
    const cloned = response.clone();
    let code: string | undefined;
    try {
      const body = (await cloned.json()) as { error?: { code?: string } };
      code = body.error?.code;
    } catch {
      code = undefined;
    }

    if (code !== 'ACCOUNT_DEACTIVATED') {
      const refreshed = await refreshSession();
      if (refreshed) {
        response = await fetch(`${API_BASE_URL}${path}`, {
          ...rest,
          credentials: 'include',
          headers: buildHeaders(refreshed.accessToken),
        });
      } else {
        clearSessionFlag();
        onSessionInvalidated?.();
      }
    } else {
      inMemoryAccessToken = null;
      clearSessionFlag();
      onSessionInvalidated?.();
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as T;
}

/**
 * Downloads an authenticated binary file (e.g. Bill PDF) using the in-memory Bearer token
 * and triggers a browser file download with the server-provided filename.
 */
export async function downloadAuthorizedFile(path: string, fallbackFilename: string): Promise<void> {
  const makeRequest = (token: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let response = await makeRequest(inMemoryAccessToken);
  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await makeRequest(refreshed.accessToken);
    } else {
      clearSessionFlag();
      onSessionInvalidated?.();
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  let filename = fallbackFilename;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disposition.match(/filename="([^"]+)"/i);
  if (utf8Match?.[1]) {
    try {
      filename = decodeURIComponent(utf8Match[1]);
    } catch {
      filename = utf8Match[1];
    }
  } else if (asciiMatch?.[1]) {
    filename = asciiMatch[1];
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
