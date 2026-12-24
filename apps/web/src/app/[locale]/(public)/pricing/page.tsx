import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';

export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');
  const tLanding = await getTranslations('landing');

  const plans = [
    {
      name: tLanding('planFreeName'),
      price: tLanding('planFreePrice'),
      badge: 'Core Free Forever',
      details: 'Includes SOS workflows, up to 5 verified trusted contacts, Safe Journey check-ins, and support directory access.',
      highlight: true,
    },
    {
      name: tLanding('planMonthlyName'),
      price: tLanding('planMonthlyPrice'),
      badge: 'Sandbox Preview',
      details: 'Expanded trusted contact capacity and future validated premium capabilities.',
      highlight: false,
    },
    {
      name: tLanding('planSixMonthName'),
      price: tLanding('planSixMonthPrice'),
      badge: 'Sandbox Preview',
      details: 'Six-month billing cadence at ETB 500.',
      highlight: false,
    },
    {
      name: tLanding('planAnnualName'),
      price: tLanding('planAnnualPrice'),
      badge: 'Sandbox Preview',
      details: 'Annual billing cadence at ETB 1,000 supporting platform sustainability.',
      highlight: false,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('pricingTitle')}</h1>
        <p className="text-lg text-slate-600">{t('pricingSubtitle')}</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => (
          <Card
            key={plan.name}
            className={plan.highlight ? 'border-teal-600 ring-1 ring-teal-600/20' : ''}
          >
            <CardHeader>
              <Badge variant={plan.highlight ? 'verified' : 'neutral'}>{plan.badge}</Badge>
              <CardTitle className="pt-2">{plan.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-700">
              <p className="text-xl font-bold text-slate-900">{plan.price}</p>
              <p>{plan.details}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Link href="/register" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
        {tLanding('ctaPrimary')}
      </Link>
    </div>
  );
}
