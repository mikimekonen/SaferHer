import { ShieldCheck } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ApiStatusBadge } from '@/components/common/api-status-badge';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { QuickExitButton } from '@/components/common/quick-exit-button';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default async function PublicLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const tCommon = await getTranslations('common');
  const tNav = await getTranslations('nav');

  const navItems = [
    { href: '/about', label: tNav('about') },
    { href: '/how-it-works', label: tNav('howItWorks') },
    { href: '/features', label: tNav('features') },
    { href: '/privacy-security', label: tNav('privacySecurity') },
    { href: '/pricing', label: tNav('pricing') },
    { href: '/faq', label: tNav('faq') },
    { href: '/directory', label: tNav('directory') },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col">
      {process.env.NEXT_PUBLIC_ENV_LABEL === 'SANDBOX' ? (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-950">
          {tCommon('sandboxBanner')}
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">
              {tCommon('brandName')}
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-5 text-sm font-medium text-slate-700 lg:flex"
          >
            {navItems.map((item) => (
              <Link key={item.href} href={item.href} className="hover:text-teal-700">
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Link
              href="/login"
              className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'hidden sm:inline-flex' })}
            >
              {tNav('login')}
            </Link>
            <Link
              href="/register"
              className={buttonVariants({ variant: 'primary', size: 'sm', className: 'hidden sm:inline-flex' })}
            >
              {tNav('register')}
            </Link>
            <QuickExitButton />
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-stone-200 bg-stone-100/70">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-xs text-slate-600 sm:grid-cols-3 sm:px-6">
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-slate-900">{tCommon('brandName')}</p>
            <p>{tCommon('tagline')}</p>
            <p className="font-medium text-slate-700">{tCommon('adultsOnlyNotice')}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link href="/about" className="hover:text-teal-700">{tNav('about')}</Link>
            <Link href="/how-it-works" className="hover:text-teal-700">{tNav('howItWorks')}</Link>
            <Link href="/features" className="hover:text-teal-700">{tNav('features')}</Link>
            <Link href="/privacy-security" className="hover:text-teal-700">{tNav('privacySecurity')}</Link>
            <Link href="/languages" className="hover:text-teal-700">{tNav('languages')}</Link>
            <Link href="/pricing" className="hover:text-teal-700">{tNav('pricing')}</Link>
            <Link href="/faq" className="hover:text-teal-700">{tNav('faq')}</Link>
            <Link href="/contact" className="hover:text-teal-700">{tNav('contact')}</Link>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 sm:items-end">
            <div className="flex gap-2">
              <Link href="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                {tNav('login')}
              </Link>
              <Link href="/register" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
                {tNav('register')}
              </Link>
            </div>
            <ApiStatusBadge />
          </div>
        </div>
      </footer>
    </div>
  );
}
