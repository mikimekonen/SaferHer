'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link, useRouter } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

export default function LoginPage() {
  const t = useTranslations('auth');
  const router = useRouter();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await apiAuth.login({ identifier: identifier.trim(), password });
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({ code: 'UNKNOWN', message: 'Unable to sign in right now.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t('loginTitle')}</CardTitle>
        <p className="text-sm text-slate-600">{t('loginSubtitle')}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <Alert tone="danger" className="space-y-2">
              <p>{error.message}</p>
              {error.code === 'PHONE_NOT_VERIFIED' ? (
                <Link href="/verify-phone" className="inline-block text-xs font-semibold underline">{t('verifyPhoneTitle')}</Link>
              ) : null}
              {error.code === 'EMAIL_NOT_VERIFIED' ? (
                <Link href="/verify-email" className="inline-block text-xs font-semibold underline">
                  {t('verifyEmailTitle')} →
                </Link>
              ) : null}
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="login-identifier">{t('identifierLabel')}</Label>
            <Input
              id="login-identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">{t('passwordLabel')}</Label>
              <Link href="/forgot-password" className="text-xs font-medium text-teal-700 hover:underline">
                {t('forgotPasswordLink')}
              </Link>
            </div>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? '...' : t('signInButton')}
          </Button>

          <p className="text-center text-xs"><Link href="/admin" className="text-teal-700 underline">Administrator</Link></p>
          <p className="pt-2 text-center text-xs text-slate-600">
            {t('noAccountPrompt')}{' '}
            <Link href="/register" className="font-semibold text-teal-700 hover:underline">
              {t('createAccountButton')}
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
