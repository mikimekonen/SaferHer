'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { type UserCategory, type CategoryDetails, ADDIS_ABABA_SUB_CITIES } from '@safeher/shared';
import { CategoryFields } from '@/components/profile/category-fields';
import { useAuthenticatedUser } from '@/components/app/app-shell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Link, useRouter } from '@/i18n/navigation';
import { apiAuth, ApiClientError, apiUsers } from '@/lib/api/client';

export default function ProfileSettingsPage() {
  const tApp = useTranslations('app');
  const tAuth = useTranslations('auth');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const { user, refreshUser } = useAuthenticatedUser();

  const [category, setCategory] = useState<UserCategory | null>(user.profile.userCategory ?? null);
  const [details, setDetails] = useState<CategoryDetails | null>(user.profile.categoryDetails ?? null);
  const [displayName, setDisplayName] = useState(user.profile.displayName ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [city, setCity] = useState(user.profile.city ?? 'Addis Ababa');
  const [subCity, setSubCity] = useState(user.profile.subCity ?? '');
  const [emergencyNote, setEmergencyNote] = useState(user.profile.emergencyNote ?? '');
  const [preferredLocale, setPreferredLocale] = useState<'en' | 'am' | 'om'>(
    user.preferredLocale,
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null,
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      await apiUsers.updateProfile({
        userCategory: category,
        categoryDetails: details,
        displayName: displayName.trim() || null,
        ...(phone.trim() !== (user.phone ?? '') ? { phone: phone.trim() || null } : {}),
        city: city.trim() || null,
        subCity: subCity || null,
        emergencyNote: emergencyNote.trim() || null,
        preferredLocale,
      });
      await refreshUser();
      setFeedback({ tone: 'success', text: tApp('profileUpdated') });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setFeedback(null);
    try {
      await apiUsers.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ tone: 'success', text: tApp('passwordUpdated') });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogoutAll = async () => {
    await apiAuth.logoutAll();
    router.replace('/login');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setFeedback(null);
    try {
      await apiUsers.deleteAccount({ password: deletePassword });
      router.replace('/');
    } catch (err) {
      setFeedback({
        tone: 'danger',
        text: err instanceof ApiClientError ? err.message : 'Unable to delete account.',
      });
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback ? <Alert tone={feedback.tone}>{feedback.text}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Personal Profile (Encrypted)</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prof-name">{tAuth('displayNameLabel')}</Label>
                <Input
                  id="prof-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-phone">{tAuth('phoneLabel')}</Label>
                <Input
                  id="prof-phone"
                  value={phone}
                  placeholder="+251911223344"
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <Link href="/verify-phone" className="text-sm text-teal-700 underline">{tAuth('verifyPhoneTitle')}</Link>
              <div className="space-y-1.5">
                <Label htmlFor="prof-city">City</Label>
                <Input
                  id="prof-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-subcity">Addis Ababa Sub-City</Label>
                <select
                  id="prof-subcity"
                  value={subCity}
                  onChange={(e) => setSubCity(e.target.value)}
                  className="flex min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Select sub-city (optional)</option>
                  {ADDIS_ABABA_SUB_CITIES.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-locale">Preferred Language</Label>
              <select
                id="prof-locale"
                value={preferredLocale}
                onChange={(e) => setPreferredLocale(e.target.value as 'en' | 'am' | 'om')}
                className="flex min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="en">English</option>
                <option value="am">አማርኛ (Amharic)</option>
                <option value="om">Afaan Oromoo</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-note">Optional Emergency Note (Encrypted)</Label>
              <textarea
                id="prof-note"
                rows={3}
                maxLength={500}
                value={emergencyNote}
                onChange={(e) => setEmergencyNote(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <CategoryFields category={category} details={details} onChange={(c, d) => { setCategory(c); setDetails(d); }} />
            <Button type="submit" variant="primary" disabled={savingProfile}>
              {savingProfile ? '...' : tCommon('save')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password & Active Sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cur-pwd">Current password</Label>
                <Input
                  id="cur-pwd"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pwd">{tAuth('newPasswordLabel')}</Label>
                <Input
                  id="new-pwd"
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="primary" disabled={savingPassword}>
                {savingPassword ? '...' : tAuth('resetPasswordButton')}
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleLogoutAll()}>
                Sign out all devices
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="text-red-900">{tApp('deleteAccountTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-700">{tApp('deleteAccountWarning')}</p>
          {!deleteConfirmOpen ? (
            <Button type="button" variant="sos" onClick={() => setDeleteConfirmOpen(true)}>
              {tApp('deleteAccountButton')}
            </Button>
          ) : (
            <form onSubmit={handleDeleteAccount} className="space-y-3 rounded-lg border border-red-200 bg-red-50/60 p-4">
              <Label htmlFor="del-pwd">Confirm with current password</Label>
              <Input
                id="del-pwd"
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="sos" disabled={deleting}>
                  {deleting ? '...' : tApp('deleteAccountButton')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeleteConfirmOpen(false);
                    setDeletePassword('');
                  }}
                >
                  {tCommon('cancel')}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
