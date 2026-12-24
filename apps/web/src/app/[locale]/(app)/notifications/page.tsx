'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NotificationDto, NotificationPreferenceDto } from '@safeher/shared';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/common/state-panels';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError, apiNotifications } from '@/lib/api/client';

export default function NotificationsPage() {
  const t = useTranslations('notifications');
  const tCommon = useTranslations('common');

  const [items, setItems] = useState<NotificationDto[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferenceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [listRes, prefRes] = await Promise.all([
        apiNotifications.list(1, 30),
        apiNotifications.getPreferences(),
      ]);
      setItems(listRes.items);
      setPrefs(prefRes);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [tCommon]);

  useEffect(() => {
    let active = true;
    Promise.all([apiNotifications.list(1, 30), apiNotifications.getPreferences()])
      .then(([listRes, prefRes]) => {
        if (!active) return;
        setItems(listRes.items);
        setPrefs(prefRes);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tCommon]);

  const handleMarkRead = async (id: string) => {
    await apiNotifications.markRead(id);
    await reload();
  };

  const handleMarkAllRead = async () => {
    await apiNotifications.markAllRead();
    await reload();
  };

  const togglePref = async (
    pref: NotificationPreferenceDto,
    field: 'inAppEnabled' | 'emailEnabled' | 'smsEnabled' | 'neutralPreviewOnly',
  ) => {
    setNotice(null);
    const updated = await apiNotifications.updatePreference({
      category: pref.category,
      [field]: !pref[field],
    });
    setPrefs((prev) => prev.map((p) => (p.category === updated.category ? updated : p)));
    setNotice(`Updated ${updated.category} preferences.`);
  };

  if (loading) {
    return <LoadingPanel message={tCommon('loading')} />;
  }

  if (error) {
    return (
      <ErrorPanel
        message={error}
        retryLabel={tCommon('retry')}
        onRetry={() => {
          setLoading(true);
          void reload();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('title')}</h1>
          <p className="text-sm text-slate-600">{t('subtitle')}</p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={() => void handleMarkAllRead()}>
          <CheckCheck className="h-4 w-4" aria-hidden="true" />
          <span>{t('markAllRead')}</span>
        </Button>
      </div>

      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Notification History</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <EmptyPanel title={tCommon('emptyTitle')} description={t('emptyDescription')} />
          ) : (
            <div className="divide-y divide-stone-200">
              {items.map((n) => (
                <div key={n.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={n.readAt ? 'neutral' : 'brand'}>{n.category}</Badge>
                      <span className="font-semibold text-slate-900">{n.titleKey}</span>
                    </div>
                    <p className="text-xs text-slate-600">{n.bodyKey}</p>
                    <p className="text-xs text-slate-400">
                      {new Date(n.createdAt).toLocaleString()} · {n.status}
                    </p>
                  </div>
                  {!n.readAt ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleMarkRead(n.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('preferencesTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {prefs.map((pref) => (
            <div
              key={pref.category}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 p-3 text-xs"
            >
              <span className="font-semibold text-slate-900">{pref.category}</span>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pref.inAppEnabled}
                    onChange={() => void togglePref(pref, 'inAppEnabled')}
                  />
                  <span>In-App</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pref.emailEnabled}
                    onChange={() => void togglePref(pref, 'emailEnabled')}
                  />
                  <span>Email</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pref.smsEnabled}
                    onChange={() => void togglePref(pref, 'smsEnabled')}
                  />
                  <span>SMS</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pref.neutralPreviewOnly}
                    onChange={() => void togglePref(pref, 'neutralPreviewOnly')}
                  />
                  <span>Neutral Preview Only</span>
                </label>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
