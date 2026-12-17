import React, { useCallback, useEffect, useState } from 'react';
import { formatCurrencyFromMinorUnits } from '../utils/formatting';
import {
  Briefcase,
  CheckCircle2,
  XCircle,
  Ban,
  Search,
  Wallet,
  Loader2,
  RefreshCw,
  Eye,
  Lock,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const STATUS_STYLE: Record<string, string> = {
  PENDING_APPROVAL: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  ACTIVE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  REJECTED: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  SUSPENDED: 'bg-slate-600/20 text-slate-300 border-slate-500/30',
};

const rupees = (paise = 0) => formatCurrencyFromMinorUnits(paise, 'INR');

export const AdvertiserManagement: React.FC = () => {
  const { admin } = useAuth();
  const isDemoAdmin = Boolean(admin?.isDemoAdmin);

  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [fundAmountRupees, setFundAmountRupees] = useState('1000');
  const [fundReason, setFundReason] = useState('Synthetic UAT Funding');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingTasks, setPendingTasks] = useState<any[]>([]);
  const [eligibleUsers, setEligibleUsers] = useState(0);
  const [taskRewards, setTaskRewards] = useState<Record<string, string>>({});
  const [taskAuths, setTaskAuths] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, taskRes] = await Promise.all([
        api.listAdminAdvertisers({
          search: search || undefined,
          status: statusFilter || undefined,
        }),
        api.listAdminAdvertiserTasks('DRAFT'),
      ]);
      setItems(res.data?.items || []);
      setPendingTasks(taskRes.data?.items || []);
      setEligibleUsers(taskRes.data?.eligibleUserCount || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load advertisers.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTaskReview = async (task: any, action: 'APPROVE' | 'REJECT') => {
    setError(null);
    setMessage(null);
    try {
      if (action === 'APPROVE') {
        const pts = Number(taskRewards[task.id] || 0);
        if (!Number.isInteger(pts) || pts < 1) {
          setError('Enter valid integer Reward Points (at least 1 PTS) before publishing.');
          return;
        }
        if (!taskAuths[task.id]) {
          setError('Confirm the offline commercial arrangement checkbox before publishing.');
          return;
        }
        await api.approveAdminAdvertiserTask(task.id, {
          action: 'APPROVE',
          rewardPoints: pts,
          offlineCommercialAuthorized: true,
        });
        setMessage(`Task ${task.taskCode} approved & published (${pts.toLocaleString('en-US')} PTS, visible to all eligible users).`);
      } else {
        await api.approveAdminAdvertiserTask(task.id, { action: 'REJECT', reason: 'Rejected during Super Admin review' });
        setMessage(`Task ${task.taskCode} rejected.`);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Task review failed.');
    }
  };

  const openLedger = async (adv: any) => {
    setSelected(adv);
    try {
      const res = await api.getAdminAdvertiserLedger(adv.id);
      setLedger(res.data?.items || []);
    } catch {
      setLedger([]);
    }
  };

  const handleAction = async (action: 'approve' | 'reject' | 'suspend', adv: any) => {
    setError(null);
    setMessage(null);
    try {
      if (action === 'approve') await api.approveAdminAdvertiser(adv.id);
      if (action === 'reject') await api.rejectAdminAdvertiser(adv.id, 'Rejected during Admin review');
      if (action === 'suspend') await api.suspendAdminAdvertiser(adv.id, 'Suspended by Admin');
      setMessage(`Advertiser "${adv.businessName}" updated (${action}).`);
      await load();
    } catch (err: any) {
      setError(err?.message || `Unable to ${action} advertiser.`);
    }
  };

  const handleFund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || isDemoAdmin) return;
    setError(null);
    setMessage(null);
    const amountPaise = Math.round(Number(fundAmountRupees) * 100);
    if (!Number.isInteger(amountPaise) || amountPaise < 100) {
      setError('Enter a valid amount of at least ₹1.00');
      return;
    }
    try {
      await api.fundAdminAdvertiser(selected.id, {
        amountPaise,
        reason: fundReason || 'Synthetic UAT Funding',
        idempotencyKey: `ui-fund-${selected.id}-${Date.now()}`,
      });
      setMessage(`Credited ${rupees(amountPaise)} (synthetic UAT) to ${selected.businessName}.`);
      await load();
      await openLedger(selected);
    } catch (err: any) {
      setError(err?.message || 'Funding failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Briefcase className="w-6 h-6 text-emerald-400" />
            Advertiser Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Approve advertisers, assign permanent Sponsor IDs, manage synthetic UAT budgets, and inspect ledgers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/advertiser"
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30"
          >
            Open Advertiser Portal ↗
          </a>
          <button
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-obsidian-800 text-slate-200 border border-obsidian-700"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {isDemoAdmin && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300">
          <Lock className="w-4 h-4" /> Read-only view in Client Demo mode.
        </div>
      )}
      {message && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">{message}</div>}
      {error && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">{error}</div>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search business name or SPN-..."
            className="w-full rounded-lg bg-obsidian-900 border border-obsidian-700 pl-9 pr-3 py-2 text-sm text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg bg-obsidian-900 border border-obsidian-700 px-3 py-2 text-sm text-slate-200"
        >
          <option value="">All Statuses</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="ACTIVE">Active</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 overflow-x-auto">
          {loading ? (
            <div className="flex justify-center py-12 text-emerald-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">No advertiser accounts found.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-obsidian-700 text-slate-400 uppercase">
                  <th className="py-2 pr-3">Business & Sponsor ID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Avail / Res / Spent</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-obsidian-800">
                {items.map((adv) => (
                  <tr key={adv.id} className="hover:bg-obsidian-800/40">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-white">{adv.businessName}</p>
                      <p className="font-mono text-[11px] text-emerald-300">{adv.sponsorId || 'Unassigned'}</p>
                      <p className="text-[11px] text-slate-400">{adv.contactPerson} • {adv.mobile}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_STYLE[adv.status] || ''}`}>
                        {adv.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                      {rupees(adv.budgetBalancePaise)} / {rupees(adv.reservedBudgetPaise)} / {rupees(adv.spentBudgetPaise)}
                    </td>
                    <td className="py-3 text-right space-x-1 whitespace-nowrap">
                      <button onClick={() => openLedger(adv)} className="p-1.5 rounded bg-obsidian-800 hover:bg-obsidian-700 text-slate-200" title="Budget & Ledger">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {!isDemoAdmin && adv.status !== 'ACTIVE' && (
                        <button onClick={() => handleAction('approve', adv)} className="p-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300" title="Approve">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isDemoAdmin && adv.status === 'PENDING_APPROVAL' && (
                        <button onClick={() => handleAction('reject', adv)} className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300" title="Reject">
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isDemoAdmin && adv.status === 'ACTIVE' && (
                        <button onClick={() => handleAction('suspend', adv)} className="p-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300" title="Suspend">
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            {selected ? selected.businessName : 'Select an Advertiser'}
          </h2>
          {selected && (
            <>
              <p className="text-xs font-mono text-emerald-300">{selected.sponsorId || 'Sponsor ID pending approval'}</p>
              {!isDemoAdmin && selected.status === 'ACTIVE' && (
                <form onSubmit={handleFund} className="space-y-2 border-t border-obsidian-800 pt-3">
                  <p className="text-[11px] font-semibold text-amber-300">Synthetic UAT Funding Only (No Real Money)</p>
                  <input
                    type="number"
                    min={1}
                    value={fundAmountRupees}
                    onChange={(e) => setFundAmountRupees(e.target.value)}
                    placeholder="Amount (₹)"
                    className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={fundReason}
                    onChange={(e) => setFundReason(e.target.value)}
                    placeholder="Audit reason"
                    className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-1.5 text-xs text-white"
                  />
                  <button type="submit" className="w-full rounded bg-emerald-600 hover:bg-emerald-500 py-1.5 text-xs font-bold text-white">
                    Credit Synthetic Budget
                  </button>
                </form>
              )}
              <div className="space-y-2 border-t border-obsidian-800 pt-3 max-h-80 overflow-y-auto">
                <p className="text-[11px] font-semibold text-slate-400 uppercase">Recent Ledger</p>
                {ledger.length === 0 ? (
                  <p className="text-xs text-slate-500">No ledger entries yet.</p>
                ) : (
                  ledger.map((row) => (
                    <div key={row._id} className="rounded bg-obsidian-950 p-2 text-[11px] border border-obsidian-800">
                      <div className="flex justify-between font-mono">
                        <span className="text-slate-200">{row.entryType}</span>
                        <span className={row.amountPaise >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          {row.amountPaise >= 0 ? '+' : ''}{rupees(row.amountPaise)}
                        </span>
                      </div>
                      <p className="text-slate-400 truncate">{row.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Super Admin Offline-Commercial Task Review & Publish */}
      <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Pending Advertiser Tasks — Offline Commercial Review</h2>
            <p className="text-[11px] text-slate-400">
              Contact advertiser offline, confirm payment/arrangement, assign Reward Points (PTS), and publish to all eligible users ({eligibleUsers} active users).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 text-xs font-bold">{pendingTasks.length} Pending</span>
        </div>

        {pendingTasks.length === 0 ? (
          <p className="text-xs text-slate-400">No pending advertiser tasks awaiting review.</p>
        ) : (
          <div className="space-y-3">
            {pendingTasks.map((t) => (
              <div key={t.id} className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <p className="font-bold text-white text-sm">{t.title}</p>
                    <p className="text-[11px] text-slate-400">{t.businessName} • <span className="font-mono text-emerald-300">{t.sponsorId || 'No Sponsor ID'}</span> • {t.category}</p>
                    <p className="text-slate-300 mt-1">{t.description}</p>
                  </div>
                  {t.contactMobile && (
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard?.writeText(t.contactMobile); setMessage(`Copied contact: ${t.contactMobile}`); }}
                      className="px-2.5 py-1 rounded bg-obsidian-800 border border-obsidian-700 text-sky-300 font-mono text-[11px] hover:bg-obsidian-700"
                    >
                      Copy {t.contactMobile}
                    </button>
                  )}
                </div>

                {!isDemoAdmin && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-obsidian-800">
                    <input
                      type="number"
                      min={1}
                      placeholder="Reward Points (PTS)"
                      value={taskRewards[t.id] || ''}
                      onChange={(e) => setTaskRewards((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      className="w-40 rounded bg-obsidian-900 border border-obsidian-700 px-2.5 py-1.5 text-xs text-white"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(taskAuths[t.id])}
                        onChange={(e) => setTaskAuths((prev) => ({ ...prev, [t.id]: e.target.checked }))}
                        className="rounded border-obsidian-600"
                      />
                      Offline commercial arrangement confirmed
                    </label>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTaskReview(t, 'APPROVE')}
                        className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]"
                      >
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTaskReview(t, 'REJECT')}
                        className="px-3 py-1.5 rounded bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 font-bold text-[11px]"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
