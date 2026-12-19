/**
 * Reads EXPO_PUBLIC_API_BASE_URL from environment and enforces HTTPS outside dev builds.
 * Does NOT read or modify any .env file directly — Expo injects EXPO_PUBLIC_* at build/bundle time.
 */

export function normalizeApiBaseUrl(raw: string | undefined, isDev: boolean): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    return isDev ? 'http://localhost:4000' : '';
  }
  if (!isDev && /^http:\/\//i.test(cleaned)) {
    throw new Error(
      'Production builds require HTTPS for EXPO_PUBLIC_API_BASE_URL. HTTP cleartext is only allowed in development builds.',
    );
  }
  return cleaned;
}

const isDevRuntime = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

export const API_BASE_URL = normalizeApiBaseUrl(
  process.env.EXPO_PUBLIC_API_BASE_URL,
  isDevRuntime,
);
