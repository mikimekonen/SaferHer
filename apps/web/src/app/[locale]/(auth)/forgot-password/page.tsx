'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link } from '@/i18n/navigation';
import { apiAuth, ApiClientError } from '@/lib/api/client';

export default function ForgotPasswordPage() {
  const t = useTranslations('auth');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiAuth.forgotPassword(email.trim());
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t('forgotTitle')}</CardTitle>
        <p className="text-sm text-slate-600">{t('forgotDesc')}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {notice ? <Alert tone="success">{notice}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}

          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">{t('emailLabel')}</Label>
            <Input
              id="forgot-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting ? '...' : t('sendResetButton')}
          </Button>

          <div className="text-center text-xs">
            <Link href="/reset-phone" className="block font-semibold text-teal-700 hover:underline">{t('resetByPhone')}</Link>
            <Link href="/login" className="font-semibold text-teal-700 hover:underline">
              {t('signInButton')}
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
