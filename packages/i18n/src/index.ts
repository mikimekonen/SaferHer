import en from '../locales/en.json';
import am from '../locales/am.json';
import om from '../locales/om.json';
import manifest from '../locales/manifest.json';

export const SUPPORTED_LOCALES = ['en', 'am', 'om'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = 'en';

export type Messages = typeof en;

export const MESSAGES_BY_LOCALE: Record<AppLocale, Messages> = {
  en,
  am,
  om,
};

export const I18N_MANIFEST = manifest;

export function isSupportedLocale(value: string): value is AppLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function getMessages(locale: AppLocale): Messages {
  return MESSAGES_BY_LOCALE[locale];
}
