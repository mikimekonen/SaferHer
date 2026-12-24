'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TrustedContactDto } from '@safeher/shared';
import { apiContacts, apiRequest, ApiClientError } from '@/lib/api/client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
type Journey = {
  id: string; title: string; start: string | null; destination: string; status: string;
  expectedArrivalAt: string; nextCheckinDueAt: string | null; checkinIntervalMinutes: number;
  notifyOnMissed: boolean; contactIds: string[];
};

export default function JourneysPage() {
  const t = useTranslations('journeys');
  const [rows, setRows] = useState<Journey[] | null>(null);
  const [contacts, setContacts] = useState<TrustedContactDto[]>([]);
  const [title, setTitle] = useState(''), [start, setStart] = useState(''), [destination, setDestination] = useState('');
  const [arrival, setArrival] = useState(''), [interval, setInterval] = useState(15);
  const [selected, setSelected] = useState<string[]>([]), [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const [journeys, people] = await Promise.all([apiRequest<Journey[]>('/journeys'), apiContacts.list()]);
      setRows(journeys); setContacts(people.contacts.filter((c) => c.verificationStatus === 'VERIFIED' && c.canReceiveJourney && !c.optedOut));
    } catch (e) { setError(e instanceof ApiClientError ? e.message : t('error')); }
  }, [t]);
  useEffect(() => {
    let active = true;
    Promise.all([apiRequest<Journey[]>('/journeys'), apiContacts.list()])
      .then(([journeys, people]) => {
        if (active) {
          setRows(journeys);
          setContacts(people.contacts.filter((c) => c.verificationStatus === 'VERIFIED' && c.canReceiveJourney && !c.optedOut));
        }
      })
      .catch((e) => { if (active) setError(e instanceof ApiClientError ? e.message : t('error')); });
    return () => { active = false; };
  }, [t]);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await apiRequest('/journeys', { method: 'POST', body: JSON.stringify({
        title, start: start || undefined, destination, expectedArrivalAt: new Date(arrival).toISOString(),
        checkinIntervalMinutes: interval, contactIds: selected, notifyOnMissed: notify,
      }) });
      setTitle(''); setStart(''); setDestination(''); setArrival(''); setSelected([]); setNotify(false);
      await reload();
    } catch (e) { setError(e instanceof ApiClientError ? e.message : t('error')); }
    finally { setBusy(false); }
  }
  async function action(id: string, kind: 'checkin' | 'complete' | 'cancel') {
    setBusy(true); setError(null);
    try { await apiRequest('/journeys/' + id + '/' + kind, { method: 'POST', body: '{}' }); await reload(); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : t('error')); }
    finally { setBusy(false); }
  }
  return <section className="space-y-5">
    <h1 className="text-2xl font-semibold">{t('title')}</h1><p className="text-sm">{t('notice')}</p>
    {error ? <Alert tone="danger">{error} <Button variant="outline" onClick={() => void reload()}>{t('retry')}</Button></Alert> : null}
    <Card><CardHeader><CardTitle>{t('create')}</CardTitle></CardHeader><CardContent>
      <form className="space-y-3" onSubmit={create}>
        <Label htmlFor="j-title">{t('name')}</Label><Input id="j-title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        <Label htmlFor="j-start">{t('start')}</Label><Input id="j-start" maxLength={200} value={start} onChange={(e) => setStart(e.target.value)} />
        <Label htmlFor="j-dest">{t('destination')}</Label><Input id="j-dest" required maxLength={200} value={destination} onChange={(e) => setDestination(e.target.value)} />
        <Label htmlFor="j-arrival">{t('arrival')}</Label><Input id="j-arrival" type="datetime-local" required value={arrival} onChange={(e) => setArrival(e.target.value)} />
        <Label htmlFor="j-interval">{t('interval')}</Label><Input id="j-interval" type="number" min={5} max={120} required value={interval} onChange={(e) => setInterval(Number(e.target.value))} />
        <fieldset className="space-y-2"><legend>{t('contacts')}</legend>
          {!contacts.length ? <p className="text-sm">{t('noContacts')}</p> : null}
          {contacts.map((c) => <label key={c.id} className="flex gap-2"><input type="checkbox" checked={selected.includes(c.id)}
            onChange={(e) => setSelected(e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id))} />{c.name}</label>)}
        </fieldset>
        <label className="flex gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />{t('notify')}</label>
        <Button type="submit" variant="primary" disabled={busy || (notify && !selected.length)}>{t('create')}</Button>
      </form>
    </CardContent></Card>
    {!rows && !error ? <p role="status">{t('loading')}</p> : null}
    {rows?.length === 0 ? <p>{t('empty')}</p> : null}
    {rows?.map((j) => <Card key={j.id}><CardHeader><CardTitle>{j.title}</CardTitle></CardHeader><CardContent className="space-y-2">
      <p>{t('status.' + j.status)}</p><p>{j.destination}</p>
      {j.nextCheckinDueAt ? <p>{t('due')} {new Date(j.nextCheckinDueAt).toLocaleString()}</p> : null}
      {j.status === 'ACTIVE' || j.status === 'CHECKIN_OVERDUE' ? <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void action(j.id, 'checkin')}>{t('checkin')}</Button>
        <Button variant="outline" disabled={busy} onClick={() => void action(j.id, 'complete')}>{t('complete')}</Button>
        <Button variant="outline" disabled={busy} onClick={() => void action(j.id, 'cancel')}>{t('cancel')}</Button>
      </div> : null}
    </CardContent></Card>)}
  </section>;
}
