import React, { useCallback, useEffect, useState } from 'react';
import { formatCurrencyFromMinorUnits } from '../utils/formatting';
import {
  Briefcase,
  LayoutDashboard,
  Layers,
  CheckSquare,
  Wallet,
  FileSpreadsheet,
  LogOut,
  Plus,
  Download,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { API_BASE } from '../services/api';

const TOKEN_KEY = 'adpayon_advertiser_token';
const rupees = (paise = 0) => formatCurrencyFromMinorUnits(paise, 'INR');

async function advFetch(path: string, opts: RequestInit = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  return json;
}

export const AdvertiserPortal: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [tab, setTab] = useState<'dashboard' | 'campaigns' | 'tasks' | 'reports'>('dashboard');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Auth form
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');

  // Portal data
  const [dashboard, setDashboard] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);

  // Forms
  const [campName, setCampName] = useState('');
  const [campBudgetRupees, setCampBudgetRupees] = useState('500');
  const [taskCampId, setTaskCampId] = useState('');
  const [taskType, setTaskType] = useState<'MANUAL_VERIFY' | 'ARTICLE_READ' | 'VIDEO_WATCH' | 'YOUTUBE_LEARNING' | 'APP_INSTALL'>('MANUAL_VERIFY');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskReward, setTaskReward] = useState('20');
  const [taskCap, setTaskCap] = useState('100');

  const loadPortal = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const dash = await advFetch('/advertiser/dashboard');
      setDashboard(dash.data);
      if (dash.data?.advertiser?.status === 'ACTIVE') {
        const [cRes, tRes, lRes, rRes] = await Promise.all([
          advFetch('/advertiser/campaigns'),
          advFetch('/advertiser/tasks'),
          advFetch('/advertiser/budget/ledger'),
          advFetch('/advertiser/reports/completions'),
        ]);
        const cItems = cRes.data?.items || [];
        setCampaigns(cItems);
        if (!taskCampId && cItems.length > 0) setTaskCampId(cItems[0]._id || cItems[0].id);
        setTasks(tRes.data?.items || []);
        setLedger(lRes.data?.items || []);
        setReports(rRes.data?.items || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load portal.');
      if (/invalid|expired/i.test(err?.message || '')) {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, [token, taskCampId]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const path = authMode === 'login' ? '/advertiser/auth/login' : '/advertiser/auth/register';
      const body =
        authMode === 'login'
          ? { mobile, password }
          : { businessName, contactPerson, mobile, email, password };
      const res = await advFetch(path, { method: 'POST', body: JSON.stringify(body) });
      localStorage.setItem(TOKEN_KEY, res.data.token);
      setToken(res.data.token);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await advFetch('/advertiser/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: campName,
          advertiserBudgetPaise: 0,
        }),
      });
      setCampName('');
      setMessage('Draft campaign created. Click "Submit for Approval" to send it to Super Admin.');
      await loadPortal();
    } catch (err: any) {
      setError(err?.message || 'Campaign creation failed.');
    }
  };

  const handleSubmitCampaign = async (campaignId: string, name: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await advFetch(`/advertiser/campaigns/${campaignId}/submit`, { method: 'POST' });
      setMessage(res.data?.message || `Campaign "${name}" submitted for Admin approval.`);
      await loadPortal();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit campaign for approval.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await advFetch('/advertiser/tasks', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: taskCampId,
          title: taskTitle,
          description: taskDesc,
          category: taskType,
        }),
      });
      setTaskTitle('');
      setTaskDesc('');
      setMessage(`Draft task ${res.data?.task?.taskCode} submitted. Super Admin will confirm the commercial arrangement, set Reward Points, and publish.`);
      await loadPortal();
    } catch (err: any) {
      setError(err?.message || 'Task creation failed.');
    }
  };

  const handleExportCsv = async () => {
    const t = localStorage.getItem(TOKEN_KEY);
    const res = await fetch(`${API_BASE}/advertiser/reports/completions/export`, {
      headers: t ? { Authorization: `Bearer ${t}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adpayon-completions-${dashboard?.advertiser?.sponsorId || 'report'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setDashboard(null);
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-obsidian-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-obsidian-700 bg-obsidian-900 p-6 space-y-5">
          <div className="text-center space-y-1">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-600/20 text-emerald-400 mb-1">
              <Briefcase className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold text-white">ADPAYON Advertiser Portal</h1>
            <p className="text-xs text-slate-400">Manage campaigns, tasks, budgets, and completion reports</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setAuthMode('login')} className={`py-2 rounded-lg text-xs font-bold border ${authMode === 'login' ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40' : 'bg-obsidian-950 text-slate-400 border-obsidian-700'}`}>Sign In</button>
            <button onClick={() => setAuthMode('register')} className={`py-2 rounded-lg text-xs font-bold border ${authMode === 'register' ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40' : 'bg-obsidian-950 text-slate-400 border-obsidian-700'}`}>Register</button>
          </div>

          {error && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}

          <form onSubmit={handleAuth} className="space-y-3">
            {authMode === 'register' && (
              <>
                <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business / Advertiser Name" className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white" />
                <input required value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} placeholder="Contact Person" className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Business Email (optional)" className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white" />
              </>
            )}
            <input required value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit Mobile Number" className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white" />
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white" />
            <button disabled={loading} type="submit" className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2.5 text-sm font-bold text-white flex justify-center items-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {authMode === 'login' ? 'Sign In' : 'Submit Registration'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const adv = dashboard?.advertiser;
  const metrics = dashboard?.metrics;

  return (
    <div className="min-h-screen bg-obsidian-950 text-slate-100">
      <header className="border-b border-obsidian-700 bg-obsidian-900 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center font-black text-white">A</div>
          <div>
            <p className="text-sm font-extrabold text-white">{adv?.businessName || 'Advertiser Portal'}</p>
            <p className="text-[11px] font-mono text-emerald-300">{adv?.sponsorId || `Status: ${adv?.status || 'Loading'}`}</p>
          </div>
        </div>
        <button onClick={logout} className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-obsidian-800 border border-obsidian-700">
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </header>

      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
        {adv && adv.status !== 'ACTIVE' && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-center gap-3 text-amber-200 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div>
              <p className="font-bold">Account Status: {adv.status}</p>
              <p className="text-xs text-amber-200/80">Your account must be approved by an ADPAYON Administrator and assigned a permanent Sponsor ID before creating campaigns or tasks.</p>
            </div>
          </div>
        )}

        {message && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">{message}</div>}
        {error && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">{error}</div>}

        <div className="flex flex-wrap gap-2">
          {[
            { key: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
            { key: 'campaigns', label: 'My Campaigns', icon: <Layers className="w-4 h-4" /> },
            { key: 'tasks', label: 'My Tasks', icon: <CheckSquare className="w-4 h-4" /> },
            { key: 'reports', label: 'Completion Reports', icon: <FileSpreadsheet className="w-4 h-4" /> },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key as any)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border ${
                tab === t.key
                  ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-obsidian-900 text-slate-300 border-obsidian-700'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {tab === 'dashboard' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Permanent Sponsor ID', value: adv?.sponsorId || 'Pending', tone: 'text-emerald-300 font-mono text-base' },
              { label: 'Total Campaigns', value: metrics?.totalCampaigns ?? 0, tone: 'text-white' },
              { label: 'Active Campaigns', value: metrics?.activeCampaigns ?? 0, tone: 'text-emerald-300' },
              { label: 'Pending Approvals', value: metrics?.draftCampaigns ?? 0, tone: 'text-amber-300' },
              { label: 'Published Tasks', value: metrics?.publishedTasks ?? 0, tone: 'text-sky-300' },
              { label: 'Total Participants', value: (metrics?.approvedCompletions ?? 0) + (metrics?.pendingCompletions ?? 0) + (metrics?.rejectedCompletions ?? 0), tone: 'text-white' },
              { label: 'Approved Completions', value: metrics?.approvedCompletions ?? 0, tone: 'text-emerald-300' },
              { label: 'Rejected Completions', value: metrics?.rejectedCompletions ?? 0, tone: 'text-rose-300' },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">{card.label}</p>
                <p className={`text-xl font-extrabold mt-1 ${card.tone}`}>{card.value}</p>
              </div>
            ))}
          </div>
        )}

        {tab === 'campaigns' && adv?.status === 'ACTIVE' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form onSubmit={handleCreateCampaign} className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3 h-fit">
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5"><Plus className="w-4 h-4 text-emerald-400" /> New Campaign</h2>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Campaign Name</label>
                <input required value={campName} onChange={(e) => setCampName(e.target.value)} placeholder="e.g. Festive Brand Awareness" className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white" />
              </div>
              <p className="text-[11px] text-slate-400">
                Your Sponsor ID (<span className="font-mono text-emerald-300">{adv.sponsorId}</span>) is linked automatically. No prepaid budget required.
              </p>
              <button type="submit" className="w-full rounded bg-emerald-600 hover:bg-emerald-500 py-2 text-xs font-bold text-white">Create Draft</button>
            </form>
            <div className="lg:col-span-2 rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-2">
              {campaigns.length === 0 ? <p className="text-sm text-slate-400">No campaigns yet.</p> : campaigns.map((c) => (
                <div key={c._id || c.id} className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-3 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div>
                    <p className="font-bold text-white">{c.name}</p>
                    <p className="font-mono text-[11px] text-emerald-300">{c.sponsorId}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right mr-2">
                      <span className="px-2 py-0.5 rounded bg-obsidian-800 text-slate-200 font-bold text-[10px]">{c.status}</span>
                      <p className="text-[10px] text-slate-400 mt-1">
                        {c.advertiserBudgetPaise > 0 ? `${rupees(c.advertiserBudgetPaise)} (Legacy)` : 'Offline Commercial'}
                      </p>
                    </div>
                    {c.status === 'DRAFT' && (
                      <button
                        type="button"
                        onClick={() => handleSubmitCampaign(c._id || c.id, c.name)}
                        className="px-2.5 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px]"
                      >
                        Submit for Approval
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setTaskCampId(c._id || c.id); setTab('tasks'); }}
                      className="px-2.5 py-1.5 rounded bg-obsidian-800 hover:bg-obsidian-700 border border-obsidian-700 text-emerald-300 font-bold text-[11px]"
                    >
                      + Add Task
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'tasks' && adv?.status === 'ACTIVE' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form onSubmit={handleCreateTask} className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3 h-fit">
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5"><Plus className="w-4 h-4 text-emerald-400" /> New Draft Task</h2>
              <select required value={taskCampId} onChange={(e) => setTaskCampId(e.target.value)} className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white">
                {campaigns.map((c) => <option key={c._id || c.id} value={c._id || c.id}>{c.name}</option>)}
              </select>
              <select value={taskType} onChange={(e) => setTaskType(e.target.value as any)} className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white">
                <option value="MANUAL_VERIFY">General / Feedback Task</option>
                <option value="ARTICLE_READ">Article Reading</option>
                <option value="VIDEO_WATCH">Brand Video</option>
                <option value="YOUTUBE_LEARNING">YouTube Video</option>
                <option value="APP_INSTALL">App Testing / Install</option>
              </select>
              <input required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Task Name" className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white" />
              <textarea
                required
                rows={2}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder={
                  taskType === 'ARTICLE_READ'
                    ? 'Article content or approved link'
                    : taskType === 'VIDEO_WATCH' || taskType === 'YOUTUBE_LEARNING'
                    ? 'Video URL or instructions'
                    : taskType === 'APP_INSTALL'
                    ? 'App link & testing instructions'
                    : 'Short task instructions'
                }
                className="w-full rounded bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white"
              />
              <p className="rounded-lg border border-obsidian-800 bg-obsidian-950 px-3 py-2 text-[11px] text-slate-300">
                Super Admin will contact you to confirm the offline commercial arrangement, decide Reward Points, and publish this task to all eligible users.
              </p>
              <button type="submit" disabled={!taskCampId} className="w-full rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2 text-xs font-bold text-white">Submit Task for Approval</button>
            </form>
            <div className="lg:col-span-2 rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-2">
              {tasks.length === 0 ? <p className="text-sm text-slate-400">No tasks yet.</p> : tasks.map((t) => (
                <div key={t.id} className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-3 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-white">{t.title}</p>
                    <p className="font-mono text-[11px] text-emerald-300">{t.taskCode} • {t.campaignName}</p>
                  </div>
                  <div className="text-right">
                    <span className="px-2 py-0.5 rounded bg-obsidian-800 text-slate-200 font-bold text-[10px]">{t.status}</span>
                    <p className="text-slate-400 mt-1">
                      {t.status === 'DRAFT' ? 'Pending Admin review' : `${t.completionsCount || 0} participants`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="text-sm font-bold text-white">Task Completion Report (Customer PII Masked)</h2>
              <button onClick={handleExportCsv} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-obsidian-800 border border-obsidian-700 text-slate-200 hover:bg-obsidian-700">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>
            {reports.length === 0 ? <p className="text-sm text-slate-400">No completions yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead><tr className="border-b border-obsidian-700 text-slate-400">
                    <th className="py-2 pr-3">Task ID</th><th className="py-2 pr-3">Campaign</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Reward Pts</th>
                  </tr></thead>
                  <tbody className="divide-y divide-obsidian-800">
                    {reports.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 font-mono text-emerald-300">{r.taskCode}</td>
                        <td className="py-2 pr-3 text-slate-200">{r.campaignName}</td>
                        <td className="py-2 pr-3">{r.status}</td>
                        <td className="py-2 pr-3">{r.rewardPoints}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
