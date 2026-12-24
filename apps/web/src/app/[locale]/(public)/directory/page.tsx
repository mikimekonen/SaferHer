'use client';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
type Organization = {
  id: string; nameEn: string; nameAm: string | null; nameOm: string | null;
  descriptionEn: string; descriptionAm: string | null; descriptionOm: string | null;
  city: string; addressText: string; phoneNumbers: string[]; email: string | null;
  operatingHours: string | null; lastVerifiedAt: string;
};
type DirectoryPage = { items: Organization[]; totalPages: number };
export default function DirectoryPage() {
  const t = useTranslations('directory');
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<DirectoryPage | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest<DirectoryPage>('/support-directory?page=' + page, { skipAutoRefresh: true })
      .then((data) => { if (active) setResult(data); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [page, retry]);
  function changePage(next: number) {
    setResult(null); setError(false); setPage(next);
  }
  return <section className="mx-auto max-w-4xl space-y-4 px-4 py-8 sm:px-6">
    <h1 className="text-2xl font-semibold text-slate-900">{t('title')}</h1>
    <p className="text-sm text-slate-700">{t('description')}</p>
    {error ? <Alert tone="danger">{t('error')} <Button variant="outline" onClick={() => { setError(false); setRetry(retry + 1); }}>{t('retry')}</Button></Alert> : null}
    {!error && !result ? <p role="status">{t('loading')}</p> : null}
    {result?.items.length === 0 ? <p>{t('empty')}</p> : null}
    {result?.items.map((org) => <Card key={org.id}>
      <CardHeader><CardTitle>{(locale === 'am' ? org.nameAm : locale === 'om' ? org.nameOm : null) || org.nameEn}</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm text-slate-700">
        <p>{(locale === 'am' ? org.descriptionAm : locale === 'om' ? org.descriptionOm : null) || org.descriptionEn}</p>
        <p>{org.addressText}, {org.city}</p>
        {org.phoneNumbers.map((phone) => <p key={phone}>{phone}</p>)}
        {org.email ? <p>{org.email}</p> : null}
        {org.operatingHours ? <p>{org.operatingHours}</p> : null}
        <p>{t('verified')} {new Date(org.lastVerifiedAt).toLocaleDateString(locale)}</p>
      </CardContent>
    </Card>)}
    {result && result.totalPages > 1 ? <div className="flex gap-3">
      <Button variant="outline" disabled={page <= 1} onClick={() => changePage(page - 1)}>{t('previous')}</Button>
      <Button variant="outline" disabled={page >= result.totalPages} onClick={() => changePage(page + 1)}>{t('next')}</Button>
    </div> : null}
  </section>;
}
