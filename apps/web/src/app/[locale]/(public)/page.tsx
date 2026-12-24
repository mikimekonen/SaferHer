import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';

export default async function PublicHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('landing');
  const tNav = await getTranslations('nav');

  const pillars = [
    { icon: Radio, title: t('pillarSosTitle'), description: t('pillarSosDesc') },
    { icon: Clock, title: t('pillarJourneyTitle'), description: t('pillarJourneyDesc') },
    { icon: BookOpenCheck, title: t('pillarDirectoryTitle'), description: t('pillarDirectoryDesc') },
    { icon: Lock, title: t('pillarPrivacyTitle'), description: t('pillarPrivacyDesc') },
  ];

  const plans = [
    { name: t('planFreeName'), price: t('planFreePrice'), highlight: true },
    { name: t('planMonthlyName'), price: t('planMonthlyPrice'), highlight: false },
    { name: t('planSixMonthName'), price: t('planSixMonthPrice'), highlight: false },
    { name: t('planAnnualName'), price: t('planAnnualPrice'), highlight: false },
  ];

  return (
    <div className="divide-y divide-stone-200">
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
        <div className="max-w-3xl space-y-6">
          <Badge variant="brand">{t('heroEyebrow')}</Badge>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            {t('heroTitle')}
          </h1>
          <p className="text-base leading-relaxed text-slate-600 sm:text-lg">
            {t('heroSubtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href="/register" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
              {t('ctaPrimary')}
            </Link>
            <Link href="/how-it-works" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {t('ctaSecondary')}
            </Link>
            <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'lg' })}>
              {tNav('login')}
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-bold text-slate-900">{t('boundaryTitle')}</h2>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-emerald-200 bg-emerald-50/30">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <span>{t('canDoTitle')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 text-sm text-slate-700">
                  <li>• {t('canDoItem1')}</li>
                  <li>• {t('canDoItem2')}</li>
                  <li>• {t('canDoItem3')}</li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-amber-950">
                  <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
                  <span>{t('cannotDoTitle')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 text-sm text-slate-700">
                  <li>• {t('cannotDoItem1')}</li>
                  <li>• {t('cannotDoItem2')}</li>
                  <li>• {t('cannotDoItem3')}</li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-8 flex items-center justify-between gap-4">
          <h2 className="text-2xl font-bold text-slate-900">{t('pillarsTitle')}</h2>
          <Link href="/features" className="text-sm font-semibold text-teal-700 hover:underline">
            {tNav('features')} →
          </Link>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Card key={pillar.title}>
                <CardHeader>
                  <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <CardTitle className="text-base">{pillar.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-slate-600">{pillar.description}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-bold text-slate-900">{t('plansTitle')}</h2>
              <p className="text-sm text-slate-600">{t('plansSubtitle')}</p>
            </div>
            <Link href="/pricing" className="text-sm font-semibold text-teal-700 hover:underline">
              {tNav('pricing')} →
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => (
              <Card
                key={plan.name}
                className={plan.highlight ? 'border-teal-600 ring-1 ring-teal-600/20' : ''}
              >
                <CardHeader>
                  <CardTitle className="text-base">{plan.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xl font-bold text-slate-900">{plan.price}</p>
                  {plan.highlight ? <Badge variant="verified">Core Free Forever</Badge> : null}
                </CardContent>
              </Card>
            ))}
          </div>

          <Alert tone="info" className="mt-8 flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
            <p>
              Account authentication, encrypted profiles &amp; privacy settings, Trusted Contacts,
              Hold-to-SOS dispatch with honest delivery tracking, and Notifications are implemented.
              Safe Journey, Support Directory, and Admin RBAC follow in Phases 5–7.
            </p>
          </Alert>
        </div>
      </section>
    </div>
  );
}
