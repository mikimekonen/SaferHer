'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

export function PhoneCodeForm({ mode }: { mode: 'verify' | 'reset' }) {
  const t = useTranslations('auth');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [developmentCode, setDevelopmentCode] = useState<string | undefined>();
  const [requested, setRequested] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function request() {
    setBusy(true); setError(null);
    try {
      const result = mode === 'reset' ? await apiAuth.forgotPhonePassword(phone) : await apiAuth.resendPhone(phone);
      setDevelopmentCode(result.developmentCode); setRequested(true);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : t('phoneError')); }
    finally { setBusy(false); }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    if (mode === 'reset' && password !== confirm) { setError(t('passwordMismatch')); return; }
    setBusy(true);
    try {
      if (mode === 'reset') await apiAuth.resetPhonePassword(phone, code, password);
      else await apiAuth.verifyPhone(phone, code);
      setDone(true); setDevelopmentCode(undefined); setCode(''); setPassword(''); setConfirm('');
    } catch (e) { setError(e instanceof ApiClientError ? e.message : t('phoneError')); }
    finally { setBusy(false); }
  }
  return <Card><CardHeader><CardTitle>{mode === 'reset' ? t('forgotTitle') : t('verifyPhoneTitle')}</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {done ? <><Alert tone="success">{mode === 'reset' ? t('resetComplete') : t('phoneVerified')}</Alert>
        <Link href="/login" className={buttonVariants({ variant: 'primary' })}>{t('signInButton')}</Link></> :
      <>
        <form onSubmit={(e) => { e.preventDefault(); void request(); }} className="space-y-3">
          <Label htmlFor="phone-number">{t('requiredPhone')}</Label>
          <Input id="phone-number" type="tel" autoComplete="tel" required value={phone}
            onChange={(e) => { setPhone(e.target.value); setRequested(false); setDevelopmentCode(undefined); }} />
          <Button type="submit" variant="outline" disabled={busy}>{t('resendPhone')}</Button>
        </form>
        {requested ? <form onSubmit={submit} className="space-y-3">
          {developmentCode ? <p>{t('developmentCode')}: {developmentCode}</p> : <p>{t('codeRequested')}</p>}
          <Label htmlFor="phone-otp">{t('phoneCode')}</Label>
          <Input id="phone-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required value={code} onChange={(e) => setCode(e.target.value)} />
          {mode === 'reset' ? <>
            <Label htmlFor="new-password">{t('newPasswordLabel')}</Label>
            <Input id="new-password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <Label htmlFor="confirm-password">{t('confirmPasswordLabel')}</Label>
            <Input id="confirm-password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </> : null}
          <Button type="submit" variant="primary" disabled={busy}>{mode === 'reset' ? t('resetPasswordButton') : t('verifyButton')}</Button>
        </form> : null}
      </>}
    </CardContent></Card>;
}
