'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Mail, Pencil, Phone, Plus, Send, ShieldAlert, Trash2, UserCheck, UserX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  ContactVerificationStatus,
  NotificationChannel,
  type TrustedContactDto,
  type TrustedContactsListDto,
} from '@safeher/shared';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/common/state-panels';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ApiClientError, apiContacts } from '@/lib/api/client';

const IS_SANDBOX = process.env.NEXT_PUBLIC_ENV_LABEL === 'SANDBOX';

interface ContactFormState {
  name: string;
  relationship: string;
  phone: string;
  email: string;
  preferredChannel: NotificationChannel;
  canReceiveSos: boolean;
  canReceiveJourney: boolean;
  priorityOrder: number;
}

const EMPTY_FORM: ContactFormState = {
  name: '',
  relationship: '',
  phone: '',
  email: '',
  preferredChannel: NotificationChannel.EMAIL,
  canReceiveSos: true,
  canReceiveJourney: true,
  priorityOrder: 1,
};

export default function TrustedContactsPage() {
  const t = useTranslations('contacts');
  const tCommon = useTranslations('common');

  const [data, setData] = useState<TrustedContactsListDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const reloadContacts = useCallback(async () => {
    try {
      const result = await apiContacts.list();
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : tCommon('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [tCommon]);

  useEffect(() => {
    let active = true;
    apiContacts
      .list()
      .then((result) => {
        if (!active) return;
        setData(result);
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

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      priorityOrder: (data?.currentCount ?? 0) + 1,
    });
    setFormOpen(true);
    setActionNotice(null);
  };

  const openEditForm = (contact: TrustedContactDto) => {
    setEditingId(contact.id);
    setForm({
      name: contact.name,
      relationship: contact.relationship,
      phone: contact.phone ?? '',
      email: contact.email ?? '',
      preferredChannel: contact.preferredChannel,
      canReceiveSos: contact.canReceiveSos,
      canReceiveJourney: contact.canReceiveJourney,
      priorityOrder: contact.priorityOrder,
    });
    setFormOpen(true);
    setActionNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setActionNotice(null);

    try {
      if (editingId) {
        await apiContacts.update(editingId, {
          name: form.name.trim(),
          relationship: form.relationship.trim(),
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          preferredChannel: form.preferredChannel,
          canReceiveSos: form.canReceiveSos,
          canReceiveJourney: form.canReceiveJourney,
          priorityOrder: form.priorityOrder,
        });
        setActionNotice({ tone: 'success', text: 'Trusted contact updated.' });
      } else {
        await apiContacts.create({
          name: form.name.trim(),
          relationship: form.relationship.trim(),
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          preferredChannel: form.preferredChannel,
          canReceiveSos: form.canReceiveSos,
          canReceiveJourney: form.canReceiveJourney,
          priorityOrder: form.priorityOrder,
        });
        setActionNotice({
          tone: 'success',
          text: 'Trusted contact added and verification challenge prepared.',
        });
      }
      setFormOpen(false);
      await reloadContacts();
    } catch (err) {
      setActionNotice({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to save trusted contact.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePermission = async (
    contact: TrustedContactDto,
    field: 'canReceiveSos' | 'canReceiveJourney',
  ) => {
    setActionNotice(null);
    try {
      await apiContacts.update(contact.id, {
        [field]: !contact[field],
      });
      await reloadContacts();
    } catch (err) {
      setActionNotice({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to update permission.',
      });
    }
  };

  const handleSendVerification = async (id: string) => {
    setActionNotice(null);
    try {
      const res = await apiContacts.sendVerification(id);
      setActionNotice({
        tone: 'success',
        text: `Verification challenge dispatched (${res.channel}).`,
      });
    } catch (err) {
      setActionNotice({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Could not send verification.',
      });
    }
  };

  const handleSandboxSimulate = async (id: string, decision: 'ACCEPT' | 'OPT_OUT') => {
    setActionNotice(null);
    try {
      await apiContacts.sandboxSimulate(id, decision);
      await reloadContacts();
      setActionNotice({
        tone: 'success',
        text: `Sandbox consent recorded: ${decision}.`,
      });
    } catch (err) {
      setActionNotice({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Sandbox simulation failed.',
      });
    }
  };

  const handleDelete = async (id: string) => {
    setActionNotice(null);
    try {
      await apiContacts.remove(id);
      await reloadContacts();
      setActionNotice({ tone: 'success', text: 'Trusted contact removed.' });
    } catch (err) {
      setActionNotice({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to remove contact.',
      });
    }
  };

  if (loading) {
    return <LoadingPanel message={tCommon('loading')} />;
  }

  if (error || !data) {
    return (
      <ErrorPanel
        message={error ?? tCommon('errorGeneric')}
        retryLabel={tCommon('retry')}
        onRetry={() => {
          setLoading(true);
          void reloadContacts();
        }}
      />
    );
  }

  const quotaReached = data.currentCount >= data.maxContacts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t('title')}</h1>
          <p className="text-sm text-slate-600">{t('subtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          <Badge variant={quotaReached ? 'warning' : 'brand'}>
            {data.currentCount} / {data.maxContacts} contacts
          </Badge>
          <Button
            type="button"
            variant="primary"
            onClick={openCreateForm}
            disabled={quotaReached}
            title={quotaReached ? 'Plan contact limit reached' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('addButton')}</span>
          </Button>
        </div>
      </div>

      {actionNotice ? <Alert tone={actionNotice.tone}>{actionNotice.text}</Alert> : null}

      {formOpen ? (
        <Card className="border-teal-600/40">
          <CardHeader>
            <CardTitle>{editingId ? t('editTitle') : t('addTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tc-name">{t('nameLabel')}</Label>
                  <Input
                    id="tc-name"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tc-rel">{t('relationshipLabel')}</Label>
                  <Input
                    id="tc-rel"
                    required
                    value={form.relationship}
                    onChange={(e) => setForm({ ...form, relationship: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tc-phone">{t('phoneLabel')}</Label>
                  <Input
                    id="tc-phone"
                    type="tel"
                    placeholder="+251911223344"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tc-email">{t('emailLabel')}</Label>
                  <Input
                    id="tc-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tc-channel">{t('channelLabel')}</Label>
                  <select
                    id="tc-channel"
                    value={form.preferredChannel}
                    onChange={(e) =>
                      setForm({ ...form, preferredChannel: e.target.value as NotificationChannel })
                    }
                    className="flex min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value={NotificationChannel.EMAIL}>Email</option>
                    <option value={NotificationChannel.SMS}>SMS (+251)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tc-priority">{t('priorityLabel')}</Label>
                  <Input
                    id="tc-priority"
                    type="number"
                    min={1}
                    max={20}
                    value={form.priorityOrder}
                    onChange={(e) =>
                      setForm({ ...form, priorityOrder: Number(e.target.value) || 1 })
                    }
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.canReceiveSos}
                    onChange={(e) => setForm({ ...form, canReceiveSos: e.target.checked })}
                    className="h-4 w-4 rounded border-stone-300 text-teal-700"
                  />
                  <span>{t('canReceiveSos')}</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.canReceiveJourney}
                    onChange={(e) => setForm({ ...form, canReceiveJourney: e.target.checked })}
                    className="h-4 w-4 rounded border-stone-300 text-teal-700"
                  />
                  <span>{t('canReceiveJourney')}</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? '...' : tCommon('save')}
                </Button>
                <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                  {tCommon('cancel')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {data.contacts.length === 0 ? (
        <EmptyPanel title={tCommon('emptyTitle')} description={t('emptyDescription')} />
      ) : (
        <div className="grid gap-4">
          {data.contacts.map((contact) => {
            const isVerified =
              contact.verificationStatus === ContactVerificationStatus.VERIFIED;
            const isOptedOut =
              contact.optedOut ||
              contact.verificationStatus === ContactVerificationStatus.OPTED_OUT;

            return (
              <Card key={contact.id}>
                <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-stone-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        #{contact.priorityOrder}
                      </span>
                      <h3 className="text-base font-semibold text-slate-900">{contact.name}</h3>
                      <span className="text-xs text-slate-500">({contact.relationship})</span>
                      {isVerified ? (
                        <Badge variant="verified">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>Verified</span>
                        </Badge>
                      ) : isOptedOut ? (
                        <Badge variant="danger">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          <span>Opted Out</span>
                        </Badge>
                      ) : (
                        <Badge variant="warning">Pending Verification</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                      {contact.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                          {contact.phone}
                        </span>
                      ) : null}
                      {contact.email ? (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          {contact.email}
                        </span>
                      ) : null}
                      <span className="font-medium text-slate-700">
                        Channel: {contact.preferredChannel}
                      </span>
                      {contact.lastDeliveryStatus ? (
                        <span className="font-medium text-slate-700">
                          Last alert status: {contact.lastDeliveryStatus}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1 text-xs">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={contact.canReceiveSos}
                          disabled={isOptedOut}
                          onChange={() => void handleTogglePermission(contact, 'canReceiveSos')}
                          className="h-3.5 w-3.5 rounded border-stone-300 text-teal-700"
                        />
                        <span>{t('canReceiveSos')}</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={contact.canReceiveJourney}
                          disabled={isOptedOut}
                          onChange={() => void handleTogglePermission(contact, 'canReceiveJourney')}
                          className="h-3.5 w-3.5 rounded border-stone-300 text-teal-700"
                        />
                        <span>{t('canReceiveJourney')}</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isVerified && !isOptedOut ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleSendVerification(contact.id)}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('sendVerification')}</span>
                      </Button>
                    ) : null}

                    {IS_SANDBOX && !isVerified && !isOptedOut ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleSandboxSimulate(contact.id, 'ACCEPT')}
                          title="Sandbox QA simulation only"
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sandbox Accept</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleSandboxSimulate(contact.id, 'OPT_OUT')}
                          title="Sandbox QA simulation only"
                        >
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sandbox Opt-Out</span>
                        </Button>
                      </>
                    ) : null}

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => openEditForm(contact)}
                      aria-label={`Edit ${contact.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDelete(contact.id)}
                      aria-label={`Delete ${contact.name}`}
                      className="text-red-700 hover:bg-red-50 hover:text-red-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
