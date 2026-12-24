'use client';

import { useTranslations } from 'next-intl';
import { ErrorPanel } from '@/components/common/state-panels';

export default function LocaleError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('common');

  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <ErrorPanel message={t('errorGeneric')} retryLabel={t('retry')} onRetry={reset} />
    </main>
  );
}
