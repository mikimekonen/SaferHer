'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

export default function RegisterPage() {
  const t = useTranslations('auth');
  const locale = useLocale() as 'en' | 'am' | 'om';

  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [acceptedTermsAndPrivacy, setAcceptedTermsAndPrivacy] = useState(false);
  const [allowLocationInSos, setAllowLocationInSos] = useState(false);

  const [phoneChallenge, setPhoneChallenge] = useState(false);
  const [developmentCode, setDevelopmentCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError(t('passwordMismatch'));
      return;
    }
    if (!displayName.trim()) {
      setError(t('nameRequired'));
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const result = await apiAuth.register({
        email: email.trim() || undefined,
        password,
        phone: phone.trim() || undefined,
        displayName: displayName.trim() || undefined,
        preferredLocale: locale,
        isAdultConfirmed,
        acceptedTermsAndPrivacy,
        allowLocationInSos,
      });
      setSuccessMessage(result.message);
      if (result.verificationMethod === 'phone') {
        setPhoneChallenge(true); setDevelopmentCode(result.developmentCode);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailMsg = err.details?.[0]?.message;
        setError(detailMsg ? `${err.message}: ${detailMsg}` : err.message);
      } else {
        setError('Unable to create account right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const verifyPhone = async (e: React.FormEvent) => {
    e.preventDefault(); setSubmitting(true); setError(null);
    try { await apiAuth.verifyPhone(phone.trim(), code); setVerified(true); setDevelopmentCode(undefined); setCode(''); }
    catch (err) { setError(err instanceof ApiClientError ? err.message : t('phoneError')); }
    finally { setSubmitting(false); }
  };
  const resendPhone = async () => {
    setSubmitting(true); setError(null);
    try { const result = await apiAuth.resendPhone(phone.trim()); setDevelopmentCode(result.developmentCode); }
    catch (err) { setError(err instanceof ApiClientError ? err.message : t('phoneError')); }
    finally { setSubmitting(false); }
  };
  if (phoneChallenge) return <Card>
    <CardHeader><CardTitle>{t('verifyPhoneTitle')}</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {verified ? <><Alert tone="success">{t('phoneVerified')}</Alert>
        <Link href="/login" className={buttonVariants({ variant: 'primary' })}>{t('signInButton')}</Link></> :
      <form onSubmit={verifyPhone} className="space-y-3">
        <Label htmlFor="phone-code">{t('phoneCode')}</Label>
        <Input id="phone-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required value={code} onChange={(e) => setCode(e.target.value)} />
        {developmentCode ? <p className="text-sm">{t('developmentCode')}: {developmentCode}</p> : null}
        <Button type="submit" variant="primary" disabled={submitting}>{t('verifyButton')}</Button>
        <Button type="button" variant="outline" disabled={submitting} onClick={() => void resendPhone()}>{t('resendPhone')}</Button>
      </form>}
    </CardContent>
  </Card>;
  if (successMessage) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('verifyEmailTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert tone="success">{successMessage}</Alert>
          <p className="text-xs text-slate-600">
            In local development with Docker, open Mailpit on port 8025 to inspect the verification
            email link, or paste the verification token manually on the verification page.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/verify-email" className={buttonVariants({ variant: 'primary' })}>
              {t('verifyButton')}
            </Link>
            <Link href="/login" className={buttonVariants({ variant: 'outline' })}>
              {t('signInButton')}
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t('registerTitle')}</CardTitle>
        <p className="text-sm text-slate-600">{t('registerSubtitle')}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? <Alert tone="danger">{error}</Alert> : null}

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">{t('optionalEmail')}</Label>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-phone">{t('requiredPhone')}</Label>
            <Input
              id="reg-phone"
              type="tel"
              autoComplete="tel"
              required
              placeholder="+251911223344"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-name">{t('fullNameLabel')}</Label>
            <Input
              id="reg-name"
              type="text"
              autoComplete="name"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">{t('passwordLabel')}</Label>
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="text-xs text-slate-500">{t('passwordHint')}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-confirm-password">{t('confirmPasswordLabel')}</Label>
            <Input id="reg-confirm-password" type="password" autoComplete="new-password" required
              value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </div>

          <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-slate-700">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={isAdultConfirmed}
                onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <span>{t('confirmAdultLabel')}</span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={acceptedTermsAndPrivacy}
                onChange={(e) => setAcceptedTermsAndPrivacy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <span>{t('acceptTermsLabel')}</span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowLocationInSos}
                onChange={(e) => setAllowLocationInSos(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700"
              />
              <span>{t('optInSosLocation')}</span>
            </label>
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? '...' : t('createAccountButton')}
          </Button>

          <p className="pt-2 text-center text-xs text-slate-600">
            {t('haveAccountPrompt')}{' '}
            <Link href="/login" className="font-semibold text-teal-700 hover:underline">
              {t('signInButton')}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
