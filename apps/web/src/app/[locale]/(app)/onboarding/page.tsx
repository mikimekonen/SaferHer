'use client';
import { useEffect, useState } from 'react';
import { type UserCategory, type CategoryDetails } from '@safeher/shared';
import { useTranslations } from 'next-intl';
import { useAuthenticatedUser } from '@/components/app/app-shell';
import { CategoryFields } from '@/components/profile/category-fields';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link, useRouter } from '@/i18n/navigation';
import { apiPrivacy, apiUsers, ApiClientError } from '@/lib/api/client';

export default function OnboardingPage() {
  const t = useTranslations('onboarding');
  const { user, refreshUser } = useAuthenticatedUser();
  const router = useRouter();
  const key = 'safeher-onboarding-' + user.id;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(user.profile.displayName ?? '');
  const [city, setCity] = useState(user.profile.city ?? '');
  const [category, setCategory] = useState<UserCategory | null>(user.profile.userCategory ?? null);
  const [details, setDetails] = useState<CategoryDetails | null>(user.profile.categoryDetails ?? null);
  const [sos, setSos] = useState(user.privacySettings.allowLocationInSos);
  const [journey, setJourney] = useState(user.privacySettings.allowLocationInJourney);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const saved = window.localStorage.getItem(key);
    let active = true;
    if (saved && /^[0-3]$/.test(saved)) queueMicrotask(() => { if (active) setStep(Number(saved)); });
    return () => { active = false; };
  }, [key]);
  function go(n: number) {
    window.localStorage.setItem(key, String(n)); setStep(n); setError(null);
  }
  async function next() {
    setBusy(true); setError(null);
    try {
      if (step === 0) await apiUsers.updateProfile({ displayName: name.trim() || null, city: city.trim() || null });
      if (step === 1) await apiUsers.updateProfile({ userCategory: category, categoryDetails: details });
      if (step === 3) {
        await apiPrivacy.updateSettings({ allowLocationInSos: sos, allowLocationInJourney: journey });
        window.localStorage.removeItem(key); router.push('/dashboard'); await refreshUser(); return;
      }
      go(step + 1);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : t('error')); }
    finally { setBusy(false); }
  }
  return <Card>
    <CardHeader><CardTitle>{t('title')}</CardTitle><p>{t('step', { current: step + 1, total: 4 })}</p></CardHeader>
    <CardContent className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {step === 0 ? <div className="space-y-3">
        <Label htmlFor="on-name">{t('name')}</Label><Input id="on-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <Label htmlFor="on-city">{t('city')}</Label><Input id="on-city" value={city} maxLength={100} onChange={(e) => setCity(e.target.value)} />
      </div> : null}
      {step === 1 ? <CategoryFields category={category} details={details} onChange={(c,d) => { setCategory(c); setDetails(d); }} /> : null}
      {step === 2 ? <div className="space-y-3"><p>{t('contacts')}</p>
        <Link href="/contacts" className={buttonVariants({ variant: 'outline' })}>{t('manage')}</Link>
      </div> : null}
      {step === 3 ? <div className="space-y-3">
        <label className="flex gap-2"><input type="checkbox" checked={sos} onChange={(e) => setSos(e.target.checked)} />{t('sos')}</label>
        <label className="flex gap-2"><input type="checkbox" checked={journey} onChange={(e) => setJourney(e.target.checked)} />{t('journey')}</label>
      </div> : null}
      <div className="flex gap-3">
        {step > 0 ? <Button variant="outline" disabled={busy} onClick={() => go(step - 1)}>{t('back')}</Button> : null}
        <Button variant="primary" disabled={busy} onClick={() => void next()}>{step === 3 ? t('finish') : t('next')}</Button>
      </div>
      <Link href="/dashboard" className="text-sm text-teal-700 underline">{t('later')}</Link>
    </CardContent>
  </Card>;
}
