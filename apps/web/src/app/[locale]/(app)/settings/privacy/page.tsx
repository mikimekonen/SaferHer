'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PrivacySettingsDto, UserConsentRecordDto } from '@safeher/shared';
import { ErrorPanel, LoadingPanel } from '@/components/common/state-panels';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ApiClientError, apiPrivacy } from '@/lib/api/client';

export default function PrivacySettingsPage() {
  const tApp = useTranslations('app');
  const tCommon = useTranslations('common');

  const [settings, setSettings] = useState<PrivacySettingsDto | null>(null);
  const [consents, setConsents] = useState<UserConsentRecordDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, c] = await Promise.all([apiPrivacy.getSettings(), apiPrivacy.listConsents()]);
      setSettings(s);
      setConsents(c);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [tCommon]);

  useEffect(() => {
    let active = true;
    Promise.all([apiPrivacy.getSettings(), apiPrivacy.listConsents()])
      .then(([s, c]) => {
        if (!active) return;
        setSettings(s);
        setConsents(c);
        setError(null);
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedNotice(null);
    setError(null);

    try {
      const updated = await apiPrivacy.updateSettings(settings);
      setSettings(updated);
      const updatedConsents = await apiPrivacy.listConsents();
      setConsents(updatedConsents);
      setSavedNotice(tApp('privacyUpdated'));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save privacy preferences.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingPanel message={tCommon('loading')} />;
  }

  if (error || !settings) {
    return (
      <ErrorPanel
        message={error ?? tCommon('errorGeneric')}
        retryLabel={tCommon('retry')}
        onRetry={() => void loadData()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {savedNotice ? <Alert tone="success">{savedNotice}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Location & Safety Privacy Controls</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowLocationInSos}
                onChange={(e) =>
                  setSettings({ ...settings, allowLocationInSos: e.target.checked })
                }
                className="mt-1 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <div>
                <p className="font-medium text-slate-900">Allow optional location in SOS alerts</p>
                <p className="text-xs text-slate-600">
                  When enabled and browser permission is granted, SOS alerts attach your current
                  encrypted coordinates for verified trusted contacts.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowLocationInJourney}
                onChange={(e) =>
                  setSettings({ ...settings, allowLocationInJourney: e.target.checked })
                }
                className="mt-1 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <div>
                <p className="font-medium text-slate-900">Allow opt-in Safe Journey snapshots</p>
                <p className="text-xs text-slate-600">
                  Journey location sharing is unavailable for now. This preference is saved for
                  future use.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.discreetModeEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, discreetModeEnabled: e.target.checked })
                }
                className="mt-1 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <div>
                <p className="font-medium text-slate-900">Discreet notification previews</p>
                <p className="text-xs text-slate-600">
                  Keeps sensitive safety context hidden from external email/SMS notification
                  previews.
                </p>
              </div>
            </label>

            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="retention-hours">Requested journey location retention (1–72 hours)</Label>
              <Input
                id="retention-hours"
                type="number"
                min={1}
                max={72}
                value={settings.locationRetentionHours}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    locationRetentionHours: Number(e.target.value) || 24,
                  })
                }
              />
            </div>

            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? '...' : tCommon('save')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recorded Consent Timeline (Proclamation No. 1321/2024)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-stone-200 text-sm">
            {consents.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-medium text-slate-900">{item.consentType}</p>
                  <p className="text-xs text-slate-500">
                    Policy {item.policyVersion} · {new Date(item.grantedAt).toLocaleString()}
                  </p>
                </div>
                <Badge variant={item.granted ? 'verified' : 'warning'}>
                  {item.granted ? 'Granted' : 'Revoked'}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
