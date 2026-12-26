import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Plus, Loader2, UserCog, KeyRound } from 'lucide-react';
import { api } from '../services/api';

export const SubAdminManagement: React.FC = () => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'SUB_ADMIN'>('SUB_ADMIN');
  const [fullAccess, setFullAccess] = useState(false);
  const [password, setPassword] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['SOCIAL_MEDIA_REVIEW']);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listSubAdmins();
      setAccounts(res.data?.subAdmins || []);
      setAvailablePermissions(res.data?.availablePermissions || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Admin & Sub-Admin accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const togglePerm = (perm: string) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await api.createOrUpdateSubAdmin({
        mobile: mobile.trim(),
        name: name.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        role,
        fullAccess: role === 'ADMIN' ? fullAccess : false,
        ...(password.trim() ? { password: password.trim() } : {}),
        permissions: role === 'ADMIN' && fullAccess ? [] : selectedPerms,
      });
      setShowForm(false);
      setMobile('');
      setEmail('');
      setName('');
      setPassword('');
      setRole('SUB_ADMIN');
      setFullAccess(false);
      setMsg('Administrative account saved cleanly for direct ID + password login.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save account');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (sa: any, perm: string) => {
    const next = (sa.subAdminPermissions || []).includes(perm)
      ? sa.subAdminPermissions.filter((p: string) => p !== perm)
      : [...(sa.subAdminPermissions || []), perm];
    try {
      await api.updateSubAdminPermissions(sa.id, next);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Permission update failed');
    }
  };

  const handleRotatePassword = async (sa: any) => {
    const nextPass = window.prompt(
      `Enter new password (min 10 characters) for ${sa.name} (${sa.mobile}):`
    );
    if (!nextPass || nextPass.trim().length < 10) {
      if (nextPass !== null) setError('Password must be at least 10 characters.');
      return;
    }
    setError('');
    setMsg('');
    try {
      await api.updateSubAdminPermissions(sa.id, undefined, undefined, { newPassword: nextPass.trim() });
      setMsg(`Password rotated for ${sa.name}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to rotate password');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            Admin &amp; Sub-Admin Access Control
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Super Admin management for Admin and Sub-Admin accounts, scoped module permissions, status, and password rotation.
          </p>
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          <Plus className="w-4 h-4" />
          Add / Configure Account
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {msg}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Create or Update Admin / Sub-Admin</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">10-Digit Mobile *</label>
              <input
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Email ID (optional login ID)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@adpayon.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Display Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Operations Manager"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Account Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'ADMIN' | 'SUB_ADMIN')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="SUB_ADMIN">SUB_ADMIN (Scoped Modules Only)</option>
                <option value="ADMIN">ADMIN (Scoped or Full Admin)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Password (min 10 chars)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Required for new account"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            {role === 'ADMIN' && (
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fullAccess}
                    onChange={(e) => setFullAccess(e.target.checked)}
                  />
                  Grant Full Admin Access (unrestricted)
                </label>
              </div>
            )}
          </div>

          {!(role === 'ADMIN' && fullAccess) && (
            <div>
              <p className="text-xs font-semibold text-slate-300 mb-2">Scoped Module Permissions</p>
              <div className="flex flex-wrap gap-2">
                {availablePermissions.map((perm) => (
                  <label
                    key={perm}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-xs text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedPerms.includes(perm)}
                      onChange={() => togglePerm(perm)}
                    />
                    {perm}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-700 text-sm text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Account
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading Administrative Accounts...
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
          No administrative accounts found.
        </div>
      ) : (
        <div className="grid gap-3">
          {accounts.map((sa) => (
            <div key={sa.id} className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <UserCog className="w-4 h-4 text-emerald-400" />
                  <span className="font-semibold text-white">{sa.name}</span>
                  <span className="text-xs text-slate-400">
                    ({sa.mobile}{sa.email ? ` • ${sa.email}` : ''})
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-semibold">
                    {sa.isSuperAdmin ? 'SUPER ADMIN' : sa.accountType || sa.role}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                    {sa.status}
                  </span>
                </div>
                {!sa.isSuperAdmin && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRotatePassword(sa)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Rotate Password
                    </button>
                    <button
                      onClick={() =>
                        api.updateSubAdminPermissions(sa.id, sa.subAdminPermissions, sa.status !== 'ACTIVE').then(loadData)
                      }
                      className="px-3 py-1 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      {sa.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                )}
              </div>
              {!sa.isSuperAdmin && (
                <div className="flex flex-wrap gap-2">
                  {availablePermissions.map((perm) => {
                    const active = (sa.subAdminPermissions || []).includes(perm);
                    return (
                      <button
                        key={perm}
                        type="button"
                        onClick={() => handleQuickToggle(sa, perm)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                            : 'bg-slate-950 border-slate-800 text-slate-500'
                        }`}
                      >
                        {perm}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
