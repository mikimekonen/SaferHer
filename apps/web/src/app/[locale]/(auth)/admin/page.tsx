'use client';
import { useState } from 'react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

type Org = { id: string; nameEn: string; category: string; descriptionEn: string; city: string; addressText: string; phoneNumbers: string[]; languagesSupported: string[]; verificationStatus: string };
const categories = ['SHELTER', 'LEGAL_AID', 'MEDICAL', 'COUNSELING', 'HOTLINE', 'COMMUNITY_SUPPORT'];
export default function AdminPage() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [token, setToken] = useState('');
  const [tab, setTab] = useState<'directory' | 'staff' | 'roles' | 'audit'>('directory');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]), [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState(''), [category, setCategory] = useState('SHELTER'), [description, setDescription] = useState('');
  const [city, setCity] = useState('Addis Ababa'), [address, setAddress] = useState(''), [phones, setPhones] = useState('');
  const [languages, setLanguages] = useState('en'), [notes, setNotes] = useState('');
  const [staffEmail, setStaffEmail] = useState(''), [staffName, setStaffName] = useState(''), [staffPassword, setStaffPassword] = useState(''), [roles, setRoles] = useState('');
  const [staffRoleId, setStaffRoleId] = useState(''), [staffRoleCodes, setStaffRoleCodes] = useState('');
  const [roleCode, setRoleCode] = useState(''), [roleDescription, setRoleDescription] = useState(''), [permissions, setPermissions] = useState('');
  const split = (s: string) => s.split(',').map((v) => v.trim()).filter(Boolean);
  async function request<T>(path: string, method = 'GET', data?: unknown, access = token) {
    return apiRequest<T>('/admin/' + path, { method, skipAutoRefresh: true,
      headers: access ? { Authorization: 'Bearer ' + access } : {}, body: data === undefined ? undefined : JSON.stringify(data) });
  }
  async function load(next: typeof tab, access = token) {
    setTab(next); setRows([]); setError(null);
    try { setRows(await request<Record<string, unknown>[]>(next === 'directory' ? 'organizations' : next, 'GET', undefined, access)); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : 'Unable to load records.'); }
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiClientError ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }
  async function login(e: React.FormEvent) {
    e.preventDefault(); await run(async () => {
      const result = await request<{ token: string }>('login', 'POST', { email, password }, '');
      setToken(result.token); setPassword(''); await load('directory', result.token);
    });
  }
  function resetOrg() {
    setEditing(null); setName(''); setDescription(''); setAddress(''); setPhones(''); setLanguages('en');
  }
  async function saveOrg(e: React.FormEvent) {
    e.preventDefault(); await run(async () => {
      const body = { nameEn: name, category, descriptionEn: description, city, addressText: address, phoneNumbers: split(phones), languagesSupported: split(languages) };
      await request(editing ? 'organizations/' + editing : 'organizations', editing ? 'PATCH' : 'POST', body);
      resetOrg(); await load('directory');
    });
  }
  function editOrg(o: Org) {
    setEditing(o.id); setName(o.nameEn); setCategory(o.category); setDescription(o.descriptionEn); setCity(o.city);
    setAddress(o.addressText); setPhones(o.phoneNumbers.join(', ')); setLanguages(o.languagesSupported.join(', '));
  }
  async function decision(id: string, kind: 'verify' | 'suspend') {
    if (notes.trim().length < 10) { setError('Enter verification or suspension notes of at least 10 characters.'); return; }
    await run(async () => { await request('organizations/' + id + '/' + kind, 'POST', { notes }); setNotes(''); await load('directory'); });
  }
  if (!token) return <Card><CardHeader><CardTitle>Administrator sign in</CardTitle></CardHeader><CardContent>
    {error ? <Alert tone="danger">{error}</Alert> : null}
    <form className="space-y-3" onSubmit={login}>
      <Label htmlFor="admin-email">Email</Label><Input id="admin-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Label htmlFor="admin-password">Password</Label><Input id="admin-password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button disabled={busy} type="submit">Sign in</Button>
    </form>
  </CardContent></Card>;
  return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Administration</h1>
    <div className="flex flex-wrap gap-2">{(['directory','staff','roles','audit'] as const).map((v) =>
      <Button key={v} variant={tab === v ? 'primary' : 'outline'} disabled={busy} onClick={() => void load(v)}>{v}</Button>)}
      <Button variant="outline" onClick={() => { setToken(''); setRows([]); setError(null); resetOrg(); }}>Sign out</Button>
    </div>
    {error ? <Alert tone="danger">{error}</Alert> : null}
    {tab === 'directory' ? <>
      <Card><CardHeader><CardTitle>{editing ? 'Edit organization' : 'Add organization'}</CardTitle></CardHeader><CardContent>
        <form onSubmit={saveOrg} className="space-y-2">
          <Label htmlFor="org-name">Name in English</Label><Input id="org-name" required value={name} onChange={(e) => setName(e.target.value)} />
          <Label htmlFor="org-category">Category</Label><select id="org-category" value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
          <Label htmlFor="org-description">Description</Label><Input id="org-description" required value={description} onChange={(e) => setDescription(e.target.value)} />
          <Label htmlFor="org-city">City</Label><Input id="org-city" required value={city} onChange={(e) => setCity(e.target.value)} />
          <Label htmlFor="org-address">Address</Label><Input id="org-address" required value={address} onChange={(e) => setAddress(e.target.value)} />
          <Label htmlFor="org-phones">Phone numbers, comma separated</Label><Input id="org-phones" value={phones} onChange={(e) => setPhones(e.target.value)} />
          <Label htmlFor="org-languages">Languages, comma separated (en, am, om)</Label><Input id="org-languages" required value={languages} onChange={(e) => setLanguages(e.target.value)} />
          <Button type="submit" disabled={busy}>Save for review</Button>
          {editing ? <Button type="button" variant="outline" onClick={resetOrg}>Cancel edit</Button> : null}
        </form>
      </CardContent></Card>
      <Label htmlFor="org-notes">Verification or suspension notes</Label><Input id="org-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      {rows.map((row) => { const o = row as unknown as Org; return <Card key={o.id}><CardContent className="space-y-2 pt-4">
        <p className="font-semibold">{o.nameEn} · {o.verificationStatus}</p>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => editOrg(o)}>Edit</Button>
          <Button disabled={busy} onClick={() => void decision(o.id, 'verify')}>Verify</Button>
          <Button variant="outline" disabled={busy} onClick={() => void decision(o.id, 'suspend')}>Suspend</Button></div>
      </CardContent></Card>; })}
    </> : null}
    {tab === 'staff' ? <Card><CardHeader><CardTitle>Create administrator</CardTitle></CardHeader><CardContent>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await request('staff', 'POST', { email: staffEmail, fullName: staffName, password: staffPassword, roleCodes: split(roles) });
        setStaffPassword(''); setStaffEmail(''); setStaffName(''); setRoles(''); await load('staff');
      }); }}>
        <Label htmlFor="staff-name">Name</Label><Input id="staff-name" required value={staffName} onChange={(e) => setStaffName(e.target.value)} />
        <Label htmlFor="staff-email">Email</Label><Input id="staff-email" type="email" required value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} />
        <Label htmlFor="staff-password">Initial password</Label><Input id="staff-password" type="password" minLength={12} required value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} />
        <Label htmlFor="staff-roles">Role codes, comma separated</Label><Input id="staff-roles" required value={roles} onChange={(e) => setRoles(e.target.value)} />
        <Button type="submit" disabled={busy}>Create administrator</Button>
      </form>
    </CardContent></Card> : null}
    {tab === 'roles' ? <Card><CardHeader><CardTitle>Create role</CardTitle></CardHeader><CardContent>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await request('roles', 'POST', { code: roleCode, description: roleDescription, permissionCodes: split(permissions) });
        setRoleCode(''); setRoleDescription(''); setPermissions(''); await load('roles');
      }); }}>
        <Label htmlFor="role-code">Role code</Label><Input id="role-code" required value={roleCode} onChange={(e) => setRoleCode(e.target.value)} />
        <Label htmlFor="role-desc">Description</Label><Input id="role-desc" required value={roleDescription} onChange={(e) => setRoleDescription(e.target.value)} />
        <Label htmlFor="role-perms">Permission codes, comma separated</Label><Input id="role-perms" required value={permissions} onChange={(e) => setPermissions(e.target.value)} />
        <Button type="submit" disabled={busy}>Create role</Button>
      </form>
    </CardContent></Card> : null}
    {tab === 'staff' ? <Card><CardHeader><CardTitle>Change staff roles</CardTitle></CardHeader><CardContent>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await request('staff/' + staffRoleId + '/roles', 'PATCH', { roleCodes: split(staffRoleCodes) });
        setStaffRoleId(''); setStaffRoleCodes(''); await load('staff');
      }); }}>
        <Label htmlFor="staff-id">Administrator ID</Label><Input id="staff-id" required value={staffRoleId} onChange={(e) => setStaffRoleId(e.target.value)} />
        <Label htmlFor="staff-new-roles">Role codes</Label><Input id="staff-new-roles" required value={staffRoleCodes} onChange={(e) => setStaffRoleCodes(e.target.value)} />
        <Button type="submit" disabled={busy}>Update roles</Button>
      </form>
      {rows.map((row) => <div key={String(row.id)} className="mt-3 flex flex-wrap items-center gap-2">
        <span>{String(row.fullName)} · {String(row.status)}</span>
        <Button variant="outline" onClick={() => setStaffRoleId(String(row.id))}>Select</Button>
        <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
          await request('staff/' + String(row.id) + '/status', 'POST', { active: row.status !== 'ACTIVE' }); await load('staff');
        })}>{row.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</Button>
      </div>)}
    </CardContent></Card> : null}
    {tab === 'roles' || tab === 'audit' ? <div className="space-y-2">{rows.map((row, i) =>
      <pre key={i} className="overflow-auto rounded-lg border bg-white p-3 text-xs">{JSON.stringify(row, null, 2)}</pre>)}</div> : null}
  </section>;
}
