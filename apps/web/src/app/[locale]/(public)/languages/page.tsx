import { getTranslations, setRequestLocale } from 'next-intl/server';
import { I18N_MANIFEST, SUPPORTED_LOCALES } from '@safeher/i18n';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';

export default async function LanguagesPage({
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
        <h1 className="text-3xl font-bold text-slate-900">{t('languagesTitle')}</h1>
        <p className="text-lg text-slate-600">{t('languagesSubtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {SUPPORTED_LOCALES.map((code) => {
          const info = I18N_MANIFEST.locales[code];
          return (
            <Card key={code}>
              <CardHeader>
                <CardTitle>{info.nativeName}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                <p>
                  {info.label} · {info.script}
                </p>
                <Badge variant={info.humanReviewed ? 'verified' : 'warning'}>
                  {info.humanReviewed ? 'Human Reviewed' : 'Pending Native Review'}
                </Badge>
                <div>
                  <Link href="/" locale={code} className="font-semibold text-teal-700 hover:underline">
                    Switch to {info.nativeName} →
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
