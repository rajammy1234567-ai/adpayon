import React, { useCallback, useEffect, useState } from 'react';
import { formatCurrencyFromMinorUnits } from '../utils/formatting';
import {
  Smartphone,
  Search,
  RefreshCw,
  CheckCircle2,
  RotateCcw,
  AlertTriangle,
  Loader2,
  Lock,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const STATUS_STYLE: Record<string, string> = {
  SUCCESS: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  PENDING: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  SUBMITTING: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  POINTS_RESERVED: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  FAILED: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  REFUNDED: 'bg-slate-600/20 text-slate-300 border-slate-500/30',
  RECONCILIATION_REQUIRED: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
};

const rupees = (paise = 0) => formatCurrencyFromMinorUnits(paise, 'INR');

export const RechargeManagement: React.FC = () => {
  const { admin } = useAuth();
  const isDemoAdmin = Boolean(admin?.isDemoAdmin);

  const [provider, setProvider] = useState<any>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listAdminRecharges({
        search: search || undefined,
        status: statusFilter || undefined,
      });
      setProvider(res.data?.provider);
      setCounts(res.data?.counts || {});
      setItems(res.data?.items || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load recharge transactions.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReconcile = async (id: string, action: 'MARK_SUCCESS' | 'REFUND' | 'CHECK_STATUS') => {
    setError(null);
    setMessage(null);
    try {
      await api.reconcileAdminRecharge(id, {
        action,
        notes: `Admin manual reconciliation: ${action}`,
      });
      setMessage(`Reconciliation action (${action}) completed.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Reconciliation failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Smartphone className="w-6 h-6 text-emerald-400" />
            Mobile Recharge Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor transactions, reservations, refunds, and reconciliation queue (masked customer mobile numbers).
          </p>
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-obsidian-800 text-slate-200 border border-obsidian-700"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {provider && (
        <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {provider.isEnabled && !provider.isSynthetic ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            )}
            <div>
              <p className="text-sm font-semibold text-white">
                Provider: <span className="font-mono text-emerald-300">{provider.activeProvider}</span>
                {provider.isSynthetic && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">SANDBOX MOCK</span>}
              </p>
              <p className="text-xs text-slate-400">
                {provider.isEnabled
                  ? provider.isSynthetic
                    ? 'Deterministic sandbox mock provider active. Real mobile recharges remain disabled.'
                    : 'Live recharge provider active.'
                  : 'Production recharge provider is explicitly disabled until commercially selected and configured.'}
              </p>
            </div>
          </div>
          {isDemoAdmin && (
            <span className="flex items-center gap-1 text-xs text-amber-300">
              <Lock className="w-3.5 h-3.5" /> Read-only
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Success', value: counts.SUCCESS || 0, tone: 'text-emerald-300' },
          { label: 'Pending', value: (counts.PENDING || 0) + (counts.SUBMITTING || 0), tone: 'text-sky-300' },
          { label: 'Failed', value: counts.FAILED || 0, tone: 'text-rose-300' },
          { label: 'Refunded', value: counts.REFUNDED || 0, tone: 'text-slate-300' },
          { label: 'Needs Reconcile', value: counts.RECONCILIATION_REQUIRED || 0, tone: 'text-amber-300' },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-3">
            <p className="text-[11px] uppercase text-slate-400">{c.label}</p>
            <p className={`text-xl font-extrabold ${c.tone}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {message && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">{message}</div>}
      {error && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">{error}</div>}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by RCH-..."
            className="w-full rounded-lg bg-obsidian-900 border border-obsidian-700 pl-9 pr-3 py-2 text-sm text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg bg-obsidian-900 border border-obsidian-700 px-3 py-2 text-sm text-slate-200"
        >
          <option value="">All Statuses</option>
          {Object.keys(STATUS_STYLE).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 overflow-x-auto">
        {loading ? (
          <div className="flex justify-center py-12 text-emerald-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">No recharge transactions found.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-obsidian-700 text-slate-400 uppercase">
                <th className="py-2 pr-3">Recharge ID / Mobile</th>
                <th className="py-2 pr-3">Operator / Plan</th>
                <th className="py-2 pr-3">Amount / Points</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Reconcile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-obsidian-800">
              {items.map((tx) => (
                <tr key={tx.id} className="hover:bg-obsidian-800/40">
                  <td className="py-3 pr-3">
                    <p className="font-mono font-bold text-emerald-300">{tx.rechargeCode}</p>
                    <p className="text-[11px] text-slate-400">{tx.mobileMasked}</p>
                  </td>
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-white">{tx.operatorCode}</p>
                    <p className="text-[11px] text-slate-400">{tx.planTitle}</p>
                  </td>
                  <td className="py-3 pr-3 font-mono text-[11px]">
                    <p className="text-white">{rupees(tx.amountPaise)}</p>
                    <p className="text-slate-400">{tx.pointsRequired} pts</p>
                  </td>
                  <td className="py-3 pr-3">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_STYLE[tx.status] || ''}`}>
                      {tx.status}
                    </span>
                    {tx.failureReason && <p className="text-[10px] text-rose-300 mt-1 max-w-[180px] truncate">{tx.failureReason}</p>}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-1">
                    {!isDemoAdmin && ['PENDING', 'RECONCILIATION_REQUIRED'].includes(tx.status) && (
                      <>
                        <button onClick={() => handleReconcile(tx.id, 'CHECK_STATUS')} className="p-1.5 rounded bg-obsidian-800 hover:bg-obsidian-700 text-slate-200" title="Query provider status">
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleReconcile(tx.id, 'MARK_SUCCESS')} className="p-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300" title="Confirm success">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleReconcile(tx.id, 'REFUND')} className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300" title="Refund points">
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
