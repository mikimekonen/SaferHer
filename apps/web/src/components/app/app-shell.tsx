'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Bell, Home, Lock, MapPin, Route, Radio, CreditCard, ShieldCheck, UserCog, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AuthenticatedUserDto } from '@safeher/shared';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { QuickExitButton } from '@/components/common/quick-exit-button';
import { ErrorPanel, LoadingPanel } from '@/components/common/state-panels';
import { Button } from '@/components/ui/button';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { apiAuth, ApiClientError, apiUsers } from '@/lib/api/client';

interface UserContextValue {
  user: AuthenticatedUserDto;
  refreshUser: () => Promise<void>;
}

const AuthenticatedUserContext = createContext<UserContextValue | null>(null);

export function useAuthenticatedUser(): UserContextValue {
  const ctx = useContext(AuthenticatedUserContext);
  if (!ctx) {
    throw new Error('useAuthenticatedUser must be used inside AppShell');
  }
  return ctx;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const tCommon = useTranslations('common');
  const tNav = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();

  const [user, setUser] = useState<AuthenticatedUserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchUser = useCallback(async () => {
    try {
      const me = await apiUsers.getMe();
      setUser(me);
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        router.replace('/login');
        return;
      }
      setLoadError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [router, tCommon]);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    await fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    let active = true;
    apiUsers
      .getMe()
      .then((me) => {
        if (!active) return;
        setUser(me);
        setLoadError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          router.replace('/login');
          return;
        }
        setLoadError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router, tCommon]);

  const handleLogout = async () => {
    try {
      await apiAuth.logout();
    } finally {
      router.replace('/login');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <LoadingPanel message={tCommon('loading')} />
      </div>
    );
  }

  if (loadError || !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <ErrorPanel
          message={loadError ?? tCommon('errorGeneric')}
          retryLabel={tCommon('retry')}
          onRetry={() => void refreshUser()}
        />
      </div>
    );
  }

  const navLinks = [
    { href: '/dashboard', label: tNav('dashboard'), icon: Home },
    { href: '/onboarding', label: tNav('onboarding'), icon: UserCog },
    { href: '/sos', label: tNav('sos'), icon: Radio },
    { href: '/contacts', label: tNav('contacts'), icon: Users },
    { href: '/journeys', label: tNav('journeys'), icon: Route },
    { href: '/directory', label: tNav('directory'), icon: MapPin },
    { href: '/notifications', label: tNav('notifications'), icon: Bell },
    { href: '/settings/profile', label: tNav('profile'), icon: UserCog },
    { href: '/settings/subscription', label: tNav('subscription'), icon: CreditCard },
    { href: '/settings/privacy', label: tNav('privacy'), icon: Lock },
  ] as const;

  return (
    <AuthenticatedUserContext.Provider value={{ user, refreshUser }}>
      <div className="flex min-h-screen flex-col bg-stone-50">
        <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold text-slate-900">{tCommon('brandName')}</span>
            </Link>

            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <Button type="button" variant="ghost" size="sm" onClick={() => void handleLogout()}>
                {tCommon('signOut')}
              </Button>
              <QuickExitButton />
            </div>
          </div>
        </header>

        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6 md:grid-cols-[240px_1fr]">
          <aside className="space-y-6">
            <nav aria-label="Workspace navigation" className="space-y-1">
              {navLinks.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 hover:bg-stone-200/70'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

          </aside>

          <main className="min-w-0 space-y-6">{children}</main>
        </div>
      </div>
    </AuthenticatedUserContext.Provider>
  );
}
