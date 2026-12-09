import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { getLocaleTag, resolveLanguage } from '../../shared/i18n';
import type { AppLanguage, ResolvedLanguage } from '../../shared/types';

export interface I18nContextValue {
  setting: AppLanguage;
  lang: ResolvedLanguage;
  systemLocale: string;
  locale: 'vi-VN' | 'en-US';
  isEn: boolean;
  t: (vi: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  setting: 'vi',
  lang: 'vi',
  systemLocale: 'vi-VN',
  locale: 'vi-VN',
  isEn: false,
  t: (vi) => vi,
});

interface I18nProviderProps {
  language: AppLanguage;
  systemLocale: string;
  children: ReactNode;
}

export function I18nProvider({ language, systemLocale, children }: I18nProviderProps) {
  const value = useMemo<I18nContextValue>(() => {
    const lang = resolveLanguage(language, systemLocale);
    const isEn = lang === 'en';
    return {
      setting: language,
      lang,
      systemLocale,
      locale: getLocaleTag(lang),
      isEn,
      t: (vi: string, en: string) => (isEn ? en : vi),
    };
  }, [language, systemLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
