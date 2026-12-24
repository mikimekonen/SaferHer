'use client';

import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

type HealthState = 'checking' | 'online' | 'offline';

export function ApiStatusBadge() {
  const t = useTranslations('status');
  const [state, setState] = useState<HealthState>('checking');

  useEffect(() => {
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';
    const controller = new AbortController();

    fetch(`${baseUrl}/health/live`, { signal: controller.signal })
      .then((res) => {
        setState(res.ok ? 'online' : 'offline');
      })
      .catch(() => {
        setState('offline');
      });

    return () => controller.abort();
  }, []);

  if (state === 'online') {
    return (
      <Badge variant="verified">
        <Activity className="h-3 w-3" aria-hidden="true" />
        <span>{t('systemOnline')}</span>
      </Badge>
    );
  }

  if (state === 'offline') {
    return (
      <Badge variant="warning">
        <Activity className="h-3 w-3" aria-hidden="true" />
        <span>{t('systemOffline')}</span>
      </Badge>
    );
  }

  return (
    <Badge variant="neutral">
      <Activity className="h-3 w-3" aria-hidden="true" />
      <span>{t('systemChecking')}</span>
    </Badge>
  );
}
