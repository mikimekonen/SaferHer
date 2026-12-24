'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  AlertRecipientStatus,
  ContactVerificationStatus,
  SosAlertStatus,
  SosSource,
  SosTriggerMode,
  type SosAlertDetailDto,
  type SosAlertSummaryDto,
  type TrustedContactDto,
} from '@safeher/shared';
import { useAuthenticatedUser } from '@/components/app/app-shell';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/common/state-panels';
import { HoldToSosButton } from '@/components/sos/hold-to-sos-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import {
  ApiClientError,
  ApiNetworkError,
  apiContacts,
  apiSos,
} from '@/lib/api/client';
import {
  enqueueOfflineSos,
  generateClientAlertUuid,
  listOfflineSos,
  removeOfflineSos,
  type QueuedOfflineSosRecord,
} from '@/lib/offline/sos-queue';

const IS_SANDBOX = process.env.NEXT_PUBLIC_ENV_LABEL === 'SANDBOX';
const GRACE_SECONDS = 5;

function statusBadgeVariant(status: SosAlertStatus | AlertRecipientStatus) {
  switch (status) {
    case SosAlertStatus.DELIVERED:
    case SosAlertStatus.RESOLVED:
    case AlertRecipientStatus.DELIVERED:
      return 'verified' as const;
    case SosAlertStatus.FAILED:
    case SosAlertStatus.CANCELLED:
    case AlertRecipientStatus.FAILED:
    case AlertRecipientStatus.OPTED_OUT:
      return 'danger' as const;
    case SosAlertStatus.PROVIDER_ACCEPTED:
    case SosAlertStatus.PARTIALLY_DELIVERED:
    case SosAlertStatus.ARMED:
    case AlertRecipientStatus.PROVIDER_ACCEPTED:
      return 'warning' as const;
    default:
      return 'brand' as const;
  }
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
    ? navigator.onLine
    : true;
}

function getOnlineServerSnapshot() {
  return true;
}

