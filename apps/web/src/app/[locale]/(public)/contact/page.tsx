import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('contactTitle')}</h1>
        <p className="text-lg text-slate-600">{t('contactSubtitle')}</p>
      </div>

      <Alert tone="warning">
        SafeHer is not an emergency dispatch center. If you are in immediate physical danger, please
        contact trusted people nearby or local emergency services directly.
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Support & Organization Verification Desk</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          <p>
            Official public contact email and Addis Ababa verified support hotlines will be
            published here once organizational verification and domain configuration are finalized
            for launch.
          </p>
          <p className="text-xs text-slate-500">
            Sandbox environment note: We do not display placeholder phone numbers as real support
            contacts.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
