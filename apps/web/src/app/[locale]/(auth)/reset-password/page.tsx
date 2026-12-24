'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

function ResetPasswordInner() {
  const t = useTranslations('auth');
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiAuth.resetPassword({ token: token.trim(), newPassword });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('resetTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert tone="success">Password updated successfully. Please sign in with your new password.</Alert>
          <Link href="/login" className={buttonVariants({ variant: 'primary', className: 'w-full' })}>
            {t('signInButton')}
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t('resetTitle')}</CardTitle>
        <p className="text-sm text-slate-600">{t('resetDesc')}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? <Alert tone="danger">{error}</Alert> : null}

          <div className="space-y-1.5">
            <Label htmlFor="reset-token">{t('tokenLabel')}</Label>
            <Input
              id="reset-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-password">{t('newPasswordLabel')}</Label>
            <Input
              id="reset-password"
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <p className="text-xs text-slate-500">{t('passwordHint')}</p>
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? '...' : t('resetPasswordButton')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-center text-sm text-slate-500">Loading...</div>}>
      <ResetPasswordInner />
    </Suspense>
  );
}
