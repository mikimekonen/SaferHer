import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');
  const tCommon = await getTranslations('common');

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('aboutTitle')}</h1>
        <p className="text-lg text-slate-600">{t('aboutSubtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{tCommon('brandName')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-slate-700">
          <p>{t('aboutMission')}</p>
          <p>
            Stage 1 delivers a full-stack web platform designed first for Addis Ababa and broader
            Ethiopia. Stage 2 will bring native Android and iOS applications powered by the exact
            same REST API, privacy architecture, and authentication system.
          </p>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Link href="/how-it-works" className={buttonVariants({ variant: 'primary' })}>
          {t('howTitle')}
        </Link>
        <Link href="/privacy-security" className={buttonVariants({ variant: 'outline' })}>
          {t('privacyTitle')}
        </Link>
      </div>
    </div>
  );
}
