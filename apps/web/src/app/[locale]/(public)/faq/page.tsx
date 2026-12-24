import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default async function FaqPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');

  const faqs = [
    {
      q: 'Does SafeHer call the police or dispatch an ambulance automatically?',
      a: 'No. SafeHer is a personal coordination and verified information tool. It does not guarantee physical rescue, police dispatch, or emergency-service integration.',
    },
    {
      q: 'Can SafeHer administrators read my private journeys or contacts?',
      a: 'No. Sensitive PII and location snapshots are encrypted, and administrative endpoints enforce strict least-privilege separation so staff cannot browse personal safety records.',
    },
    {
      q: 'What happens if I trigger an SOS while offline on the web browser?',
      a: 'The web client warns you honestly that the alert has NOT been sent yet, queues it locally with an idempotency UUID, and attempts delivery when connectivity returns while the session remains open. Native mobile background reliability will be tested independently in Stage 2.',
    },
    {
      q: 'Why must I confirm I am 18 or older?',
      a: 'SafeHer Ethiopia is designed exclusively for adult women aged 18+ to align with consent, privacy, and adult support-directory requirements.',
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('faqTitle')}</h1>
        <p className="text-lg text-slate-600">{t('faqSubtitle')}</p>
      </div>

      <div className="space-y-4">
        {faqs.map((item) => (
          <Card key={item.q}>
            <CardHeader>
              <CardTitle className="text-base">{item.q}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-700">{item.a}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
