import type { AppLanguage, ResolvedLanguage } from './types';

export function resolveLanguage(
  setting: AppLanguage | string | undefined,
  osLocale?: string,
): ResolvedLanguage {
  if (setting === 'vi') return 'vi';
  if (setting === 'en') return 'en';
  const raw = (osLocale || '').trim().toLowerCase();
  return raw.startsWith('vi') ? 'vi' : 'en';
}

export function getLocaleTag(lang: ResolvedLanguage): 'vi-VN' | 'en-US' {
  return lang === 'en' ? 'en-US' : 'vi-VN';
}

export function tr<T = string>(lang: ResolvedLanguage, vi: T, en: T): T {
  return lang === 'en' ? en : vi;
}

export function sanitizeLanguage(value: unknown): AppLanguage {
  if (value === 'en' || value === 'system') return value;
  return 'vi';
}
