/**
 * Token storage backed exclusively by expo-secure-store (Android Keystore / EncryptedSharedPreferences).
 * NEVER stores access or refresh tokens in AsyncStorage.
 */

export const REFRESH_TOKEN_KEY = 'rpd_refresh_token_v1';

export interface SecureStorageAdapter {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

let customAdapter: SecureStorageAdapter | null = null;
let cachedDefaultAdapter: SecureStorageAdapter | null = null;

async function getAdapter(): Promise<SecureStorageAdapter> {
  if (customAdapter) return customAdapter;
  if (!cachedDefaultAdapter) {
    const SecureStore = await import('expo-secure-store');
    cachedDefaultAdapter = {
      getItemAsync: (key) => SecureStore.getItemAsync(key),
      setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
      deleteItemAsync: (key) => SecureStore.deleteItemAsync(key),
    };
  }
  return cachedDefaultAdapter;
}

/** Used by unit tests to inject an in-memory mock adapter. */
export function setSecureStorageAdapterForTests(adapter: SecureStorageAdapter | null): void {
  customAdapter = adapter;
}

export async function getRefreshToken(): Promise<string | null> {
  const adapter = await getAdapter();
  return adapter.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function setRefreshToken(token: string): Promise<void> {
  const adapter = await getAdapter();
  await adapter.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearRefreshToken(): Promise<void> {
  const adapter = await getAdapter();
  await adapter.deleteItemAsync(REFRESH_TOKEN_KEY);
}
