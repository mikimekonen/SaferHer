import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default async function FeaturesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');
  const tLanding = await getTranslations('landing');

  const items = [
    { title: tLanding('pillarSosTitle'), desc: tLanding('pillarSosDesc') },
    { title: tLanding('pillarJourneyTitle'), desc: tLanding('pillarJourneyDesc') },
    { title: tLanding('pillarDirectoryTitle'), desc: tLanding('pillarDirectoryDesc') },
    { title: tLanding('pillarPrivacyTitle'), desc: tLanding('pillarPrivacyDesc') },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('featuresTitle')}</h1>
        <p className="text-lg text-slate-600">{t('featuresSubtitle')}</p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {items.map((item) => (
          <Card key={item.title}>
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-700">{item.desc}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
