'use client';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
type Plan = { code: string; nameEn: string; nameAm: string | null; nameOm: string | null; priceEtb: number };
type History = { subscriptions: Array<{ id: string; status: string; currentPeriodEnd: string | null; plan: Plan }>;
  transactions: Array<{ id: string; status: string; amountEtb: number; createdAt: string }> };
export default function SubscriptionPage() {
  const t = useTranslations('subscription'), locale = useLocale();
  const [plans, setPlans] = useState<Plan[]>([]), [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all([apiRequest<Plan[]>('/subscriptions/plans'), apiRequest<History>('/subscriptions/me')])
      .then(([p,h]) => { if (active) { setPlans(p); setHistory(h); } })
      .catch((e) => { if (active) setError(e instanceof ApiClientError ? e.message : t('error')); });
    return () => { active = false; };
  }, [t]);
  const name = (p: Plan) => (locale === 'am' ? p.nameAm : locale === 'om' ? p.nameOm : null) || p.nameEn;
  return <section className="space-y-4"><h1 className="text-2xl font-semibold">{t('title')}</h1>
    <p>{t('notice')}</p>{error ? <Alert tone="danger">{error}</Alert> : null}
    {!history && !error ? <p role="status">{t('loading')}</p> : null}
    {plans.map((p) => <Card key={p.code}><CardContent className="pt-4"><p className="font-semibold">{name(p)}</p><p>ETB {p.priceEtb}</p></CardContent></Card>)}
    <h2 className="text-lg font-semibold">{t('history')}</h2>
    {history?.subscriptions.map((s) => <p key={s.id}>{name(s.plan)} · {s.status}{s.currentPeriodEnd ? ' · ' + new Date(s.currentPeriodEnd).toLocaleDateString(locale) : ''}</p>)}
    {history?.transactions.map((v) => <p key={v.id}>ETB {v.amountEtb} · {v.status} · {new Date(v.createdAt).toLocaleDateString(locale)}</p>)}
  </section>;
}
