import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  ShieldAlert,
  Save,
  Search,
  RotateCcw,
  CheckCircle2,
  Loader2,
  GitBranch,
  History,
  Settings,
} from 'lucide-react';
import { api } from '../services/api';

type AdminTab = 'POLICY' | 'USERS' | 'LEDGER' | 'AUDIT';

export const ReferralManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AdminTab>('POLICY');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [policy, setPolicy] = useState<any>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [selectedNetwork, setSelectedNetwork] = useState<any>(null);
  const [expandedLevel, setExpandedLevel] = useState<number | null>(1);

  const [ledgerStatus, setLedgerStatus] = useState('ALL');
  const [ledger, setLedger] = useState<any[]>([]);
  const [auditData, setAuditData] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, polRes, usrRes, ledRes, audRes] = await Promise.all([
        api.getReferralOverview(),
        api.getReferralPolicy(),
        api.searchReferralUsers('', 1),
        api.getReferralLedger('ALL', 1),
        api.getReferralAudit(),
      ]);
      setOverview(ovRes.data);
      setPolicy(polRes.data);
      setUsers(usrRes.data?.items || []);
      setLedger(ledRes.data?.items || []);
      setAuditData(audRes.data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load referral management data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSavePolicy = async () => {
    if (!policy) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.updateReferralPolicy({
        referralSystemEnabled: policy.referralSystemEnabled,
        rewardsEnabled: policy.rewardsEnabled,
        maxLevels: policy.maxLevels,
        levels: policy.levels,
        eligibility: policy.eligibility,
      });
      setPolicy(res.data);
      setMessage('Referral policy saved and audited.');
      const ov = await api.getReferralOverview();
      setOverview(ov.data);
    } catch (err: any) {
      setError(err?.message || 'Failed to update policy');
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.searchReferralUsers(searchQuery, 1);
      setUsers(res.data?.items || []);
    } catch (err: any) {
      setError(err?.message || 'Search failed');
    }
  };

  const handleInspectUser = async (userId: string) => {
    setError(null);
    try {
      const res = await api.getUserReferralNetwork(userId);
      setSelectedNetwork(res.data);
      setExpandedLevel(1);
    } catch (err: any) {
      setError(err?.message || 'Failed to load user network');
    }
  };

  const handleReverseEntry = async (entryId: string) => {
    const reason = window.prompt('Enter audit reason for reversing this referral reward:');
    if (!reason || reason.trim().length < 3) return;
    try {
      await api.reverseReferralReward(entryId, reason.trim());
      setMessage('Referral reward reversed with compensating audit entry.');
      const [ledRes, ovRes] = await Promise.all([
        api.getReferralLedger(ledgerStatus, 1),
        api.getReferralOverview(),
      ]);
      setLedger(ledRes.data?.items || []);
      setOverview(ovRes.data);
    } catch (err: any) {
      setError(err?.message || 'Reversal failed');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Loading 8-Level Referral Management...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white">8-Level Referral Management</h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure referral system controls, 8-level Points policies, inspect hierarchies (read-only sponsor), and audit rewards.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {/* Overview Stats */}
      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
            <div className="text-xs text-slate-400">Total Users</div>
            <div className="text-xl font-bold text-white mt-1">{overview.totalUsers}</div>
          </div>
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
            <div className="text-xs text-slate-400">With Sponsor</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{overview.sponsoredUsers}</div>
          </div>
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
            <div className="text-xs text-slate-400">Active Referrers</div>
            <div className="text-xl font-bold text-violet-400 mt-1">{overview.activeReferrers}</div>
          </div>
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
            <div className="text-xs text-slate-400">Distributed Points</div>
            <div className="text-xl font-bold text-amber-400 mt-1">{overview.totalConfirmedPoints}</div>
          </div>
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
            <div className="text-xs text-slate-400">Reversed Points</div>
            <div className="text-xl font-bold text-rose-400 mt-1">{overview.totalReversedPoints}</div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-obsidian-800 pb-3">
        {[
          { id: 'POLICY', label: 'Controls & 8-Level Policy', icon: Settings },
          { id: 'USERS', label: 'User & Network Inspector', icon: GitBranch },
          { id: 'LEDGER', label: 'Reward Ledger', icon: History },
          { id: 'AUDIT', label: 'Suspicious & Integrity Audit', icon: ShieldAlert },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as AdminTab)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'bg-obsidian-900 text-slate-400 hover:text-white border border-obsidian-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: POLICY */}
      {activeTab === 'POLICY' && policy && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-white">Referral Network Tracking</div>
                <div className="text-xs text-slate-400">Enable referral code validation &amp; team hierarchy tracking.</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(policy.referralSystemEnabled)}
                onChange={(e) => setPolicy({ ...policy, referralSystemEnabled: e.target.checked })}
                className="w-5 h-5 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-white">Referral Reward Distribution</div>
                <div className="text-xs text-slate-400">Keep OFF until owner approves reward structure &amp; limits.</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(policy.rewardsEnabled)}
                onChange={(e) => setPolicy({ ...policy, rewardsEnabled: e.target.checked })}
                className="w-5 h-5 accent-amber-500"
              />
            </label>
          </div>

          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">8-Level Promotional Points Configuration</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-obsidian-800">
                  <tr>
                    <th className="py-2 pr-4">Level</th>
                    <th className="py-2 pr-4">Enabled</th>
                    <th className="py-2 pr-4">Percentage (%)</th>
                    <th className="py-2">Fixed Points (overrides % if &gt; 0)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-obsidian-800">
                  {(policy.levels || []).map((lvl: any, idx: number) => (
                    <tr key={lvl.level}>
                      <td className="py-2.5 pr-4 font-bold text-white">Level {lvl.level}</td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="checkbox"
                          checked={Boolean(lvl.enabled)}
                          onChange={(e) => {
                            const next = [...policy.levels];
                            next[idx] = { ...lvl, enabled: e.target.checked };
                            setPolicy({ ...policy, levels: next });
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={lvl.percentage}
                          onChange={(e) => {
                            const next = [...policy.levels];
                            next[idx] = { ...lvl, percentage: Number(e.target.value) || 0 };
                            setPolicy({ ...policy, levels: next });
                          }}
                          className="w-24 rounded-lg border border-obsidian-700 bg-obsidian-950 px-2.5 py-1 text-white"
                        />
                      </td>
                      <td className="py-2.5">
                        <input
                          type="number"
                          min={0}
                          value={lvl.fixedPoints}
                          onChange={(e) => {
                            const next = [...policy.levels];
                            next[idx] = { ...lvl, fixedPoints: Number(e.target.value) || 0 };
                            setPolicy({ ...policy, levels: next });
                          }}
                          className="w-28 rounded-lg border border-obsidian-700 bg-obsidian-950 px-2.5 py-1 text-white"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-obsidian-800">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Min Activity Points</label>
                <input
                  type="number"
                  min={0}
                  value={policy.eligibility?.minActivityPoints ?? 1}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      eligibility: { ...policy.eligibility, minActivityPoints: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Daily Max Points / Earner</label>
                <input
                  type="number"
                  min={0}
                  value={policy.eligibility?.dailyMaxPointsPerEarner ?? 500}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      eligibility: { ...policy.eligibility, dailyMaxPointsPerEarner: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Monthly Max Points / Earner</label>
                <input
                  type="number"
                  min={0}
                  value={policy.eligibility?.monthlyMaxPointsPerEarner ?? 5000}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      eligibility: { ...policy.eligibility, monthlyMaxPointsPerEarner: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            <button
              onClick={handleSavePolicy}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Referral Policy
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: USERS & NETWORK */}
      {activeTab === 'USERS' && (
        <div className="space-y-4">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              placeholder="Search by user name, mobile, email, or referral code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 rounded-xl border border-obsidian-700 bg-obsidian-900 px-4 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
            >
              <Search className="w-4 h-4" />
              Search
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-400">Users ({users.length})</h3>
              <div className="divide-y divide-obsidian-800 max-h-96 overflow-y-auto">
                {users.map((u) => (
                  <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {u.name} <span className="text-amber-400 font-mono">({u.referralCode})</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Sponsor: {u.sponsor ? `${u.sponsor.name} (${u.sponsor.referralCode})` : 'None (Root)'} • Directs: {u.directReferralsCount} • Downline: {u.totalDownlineCount}
                      </div>
                    </div>
                    <button
                      onClick={() => handleInspectUser(u.id)}
                      className="px-3 py-1 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-[11px] font-semibold text-emerald-400"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-400">Level 1–8 Downline Inspector (Sponsor Immutable)</h3>
              {!selectedNetwork ? (
                <p className="text-xs text-slate-500">Select a user on the left to inspect their permanent sponsor and 8-level downline.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-lg bg-obsidian-950 border border-obsidian-800">
                    <div className="font-bold text-white">{selectedNetwork.user.name} ({selectedNetwork.user.referralCode})</div>
                    <div className="text-slate-400 mt-1">
                      Permanent Sponsor:{' '}
                      {selectedNetwork.sponsor
                        ? `${selectedNetwork.sponsor.name} (${selectedNetwork.sponsor.referralCode})`
                        : 'None (Root)'}
                    </div>
                    <div className="text-slate-400 mt-1">
                      Directs: {selectedNetwork.user.directReferralsCount ?? 0} • Total Downline:{' '}
                      {selectedNetwork.user.totalDownlineCount ??
                        (selectedNetwork.levels || []).reduce((sum: number, l: any) => sum + (l.totalCount || 0), 0)}
                    </div>
                  </div>
                  <div className="space-y-1.5 max-h-96 overflow-y-auto">
                    {(selectedNetwork.levels || []).map((lvl: any) => {
                      const isExpanded = expandedLevel === lvl.level;
                      const members = lvl.members || [];
                      return (
                        <div key={lvl.level} className="rounded-lg bg-obsidian-950 border border-obsidian-800 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setExpandedLevel(isExpanded ? null : lvl.level)}
                            className="w-full flex items-center justify-between p-2.5 text-left hover:bg-obsidian-900/70 transition"
                          >
                            <span className="font-semibold text-white">Level {lvl.level}</span>
                            <span className="text-slate-400">
                              {lvl.totalCount} total ({lvl.activeCount} active) {isExpanded ? '▾' : '▸'}
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="border-t border-obsidian-800 divide-y divide-obsidian-800/70">
                              {members.length === 0 ? (
                                <p className="p-2.5 text-[11px] text-slate-500">No members at Level {lvl.level}.</p>
                              ) : (
                                members.map((m: any) => (
                                  <div key={m.id} className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                                    <div className="min-w-0">
                                      <div className="font-semibold text-white truncate">
                                        {m.name} <span className="font-mono text-slate-400">({m.referralCode})</span>
                                      </div>
                                      <div className="text-slate-400">
                                        {m.mobileMasked} • {m.rankLabel || 'Unranked'} • Direct: {m.directReferralsCount || 0} • Team: {m.totalDownlineCount || 0}
                                      </div>
                                    </div>
                                    <span className={`px-1.5 py-0.5 rounded font-semibold ${m.status === 'ACTIVE' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                                      {m.status}
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LEDGER */}
      {activeTab === 'LEDGER' && (
        <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-400">Referral Points Ledger</h3>
            <select
              value={ledgerStatus}
              onChange={async (e) => {
                setLedgerStatus(e.target.value);
                const res = await api.getReferralLedger(e.target.value, 1);
                setLedger(res.data?.items || []);
              }}
              className="rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1 text-xs text-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="REVERSED">Reversed</option>
            </select>
          </div>
          {ledger.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No referral reward ledger entries yet.</p>
          ) : (
            <div className="divide-y divide-obsidian-800">
              {ledger.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                  <div>
                    <div className="font-bold text-white">
                      {item.user?.name || 'User'} ({item.user?.referralCode || '—'}) • Level {item.level}
                    </div>
                    <div className="text-slate-400">{item.notes}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-amber-400">+{item.points} Pts ({item.status})</span>
                    {item.status === 'CONFIRMED' && (
                      <button
                        onClick={() => handleReverseEntry(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300 hover:bg-rose-900/60"
                      >
                        <RotateCcw className="w-3 h-3" /> Reverse
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT */}
      {activeTab === 'AUDIT' && auditData && (
        <div className="space-y-4">
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-400">
              Network Integrity Audit (Scanned {auditData.integrity?.totalUsersScanned || 0} users)
            </h3>
            {(!auditData.integrity?.issues || auditData.integrity.issues.length === 0) ? (
              <p className="text-xs text-emerald-400">Zero structural integrity issues detected.</p>
            ) : (
              auditData.integrity.issues.map((iss: any, idx: number) => (
                <div key={idx} className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-200">
                  <strong>{iss.issueType}</strong> — {iss.referralCode}: {iss.details}
                </div>
              ))
            )}
          </div>
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-400">Recent Policy &amp; Reversal Audit Logs</h3>
            {(!auditData.recentAuditLogs || auditData.recentAuditLogs.length === 0) ? (
              <p className="text-xs text-slate-500">No referral admin audit events yet.</p>
            ) : (
              auditData.recentAuditLogs.map((log: any) => (
                <div key={log._id} className="text-xs text-slate-300 border-b border-obsidian-800 pb-2">
                  <span className="font-bold text-white">{log.action}</span> — {new Date(log.createdAt).toLocaleString()}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
