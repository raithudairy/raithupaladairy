import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, PreferredLanguage, PublicUser } from '@raithupaladairy/shared';
import {
  apiFetch,
  clearSession,
  logoutSession,
  persistSession,
  pingHealthWithRetry,
  refreshSession,
  setSessionInvalidatedHandler,
} from '../lib/api';
import { getRefreshToken } from '../lib/tokenStorage';
import {
  registerPushNotifications,
  unregisterPushNotifications,
} from '../lib/pushNotifications';
import { useLanguage } from '../i18n/LanguageContext';

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  isWakingUp: boolean;
  deactivatedNotice: boolean;
  clearDeactivatedNotice: () => void;
  login: (phone: string, password: string) => Promise<PublicUser>;
  register: (name: string, phone: string, password: string) => Promise<PublicUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<PublicUser | null>;
  applySession: (session: AuthResponse) => Promise<void>;
  updateUser: (user: PublicUser) => void;
  updateLanguagePreference: (lang: PreferredLanguage) => Promise<void>;
  retryBootstrap: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useLanguage();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [deactivatedNotice, setDeactivatedNotice] = useState(false);

  const applySession = useCallback(
    async (session: AuthResponse) => {
      await persistSession(session);
      setDeactivatedNotice(false);
      setUser(session.user);
      if (session.user.preferredLanguage === 'en' || session.user.preferredLanguage === 'te') {
        setLang(session.user.preferredLanguage);
      }
      void registerPushNotifications();
    },
    [setLang],
  );

  const updateUser = useCallback((nextUser: PublicUser) => {
    setUser(nextUser);
  }, []);

  const clearDeactivatedNotice = useCallback(() => {
    setDeactivatedNotice(false);
  }, []);

  useEffect(() => {
    setSessionInvalidatedHandler((reason) => {
      setUser(null);
      if (reason === 'deactivated') {
        setDeactivatedNotice(true);
      }
    });
    return () => setSessionInvalidatedHandler(null);
  }, []);

  const bootstrap = useCallback(async () => {
    setIsLoading(true);
    setIsWakingUp(false);
    const wakeTimer = setTimeout(() => setIsWakingUp(true), 2500);
    try {
      const storedToken = await getRefreshToken();
      if (!storedToken) {
        // Warm up sleeping Render instance in background without blocking Login screen
        void pingHealthWithRetry();
        setUser(null);
        return;
      }

      const refreshed = await refreshSession();
      if (refreshed?.user) {
        setUser(refreshed.user);
        if (refreshed.user.preferredLanguage === 'en' || refreshed.user.preferredLanguage === 'te') {
          setLang(refreshed.user.preferredLanguage);
        }
        void registerPushNotifications();
      } else {
        setUser(null);
      }
    } finally {
      clearTimeout(wakeTimer);
      setIsWakingUp(false);
      setIsLoading(false);
    }
  }, [setLang]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const login = useCallback(
    async (phone: string, password: string): Promise<PublicUser> => {
      setDeactivatedNotice(false);
      const data = await apiFetch<AuthResponse>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ phone, password }),
      });
      await applySession(data);
      return data.user;
    },
    [applySession],
  );

  const register = useCallback(
    async (name: string, phone: string, password: string): Promise<PublicUser> => {
      setDeactivatedNotice(false);
      const data = await apiFetch<AuthResponse>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ name, phone, password }),
      });
      await applySession(data);
      return data.user;
    },
    [applySession],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await unregisterPushNotifications();
      await logoutSession();
    } catch {
      await clearSession();
    } finally {
      setUser(null);
    }
  }, []);

  const refreshMe = useCallback(async (): Promise<PublicUser | null> => {
    try {
      const data = await apiFetch<{ user: PublicUser }>('/me');
      setUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  }, []);

  const updateLanguagePreference = useCallback(
    async (lang: PreferredLanguage): Promise<void> => {
      setLang(lang);
      if (!user) return;
      try {
        const data = await apiFetch<{ user: PublicUser }>('/me', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLanguage: lang }),
        });
        setUser(data.user);
      } catch {
        // Non-fatal when offline
      }
    },
    [setLang, user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isWakingUp,
      deactivatedNotice,
      clearDeactivatedNotice,
      login,
      register,
      logout,
      refreshMe,
      applySession,
      updateUser,
      updateLanguagePreference,
      retryBootstrap: bootstrap,
    }),
    [
      user,
      isLoading,
      isWakingUp,
      deactivatedNotice,
      clearDeactivatedNotice,
      login,
      register,
      logout,
      refreshMe,
      applySession,
      updateUser,
      updateLanguagePreference,
      bootstrap,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
