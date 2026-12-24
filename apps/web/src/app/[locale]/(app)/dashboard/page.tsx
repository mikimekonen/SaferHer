'use client';

import { CheckCircle2, Lock, Radio, ShieldCheck, UserCog, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuthenticatedUser } from '@/components/app/app-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';

export default function DashboardPage() {
  const t = useTranslations('app');
  const tNav = useTranslations('nav');
  const tOnboarding = useTranslations('onboarding');
  const tJourney = useTranslations('journeys');
  const { user } = useAuthenticatedUser();

  const greetingName = user.profile.displayName || user.email || 'Member';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('dashboardTitle')}</h1>
          <p className="text-sm text-slate-600">
            {t('dashboardWelcome')}, <span className="font-semibold text-slate-900">{greetingName}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {user.isEmailVerified ? (
            <Badge variant="verified">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('emailVerifiedBadge')}</span>
            </Badge>
          ) : null}
          <Badge variant="brand">Plan: {user.activePlanCode}</Badge>
        </div>
      </div>

      {!user.profile.userCategory ? <Link href="/onboarding" className={buttonVariants({ variant: 'outline' })}>{tOnboarding('title')}</Link> : null}
      <Link href="/journeys" className={buttonVariants({ variant: 'primary' })}>{tJourney('title')}</Link>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-red-200 bg-red-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-red-950">
              <Radio className="h-4 w-4 text-red-700" aria-hidden="true" />
              <span>{tNav('sos')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-700">
            <p>
              Trigger Hold-to-SOS, track honest delivery states, or manage offline queued alerts.
            </p>
            <Link href="/sos" className={buttonVariants({ variant: 'sos', size: 'sm' })}>
              Open SOS Center
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>{tNav('contacts')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              Manage encrypted trusted contacts, verification consents, and SOS notification
              permissions.
            </p>
            <Link href="/contacts" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
              Manage Trusted Contacts
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCog className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>{tNav('profile')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              Location context:{' '}
              <span className="font-medium text-slate-900">
                {user.profile.subCity
                  ? `${user.profile.subCity}, ${user.profile.city ?? 'Addis Ababa'}`
                  : user.profile.city ?? 'Addis Ababa'}
              </span>
            </p>
            <p>
              Phone:{' '}
              <span className="font-medium text-slate-900">
                {user.phone ?? 'Not added yet'}
              </span>
            </p>
            <Link href="/settings/profile" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Manage Profile & Security
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>{tNav('privacy')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              SOS Location Sharing:{' '}
              <span className="font-medium text-slate-900">
                {user.privacySettings.allowLocationInSos ? 'Allowed (Opt-in)' : 'Disabled'}
              </span>
            </p>
            <p>
              Journey Location Retention:{' '}
              <span className="font-medium text-slate-900">
                {user.privacySettings.locationRetentionHours} hours
              </span>
            </p>
            <Link href="/settings/privacy" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Review Consents & Privacy
            </Link>
          </CardContent>
        </Card>
      </div>

      <Alert tone="info" className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
        <div className="space-y-1">
          <p>{tJourney('notice')}</p>
        </div>
      </Alert>
    </div>
  );
}
