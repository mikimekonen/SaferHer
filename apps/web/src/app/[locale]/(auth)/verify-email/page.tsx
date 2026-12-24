'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

function VerifyEmailInner() {
  const t = useTranslations('auth');
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const [token, setToken] = useState(initialToken);
  const [resendEmail, setResendEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'error'>(
    initialToken ? 'verifying' : 'idle',
  );
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    apiAuth
      .verifyEmail(initialToken)
      .then(() => {
        if (!active) return;
        setStatus('verified');
        setMessage('Your email has been verified. You can now sign in.');
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(err instanceof ApiClientError ? err.message : 'Verification failed.');
      });
    return () => {
      active = false;
    };
  }, [initialToken]);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('verifying');
    setMessage(null);
    try {
      await apiAuth.verifyEmail(token.trim());
      setStatus('verified');
      setMessage('Your email has been verified. You can now sign in.');
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof ApiClientError ? err.message : 'Verification failed.');
    }
  };

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const res = await apiAuth.resendVerification(resendEmail.trim());
      setMessage(res.message);
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof ApiClientError ? err.message : 'Could not resend link.');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t('verifyEmailTitle')}</CardTitle>
        <p className="text-sm text-slate-600">{t('verifyEmailDesc')}</p>
      </CardHeader>
      <CardContent className="space-y-6">
        {message ? (
          <Alert tone={status === 'verified' ? 'success' : status === 'error' ? 'danger' : 'info'}>
            {message}
          </Alert>
        ) : null}

        {status === 'verified' ? (
          <Link href="/login" className={buttonVariants({ variant: 'primary', className: 'w-full' })}>
            {t('signInButton')}
          </Link>
        ) : (
          <>
            <form onSubmit={handleVerifySubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="verify-token">{t('tokenLabel')}</Label>
                <Input
                  id="verify-token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={status === 'verifying'}
              >
                {t('verifyButton')}
              </Button>
            </form>

            <form onSubmit={handleResend} className="space-y-3 border-t border-stone-200 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="resend-email">{t('emailLabel')}</Label>
                <Input
                  id="resend-email"
                  type="email"
                  required
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline" className="w-full">
                {t('resendButton')}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="text-center text-sm text-slate-500">Loading...</div>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
