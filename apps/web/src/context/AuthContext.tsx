import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AuthResponse,
  PreferredLanguage,
  PublicUser,
  UserRole,
} from '@raithupaladairy/shared';
import {
  apiFetch,
  clearSessionFlag,
  hasSessionFlag,
  refreshSession,
  setAccessToken,
  setSessionFlag,
  setSessionInvalidatedHandler,
} from '../lib/api';
import { useLanguage } from './LanguageContext';

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  login: (phone: string, password: string) => Promise<PublicUser>;
  register: (name: string, phone: string, password: string) => Promise<PublicUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<PublicUser | null>;
  setSession: (session: AuthResponse) => void;
  updateUser: (user: PublicUser) => void;
  updateLanguagePreference: (lang: PreferredLanguage) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getHomePathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin/overview';
    case 'customer':
      return '/customer';
    case 'delivery':
      return '/delivery';
    case 'grazing':
      return '/grazing';
    case 'farmer':
      return '/farmer';
    case 'buffalo':
      return '/buffalo';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useLanguage();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const syncUserLanguage = useCallback(
    (nextUser: PublicUser | null) => {
      if (nextUser?.preferredLanguage === 'en' || nextUser?.preferredLanguage === 'te') {
        setLang(nextUser.preferredLanguage);
      }
    },
    [setLang],
  );

  const setSession = useCallback(
    (session: AuthResponse) => {
      setAccessToken(session.accessToken);
      setSessionFlag();
      setUser(session.user);
      syncUserLanguage(session.user);
    },
    [syncUserLanguage],
  );

  const updateUser = useCallback((nextUser: PublicUser) => {
    setUser(nextUser);
  }, []);

  useEffect(() => {
    setSessionInvalidatedHandler(() => {
      clearSessionFlag();
      setUser(null);
    });
    return () => setSessionInvalidatedHandler(null);
  }, []);

  useEffect(() => {
    if (!hasSessionFlag()) {
      setIsLoading(false);
      return;
    }

    let active = true;
    (async () => {
      const refreshed = await refreshSession();
      if (active) {
        setUser(refreshed?.user ?? null);
        syncUserLanguage(refreshed?.user ?? null);
        setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncUserLanguage]);

  const login = useCallback(
    async (phone: string, password: string): Promise<PublicUser> => {
      const data = await apiFetch<AuthResponse>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ phone, password }),
      });
      setSession(data);
      return data.user;
    },
    [setSession],
  );

  const register = useCallback(
    async (name: string, phone: string, password: string): Promise<PublicUser> => {
      const data = await apiFetch<AuthResponse>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ name, phone, password }),
      });
      setSession(data);
      return data.user;
    },
    [setSession],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiFetch<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({}),
      });
    } catch {
      // Ignore network errors on logout and still clear client session
    } finally {
      setAccessToken(null);
      clearSessionFlag();
      setUser(null);
    }
  }, []);

  const refreshMe = useCallback(async (): Promise<PublicUser | null> => {
    try {
      const data = await apiFetch<{ user: PublicUser }>('/me');
      setUser(data.user);
      syncUserLanguage(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    }
  }, [syncUserLanguage]);

  const updateLanguagePreference = useCallback(
    async (lang: PreferredLanguage): Promise<void> => {
      if (!user) return;
      try {
        const data = await apiFetch<{ user: PublicUser }>('/me', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLanguage: lang }),
        });
        setUser(data.user);
      } catch {
        // Non-fatal if offline
      }
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      login,
      register,
      logout,
      refreshMe,
      setSession,
      updateUser,
      updateLanguagePreference,
    }),
    [user, isLoading, login, register, logout, refreshMe, setSession, updateUser, updateLanguagePreference],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
