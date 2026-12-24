import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default async function HowItWorksPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');
  const tLanding = await getTranslations('landing');

  const steps = [
    { title: t('howStep1Title'), desc: t('howStep1Desc') },
    { title: t('howStep2Title'), desc: t('howStep2Desc') },
    { title: t('howStep3Title'), desc: t('howStep3Desc') },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('howTitle')}</h1>
        <p className="text-lg text-slate-600">{t('howSubtitle')}</p>
      </div>

      <div className="grid gap-4">
        {steps.map((step) => (
          <Card key={step.title}>
            <CardHeader>
              <CardTitle>{step.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-700">{step.desc}</CardContent>
          </Card>
        ))}
      </div>

      <Alert tone="warning">
        <p className="font-semibold">{tLanding('cannotDoTitle')}</p>
        <ul className="mt-2 space-y-1">
          <li>• {tLanding('cannotDoItem1')}</li>
          <li>• {tLanding('cannotDoItem2')}</li>
          <li>• {tLanding('cannotDoItem3')}</li>
        </ul>
      </Alert>
    </div>
  );
}
