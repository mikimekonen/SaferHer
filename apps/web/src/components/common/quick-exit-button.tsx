'use client';

import { LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function QuickExitButton() {
  const t = useTranslations('common');

  const handleQuickExit = () => {
    try {
      sessionStorage.clear();
    } catch {
      // Ignore storage access errors in restricted modes
    }
    window.location.replace('https://www.wikipedia.org');
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleQuickExit}
      title={t('quickExitHint')}
      aria-label={t('quickExitHint')}
      className="border-slate-300 font-semibold text-slate-800 hover:bg-slate-900 hover:text-white"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      <span>{t('quickExit')}</span>
    </Button>
  );
}
