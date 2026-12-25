import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Plus, Loader2, UserCog } from 'lucide-react';
import { api } from '../services/api';

export const SubAdminManagement: React.FC = () => {
  const [subAdmins, setSubAdmins] = useState<any[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['SOCIAL_MEDIA_REVIEW']);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listSubAdmins();
      setSubAdmins(res.data?.subAdmins || []);
      setAvailablePermissions(res.data?.availablePermissions || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Sub-Admins');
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
        ...(password.trim() ? { password: password.trim() } : {}),
        permissions: selectedPerms,
      });
      setShowForm(false);
      setMobile('');
      setName('');
      setPassword('');
      setMsg('Sub-Admin permissions saved.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save Sub-Admin');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (sa: any, perm: string) => {
    const next = sa.subAdminPermissions.includes(perm)
      ? sa.subAdminPermissions.filter((p: string) => p !== perm)
      : [...sa.subAdminPermissions, perm];
    try {
      await api.updateSubAdminPermissions(sa.id, next);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Permission update failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            Sub-Admin Access &amp; Permissions
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Assign scoped operational permissions to Sub-Admins without granting Super Admin financial or Demo Admin bypass access.
          </p>
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          <Plus className="w-4 h-4" />
          Add / Configure Sub-Admin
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
          <h2 className="text-lg font-semibold text-white">Create or Update Sub-Admin</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
              <label className="block text-xs text-slate-300 mb-1">Display Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Social Operations Reviewer"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Password (required for new account)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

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
              Save Sub-Admin
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading Sub-Admins...
        </div>
      ) : subAdmins.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
          No Sub-Admins configured yet.
        </div>
      ) : (
        <div className="grid gap-3">
          {subAdmins.map((sa) => (
            <div key={sa.id} className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-emerald-400" />
                  <span className="font-semibold text-white">{sa.name}</span>
                  <span className="text-xs text-slate-400">({sa.mobile})</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                    {sa.status}
                  </span>
                </div>
                <button
                  onClick={() =>
                    api.updateSubAdminPermissions(sa.id, sa.subAdminPermissions, sa.status !== 'ACTIVE').then(loadData)
                  }
                  className="px-3 py-1 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
                >
                  {sa.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                </button>
              </div>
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
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
