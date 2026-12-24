import { Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default async function PrivacySecurityPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('publicPages');

  const guarantees = [
    {
      icon: Lock,
      title: 'Application-Layer Encryption & Blind Indexing',
      body: 'Sensitive contact identifiers, emergency notes, and location snapshots are encrypted with AES-256-GCM before storage. Passwords are hashed using Argon2id.',
    },
    {
      icon: ShieldCheck,
      title: 'Least-Privilege & Admin Privacy Firewall',
      body: 'Administrators cannot browse private journeys, personal contacts, or SOS coordinates. Administrative actions write immutable, redacted audit logs.',
    },
    {
      icon: Trash2,
      title: 'Consent Controls & Full Account Deletion',
      body: 'Users control optional location sharing per feature, inspect consent history, and can permanently erase their account and personal safety records at any time.',
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-slate-900">{t('privacyTitle')}</h1>
        <p className="text-lg text-slate-600">{t('privacySubtitle')}</p>
      </div>

      <div className="grid gap-4">
        {guarantees.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Icon className="h-5 w-5 text-teal-700" aria-hidden="true" />
                  <span>{item.title}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-700">{item.body}</CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
