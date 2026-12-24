'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ApiClientError, apiContacts } from '@/lib/api/client';

function VerifyContactInner() {
  const t = useTranslations('contacts');
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [resultStatus, setResultStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDecision = async (decision: 'ACCEPT' | 'OPT_OUT') => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiContacts.verifyPublic({ token: token.trim(), decision });
      setResultStatus(res.status);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to record your decision.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-14">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">{t('verifyPageTitle')}</CardTitle>
          <p className="text-sm text-slate-600">{t('verifyPageDesc')}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <Alert tone="danger">{error}</Alert> : null}

          {resultStatus ? (
            <Alert tone={resultStatus === 'VERIFIED' ? 'success' : 'info'}>
              {resultStatus === 'VERIFIED'
                ? 'Confirmed. You are now verified as a trusted contact.'
                : 'You have opted out. SafeHer will not send you alerts for this contact entry.'}
            </Alert>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="contact-invite-token">Invitation Token</Label>
                <Input
                  id="contact-invite-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="primary"
                  disabled={submitting || !token.trim()}
                  onClick={() => void handleDecision('ACCEPT')}
                >
                  {t('acceptInviteButton')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting || !token.trim()}
                  onClick={() => void handleDecision('OPT_OUT')}
                >
                  {t('optOutButton')}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VerifyContactPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm text-slate-500">Loading...</div>}>
      <VerifyContactInner />
    </Suspense>
  );
}
