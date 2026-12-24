'use client';

import { Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { I18N_MANIFEST, SUPPORTED_LOCALES, type AppLocale } from '@safeher/i18n';
import { usePathname, useRouter } from '@/i18n/navigation';

export function LanguageSwitcher() {
  const t = useTranslations('common');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();

  const handleLocaleChange = (nextLocale: AppLocale) => {
    router.replace(pathname, { locale: nextLocale });
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs">
      <Globe className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
      <label htmlFor="safeher-locale-select" className="sr-only">
        {t('languageLabel')}
      </label>
      <select
        id="safeher-locale-select"
        value={locale}
        onChange={(e) => handleLocaleChange(e.target.value as AppLocale)}
        className="bg-transparent font-medium text-slate-800 focus:outline-none cursor-pointer"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {I18N_MANIFEST.locales[code].nativeName}
          </option>
        ))}
      </select>
    </div>
  );
}