export default function SosPage() {
  const t = useTranslations('sos');
  const tCommon = useTranslations('common');
  const { user } = useAuthenticatedUser();

  const [contacts, setContacts] = useState<TrustedContactDto[]>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [attachLocation, setAttachLocation] = useState<boolean>(
    user.privacySettings.allowLocationInSos,
  );
  const [note, setNote] = useState('');

  const [history, setHistory] = useState<SosAlertSummaryDto[]>([]);
  const [activeDetail, setActiveDetail] = useState<SosAlertDetailDto | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOfflineSosRecord[]>([]);
  const browserOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot,
  );
  const [networkUnreachable, setNetworkUnreachable] = useState(false);
  const isOnline = browserOnline && !networkUnreachable;

  const [armedCountdown, setArmedCountdown] = useState<number | null>(null);
  const [armedAlertId, setArmedAlertId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'info' | 'warning' | 'danger' | 'success'; text: string } | null>(
    null,
  );
  const graceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const eligibleContacts = useMemo(
    () => contacts.filter((c) => c.canReceiveSos && !c.optedOut),
    [contacts],
  );

  const loadWorkspace = useCallback(async () => {
    try {
      const [contactsRes, alertsRes, queuedOffline] = await Promise.all([
        apiContacts.list(),
        apiSos.list(1, 15),
        listOfflineSos(),
      ]);

      setContacts(contactsRes.contacts);
      const defaultSelected = contactsRes.contacts
        .filter((c) => c.canReceiveSos && !c.optedOut)
        .map((c) => c.id);
      setSelectedRecipientIds((prev) => (prev.length > 0 ? prev : defaultSelected));
      setHistory(alertsRes);
      setOfflineQueue(queuedOffline);

      if (alertsRes[0]) {
        const detail = await apiSos.getDetail(alertsRes[0].id);
        setActiveDetail(detail);
      }
      setError(null);
      setNetworkUnreachable(false);
    } catch (err) {
      if (err instanceof ApiNetworkError) {
        const queuedOffline = await listOfflineSos();
        setOfflineQueue(queuedOffline);
        setNetworkUnreachable(true);
      } else {
        setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [tCommon]);

  const syncOfflineQueue = useCallback(async () => {
    const pending = await listOfflineSos();
    if (pending.length === 0) return;

    let syncedCount = 0;
    for (const item of pending) {
      try {
        const synced = await apiSos.create({
          ...item.payload,
          source: SosSource.WEB_OFFLINE_SYNC,
        });
        await removeOfflineSos(item.clientAlertUuid);
        setActiveDetail(synced);
        syncedCount += 1;
      } catch (err) {
        if (err instanceof ApiNetworkError) {
          break;
        }
        // Non-network rejection (e.g. contact deleted while offline) -> remove stale offline item & inform user
        await removeOfflineSos(item.clientAlertUuid);
        setBanner({
          tone: 'danger',
          text:
            err instanceof ApiClientError
              ? `Queued offline alert could not be accepted: ${err.message}`
              : 'Queued offline alert rejected by server.',
        });
      }
    }

    const remaining = await listOfflineSos();
    setOfflineQueue(remaining);
    if (syncedCount > 0) {
      setBanner({
        tone: 'success',
        text: `Transmitted ${syncedCount} offline SOS alert(s) with idempotent deduplication.`,
      });
      await loadWorkspace();
    }
  }, [loadWorkspace]);

  useEffect(() => {
    let active = true;

    Promise.all([apiContacts.list(), apiSos.list(1, 15), listOfflineSos()])
      .then(async ([contactsRes, alertsRes, queuedOffline]) => {
        if (!active) return;
        setContacts(contactsRes.contacts);
        const defaultSelected = contactsRes.contacts
          .filter((c) => c.canReceiveSos && !c.optedOut)
          .map((c) => c.id);
        setSelectedRecipientIds((prev) => (prev.length > 0 ? prev : defaultSelected));
        setHistory(alertsRes);
        setOfflineQueue(queuedOffline);

        if (alertsRes[0]) {
          const detail = await apiSos.getDetail(alertsRes[0].id);
          if (active) setActiveDetail(detail);
        }
        if (active) {
          setError(null);
          setNetworkUnreachable(false);
          setLoading(false);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        if (err instanceof ApiNetworkError) {
          const queuedOffline = await listOfflineSos();
          if (!active) return;
          setOfflineQueue(queuedOffline);
          setNetworkUnreachable(true);
        } else {
          setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
        }
        setLoading(false);
      });

    const handleOnline = () => {
      setNetworkUnreachable(false);
      void syncOfflineQueue();
    };
    const handleOffline = () => setNetworkUnreachable(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (graceTimerRef.current) clearInterval(graceTimerRef.current);
    };
  }, [syncOfflineQueue, tCommon]);

  // Poll active detail while dispatch is in flight
  useEffect(() => {
    if (!activeDetail) return;
    const inFlight =
      activeDetail.currentStatus === SosAlertStatus.QUEUED ||
      activeDetail.currentStatus === SosAlertStatus.DISPATCHING ||
      activeDetail.currentStatus === SosAlertStatus.SUBMITTED;
    if (!inFlight) return;

    const timer = setInterval(() => {
      apiSos
        .getDetail(activeDetail.id)
        .then((detail) => {
          setActiveDetail(detail);
          setHistory((prev) =>
            prev.map((h) => (h.id === detail.id ? { ...h, currentStatus: detail.currentStatus } : h)),
          );
        })
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 2500);

    return () => clearInterval(timer);
  }, [activeDetail]);

  const captureOptionalLocation = (): Promise<{
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number;
  }> => {
    if (!attachLocation || !user.privacySettings.allowLocationInSos) {
      return Promise.resolve({});
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return Promise.resolve({});
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy),
          }),
        () => resolve({}),
        { enableHighAccuracy: true, timeout: 2500, maximumAge: 15000 },
      );
    });
  };

  const handleConfirmArmed = useCallback(async (alertId: string) => {
    if (graceTimerRef.current) {
      clearInterval(graceTimerRef.current);
      graceTimerRef.current = null;
    }
    setArmedCountdown(null);
    setArmedAlertId(null);

    try {
      const confirmed = await apiSos.confirm(alertId);
      setActiveDetail(confirmed);
      setBanner({
        tone: 'info',
        text: 'SOS alert queued for dispatch. Watch delivery states below.',
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to confirm SOS dispatch.',
      });
    }
  }, [loadWorkspace]);

  const handleCancelArmed = async () => {
    if (graceTimerRef.current) {
      clearInterval(graceTimerRef.current);
      graceTimerRef.current = null;
    }
    const id = armedAlertId;
    setArmedCountdown(null);
    setArmedAlertId(null);

    if (!id) return;
    try {
      const cancelled = await apiSos.cancel(id, 'Accidental tap cancelled during 5-second grace countdown');
      setActiveDetail(cancelled);
      setBanner({
        tone: 'success',
        text: 'SOS cancelled during grace window. Zero external messages were sent.',
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to cancel armed SOS.',
      });
    }
  };

  const handleSosTriggered = async (triggerMode: SosTriggerMode) => {
    setBanner(null);
    const clientAlertUuid = generateClientAlertUuid();
    const coords = await captureOptionalLocation();

    const payload = {
      clientAlertUuid,
      triggerMode,
      source: SosSource.WEB,
      armOnly: true,
      recipientIds: selectedRecipientIds.length > 0 ? selectedRecipientIds : undefined,
      ...coords,
      note: note.trim() || undefined,
    };

    if (!isOnline) {
      await enqueueOfflineSos({
        clientAlertUuid,
        payload: { ...payload, armOnly: false, source: SosSource.WEB_OFFLINE_SYNC },
        queuedAt: new Date().toISOString(),
        attemptCount: 0,
        lastError: 'Device offline',
      });
      setOfflineQueue(await listOfflineSos());
      setBanner({ tone: 'warning', text: t('offlineNotice') });
      return;
    }

    try {
      const armed = await apiSos.create(payload);
      setActiveDetail(armed);
      setArmedAlertId(armed.id);
      setArmedCountdown(GRACE_SECONDS);

      if (graceTimerRef.current) clearInterval(graceTimerRef.current);
      let remaining = GRACE_SECONDS;
      graceTimerRef.current = setInterval(() => {
        remaining -= 1;
        setArmedCountdown(remaining);
        if (remaining <= 0) {
          void handleConfirmArmed(armed.id);
        }
      }, 1000);
    } catch (err) {
      if (err instanceof ApiNetworkError) {
        setNetworkUnreachable(true);
        await enqueueOfflineSos({
          clientAlertUuid,
          payload: { ...payload, armOnly: false, source: SosSource.WEB_OFFLINE_SYNC },
          queuedAt: new Date().toISOString(),
          attemptCount: 1,
          lastError: err.message,
        });
        setOfflineQueue(await listOfflineSos());
        setBanner({ tone: 'warning', text: t('offlineNotice') });
        return;
      }

      setBanner({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to arm SOS alert.',
      });
    }
  };

  const handleSandboxDlr = async (
    alertId: string,
    recipientId: string,
    outcome: 'DELIVERED' | 'FAILED',
  ) => {
    try {
      const updated = await apiSos.sandboxDlr(alertId, {
        recipientId,
        outcome,
        ...(outcome === 'FAILED'
          ? {
              failureCode: 'HANDSET_UNREACHABLE',
              failureReason: 'Sandbox DLR simulation: recipient device unreachable.',
            }
          : {}),
      });
      setActiveDetail(updated);
      await loadWorkspace();
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Sandbox DLR update failed.',
      });
    }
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
          void loadWorkspace();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t('title')}</h1>
          <p className="text-sm text-slate-600">{t('subtitle')}</p>
        </div>

        <Badge variant={isOnline ? 'verified' : 'warning'}>
          {isOnline ? 'Browser Online' : 'Offline Mode Active'}
        </Badge>
      </div>

      <Alert tone="info" className="text-xs">
        {t('honestyDisclaimer')}
      </Alert>

      {banner ? <Alert tone={banner.tone}>{banner.text}</Alert> : null}

      {offlineQueue.length > 0 ? (
        <Alert tone="warning" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <WifiOff className="h-4 w-4" aria-hidden="true" />
              <span>
                {t('queuedOfflineTitle')} ({offlineQueue.length})
              </span>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => void syncOfflineQueue()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('syncOfflineButton')}</span>
            </Button>
          </div>
          <ul className="space-y-1 text-xs">
            {offlineQueue.map((item) => (
              <li key={item.clientAlertUuid}>
                • Local ID {item.clientAlertUuid.slice(0, 8)}… queued at{' '}
                {new Date(item.queuedAt).toLocaleTimeString()} — NOT sent yet
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {armedAlertId && armedCountdown !== null ? (
        <Alert tone="danger" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <Clock className="h-5 w-5" aria-hidden="true" />
              <span>
                {t('armedNotice')} ({armedCountdown}s)
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="sos"
                size="sm"
                onClick={() => void handleConfirmArmed(armedAlertId)}
              >
                {t('sendNow')}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleCancelArmed()}>
                {t('cancelGrace')}
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-700" aria-hidden="true" />
              <span>Emergency Trigger</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {eligibleContacts.length === 0 ? (
              <Alert tone="warning" className="space-y-3">
                <p>You need at least one SOS-enabled trusted contact before triggering an alert.</p>
                <Link href="/contacts" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
                  Add Trusted Contact
                </Link>
              </Alert>
            ) : (
              <HoldToSosButton
                disabled={Boolean(armedAlertId)}
                onTriggered={(mode) => void handleSosTriggered(mode)}
              />
            )}

            <div className="space-y-4 border-t border-stone-200 pt-4 text-sm">
              <div className="space-y-2">
                <Label>{t('selectRecipients')}</Label>
                <div className="space-y-1.5">
                  {eligibleContacts.map((contact) => {
                    const checked = selectedRecipientIds.includes(contact.id);
                    const unverified =
                      contact.verificationStatus !== ContactVerificationStatus.VERIFIED;
                    return (
                      <label
                        key={contact.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedRecipientIds((prev) =>
                                e.target.checked
                                  ? [...prev, contact.id]
                                  : prev.filter((id) => id !== contact.id),
                              );
                            }}
                            className="h-4 w-4 rounded border-stone-300 text-teal-700"
                          />
                          <span className="font-medium text-slate-900">
                            {contact.name} ({contact.preferredChannel})
                          </span>
                        </span>
                        <Badge variant={unverified ? 'warning' : 'verified'}>
                          {unverified ? 'Unverified (Will fail delivery)' : 'Verified'}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachLocation}
                  disabled={!user.privacySettings.allowLocationInSos}
                  onChange={(e) => setAttachLocation(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700"
                />
                <span>
                  {t('attachLocation')}
                  {!user.privacySettings.allowLocationInSos
                    ? ' (Enable in Privacy & Consent settings first)'
                    : ''}
                </span>
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="sos-note">{t('optionalNote')}</Label>
                <Input
                  id="sos-note"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional brief context for your trusted contacts"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Selected Alert Delivery Ledger</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!activeDetail ? (
              <EmptyPanel
                title={tCommon('emptyTitle')}
                description="Trigger an alert or select a past alert below to inspect every delivery attempt and state transition."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-slate-900">
                      Alert {activeDetail.id.slice(0, 8)}… · {activeDetail.source}
                    </p>
                    <p className="text-slate-500">
                      Triggered {new Date(activeDetail.triggeredAt).toLocaleString()} · Location{' '}
                      {activeDetail.locationAttached ? 'Attached (Encrypted)' : 'Not attached'}
                    </p>
                  </div>
                  <Badge variant={statusBadgeVariant(activeDetail.currentStatus)}>
                    {activeDetail.currentStatus}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(activeDetail.currentStatus === SosAlertStatus.QUEUED ||
                    activeDetail.currentStatus === SosAlertStatus.SUBMITTED ||
                    activeDetail.currentStatus === SosAlertStatus.PROVIDER_ACCEPTED) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void apiSos
                          .cancel(activeDetail.id, 'User marked safe / false alarm')
                          .then((res) => {
                            setActiveDetail(res);
                            void loadWorkspace();
                          })
                      }
                    >
                      {t('markFalseAlarm')}
                    </Button>
                  )}

                  {(activeDetail.currentStatus === SosAlertStatus.DELIVERED ||
                    activeDetail.currentStatus === SosAlertStatus.PARTIALLY_DELIVERED ||
                    activeDetail.currentStatus === SosAlertStatus.FAILED) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        void apiSos.resolve(activeDetail.id).then((res) => {
                          setActiveDetail(res);
                          void loadWorkspace();
                        })
                      }
                    >
                      {t('markResolved')}
                    </Button>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Per-Recipient Outcomes
                  </h4>
                  {activeDetail.recipients.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-lg border border-stone-200 p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {rec.recipientLabelSnapshot} · {rec.channel}
                        </span>
                        <Badge variant={statusBadgeVariant(rec.deliveryStatus)}>
                          {rec.deliveryStatus}
                        </Badge>
                      </div>

                      {rec.deliveryAttempts.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-start gap-2 rounded bg-stone-50 p-2 text-slate-700"
                        >
                          {att.status === 'DELIVERED' ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          ) : att.status === 'FAILED' ? (
                            <XCircle className="mt-0.5 h-3.5 w-3.5 text-red-700 shrink-0" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 text-amber-700 shrink-0" />
                          )}
                          <div>
                            <p className="font-medium">
                              Attempt #{att.attemptNumber} ({att.providerName}) → {att.status}
                            </p>
                            {att.failureReason ? (
                              <p className="text-red-800">
                                {att.failureCode}: {att.failureReason}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}

                      {IS_SANDBOX &&
                      rec.deliveryStatus === AlertRecipientStatus.PROVIDER_ACCEPTED ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              void handleSandboxDlr(activeDetail.id, rec.id, 'DELIVERED')
                            }
                          >
                            Sandbox DLR: Confirm Delivered
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void handleSandboxDlr(activeDetail.id, rec.id, 'FAILED')
                            }
                          >
                            Sandbox DLR: Simulate Failure
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 border-t border-stone-200 pt-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Alert State Machine Timeline
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-600">
                    {activeDetail.stateEvents.map((ev) => (
                      <li key={ev.id}>
                        • <span className="font-semibold text-slate-900">{ev.toStatus}</span> —{' '}
                        {ev.reason ?? 'Transitioned'} ({new Date(ev.createdAt).toLocaleTimeString()})
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('historyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <EmptyPanel title={tCommon('emptyTitle')} description="No SOS alerts triggered yet." />
          ) : (
            <div className="divide-y divide-stone-200">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void apiSos.getDetail(item.id).then(setActiveDetail)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left text-sm hover:bg-stone-50 px-2 rounded cursor-pointer"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {new Date(item.triggeredAt).toLocaleString()} · {item.recipientCount} recipient(s)
                    </p>
                    <p className="text-xs text-slate-500">
                      Mode: {item.triggerMode} · Source: {item.source}
                    </p>
                  </div>
                  <Badge variant={statusBadgeVariant(item.currentStatus)}>{item.currentStatus}</Badge>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
