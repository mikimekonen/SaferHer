import { ShieldCheck } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { QuickExitButton } from '@/components/common/quick-exit-button';
import { Link } from '@/i18n/navigation';

export default async function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const tCommon = await getTranslations('common');

  return (
    <div className="flex min-h-screen flex-col bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold text-slate-900">{tCommon('brandName')}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <QuickExitButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12">
        {children}
      </main>

      <footer className="border-t border-stone-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        {tCommon('adultsOnlyNotice')}
      </footer>
    </div>
  );
}
