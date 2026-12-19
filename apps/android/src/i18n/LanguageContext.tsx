import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PreferredLanguage } from '@raithupaladairy/shared';
import { translations, type TranslationKey } from './translations';

// Non-sensitive preference only (auth tokens NEVER use AsyncStorage).
const LANG_STORAGE_KEY = 'rpd_lang';

interface LanguageContextValue {
  lang: PreferredLanguage;
  setLang: (lang: PreferredLanguage) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<PreferredLanguage>('en');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LANG_STORAGE_KEY)
      .then((saved) => {
        if (active && (saved === 'en' || saved === 'te')) {
          setLangState(saved);
        }
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const setLang = useCallback((next: PreferredLanguage) => {
    setLangState(next);
    void AsyncStorage.setItem(LANG_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: PreferredLanguage = prev === 'en' ? 'te' : 'en';
      void AsyncStorage.setItem(LANG_STORAGE_KEY, next).catch(() => undefined);
      return next;
    });
  }, []);

  const t = useCallback((key: TranslationKey) => translations[lang][key], [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, setLang, toggleLang, t }),
    [lang, setLang, toggleLang, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
