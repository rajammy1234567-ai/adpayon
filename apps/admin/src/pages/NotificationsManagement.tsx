import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Send,
  Clock,
  XCircle,
  RotateCcw,
  RefreshCw,
  Users,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Eye,
  Lock,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const STATUS_BADGES: Record<string, string> = {
  DRAFT: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
  SCHEDULED: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  PROCESSING: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  COMPLETED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  PARTIAL_FAILURE: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  FAILED: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  CANCELLED: 'bg-slate-600/20 text-slate-400 border-slate-600/30',
};

const ALLOWLISTED_SCREENS = [
  'Notifications',
  'Earn',
  'Wallet',
  'Team',
  'MyRank',
  'VideoWall',
  'NewsTasks',
  'ReferralInvite',
];

function formatIST(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationsManagement: React.FC = () => {
  const { admin } = useAuth();
  const isDemoAdmin = Boolean(admin?.isDemoAdmin);

  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('ADMIN_ANNOUNCEMENT');
  const [audienceType, setAudienceType] = useState('ALL_ELIGIBLE');
  const [activeWithinDays, setActiveWithinDays] = useState(30);
  const [rankCodesText, setRankCodesText] = useState('');
  const [deepLinkScreen, setDeepLinkScreen] = useState('Notifications');
  const [mode, setMode] = useState<'DRAFT' | 'SEND_NOW' | 'SCHEDULE'>('SEND_NOW');
  const [scheduledForLocal, setScheduledForLocal] = useState('');
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, listRes] = await Promise.all([
        api.getPushProviderStatus(),
        api.listAdminNotifications({
          status: statusFilter || undefined,
          type: typeFilter || undefined,
          limit: 30,
        }),
      ]);
      setProviderStatus(statusRes.data);
      setItems(listRes.data?.items || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const buildAudienceFilter = () => {
    const filter: any = {};
    if (audienceType === 'ACTIVE_USERS') filter.activeWithinDays = Number(activeWithinDays) || 30;
    if (audienceType === 'RANK_GROUP') {
      filter.rankCodes = rankCodesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return filter;
  };

  const handlePreviewAudience = async () => {
    setError(null);
    try {
      const res = await api.previewNotificationAudience({
        audienceType,
        audienceFilter: buildAudienceFilter(),
      });
      setPreviewCount(res.data?.audienceCount ?? 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to preview audience.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoAdmin) return;
    setSubmitting(true);
    setMessage(null);
    setError(null);

    try {
      const payload: any = {
        title,
        body,
        type,
        audienceType,
        audienceFilter: buildAudienceFilter(),
        deepLink: { screen: deepLinkScreen },
        mode,
      };
      if (mode === 'SCHEDULE' && scheduledForLocal) {
        payload.scheduledFor = new Date(scheduledForLocal).toISOString();
      }
      const res = await api.createAdminNotification(payload);
      setMessage(
        `Notification "${res.data?.title}" saved as ${res.data?.status} (audience: ${res.data?.audienceCount}).`
      );
      setTitle('');
      setBody('');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create notification.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    setError(null);
    try {
      await api.cancelAdminNotification(id);
      setMessage('Notification cancelled.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Unable to cancel notification.');
    }
  };

  const handleRetry = async (id: string) => {
    setError(null);
    try {
      await api.retryAdminNotification(id);
      setMessage('Notification queued for safe retry.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Unable to retry notification.');
    }
  };

  const handleInspect = async (id: string) => {
    setError(null);
    try {
      const res = await api.getAdminNotificationDetails(id);
      setSelectedDetail(res.data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load details.');
    }
  };

  const handleProcessDue = async () => {
    setError(null);
    try {
      const res = await api.processDueNotifications();
      const processedCount = res.data?.processed?.length || 0;
      setMessage(`Worker tick completed: processed ${processedCount} campaign(s).`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Worker tick failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-emerald-400" />
            Notifications & Push Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Create, schedule, target, and track in-app & push notifications (display timezone: Asia/Kolkata).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDemoAdmin && (
            <button
              onClick={handleProcessDue}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30"
            >
              <RefreshCw className="w-4 h-4" />
              Process Due Jobs
            </button>
          )}
          <button
            onClick={loadAll}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-obsidian-800 text-slate-200 border border-obsidian-700 hover:bg-obsidian-700"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Provider Diagnostics Banner */}
      {providerStatus && (
        <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {providerStatus.isEnabled ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            )}
            <div>
              <p className="text-sm font-semibold text-white">
                Push Provider: <span className="font-mono text-emerald-300">{providerStatus.activeProvider}</span>
              </p>
              <p className="text-xs text-slate-400">
                {providerStatus.isEnabled
                  ? 'Provider enabled. Provider acceptance does not guarantee physical device display.'
                  : 'Native push is explicitly disabled until FCM v1 credentials are configured. In-app notifications remain active.'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-obsidian-800 border border-obsidian-700 text-slate-300">
            Worker: {providerStatus.workerEnabled ? 'ON' : 'OFF'} ({Math.round((providerStatus.workerIntervalMs || 15000) / 1000)}s)
          </span>
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Composer */}
        <div className="xl:col-span-1 rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Create Notification</h2>
            {isDemoAdmin && (
              <span className="flex items-center gap-1 text-[11px] text-amber-300">
                <Lock className="w-3.5 h-3.5" /> Read-only
              </span>
            )}
          </div>

          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Title</label>
              <input
                required
                maxLength={120}
                disabled={isDemoAdmin}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. New High-Reward Task Available"
                className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Message</label>
              <textarea
                required
                rows={3}
                maxLength={500}
                disabled={isDemoAdmin}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write a concise, clear message…"
                className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Type</label>
                <select
                  value={type}
                  disabled={isDemoAdmin}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-2.5 py-2 text-xs text-white"
                >
                  <option value="ADMIN_ANNOUNCEMENT">Announcement</option>
                  <option value="TASK_PUBLISHED">Task Published</option>
                  <option value="WALLET_CREDIT">Wallet Update</option>
                  <option value="RANK_UPGRADED">Rank Update</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Destination</label>
                <select
                  value={deepLinkScreen}
                  disabled={isDemoAdmin}
                  onChange={(e) => setDeepLinkScreen(e.target.value)}
                  className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-2.5 py-2 text-xs text-white"
                >
                  {ALLOWLISTED_SCREENS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Audience</label>
              <div className="flex gap-2">
                <select
                  value={audienceType}
                  disabled={isDemoAdmin}
                  onChange={(e) => {
                    setAudienceType(e.target.value);
                    setPreviewCount(null);
                  }}
                  className="flex-1 rounded-lg bg-obsidian-950 border border-obsidian-700 px-2.5 py-2 text-xs text-white"
                >
                  <option value="ALL_ELIGIBLE">All Eligible Users</option>
                  <option value="ACTIVE_USERS">Active Users</option>
                  <option value="RANK_GROUP">Rank Group</option>
                  <option value="TASK_ELIGIBLE">Task Eligible</option>
                </select>
                {!isDemoAdmin && (
                  <button
                    type="button"
                    onClick={handlePreviewAudience}
                    className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-obsidian-800 border border-obsidian-700 text-slate-200 hover:bg-obsidian-700 flex items-center gap-1"
                  >
                    <Users className="w-3.5 h-3.5" /> Count
                  </button>
                )}
              </div>
              {previewCount !== null && (
                <p className="text-xs text-emerald-300 mt-1">Estimated audience: {previewCount} user(s)</p>
              )}
            </div>

            {audienceType === 'ACTIVE_USERS' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Active within (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={activeWithinDays}
                  onChange={(e) => setActiveWithinDays(Number(e.target.value))}
                  className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            {audienceType === 'RANK_GROUP' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Rank Codes (comma-separated)</label>
                <input
                  value={rankCodesText}
                  onChange={(e) => setRankCodesText(e.target.value)}
                  placeholder="STAR, SILVER, GOLD"
                  className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Delivery Mode</label>
              <div className="grid grid-cols-3 gap-2">
                {(['DRAFT', 'SEND_NOW', 'SCHEDULE'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={isDemoAdmin}
                    onClick={() => setMode(m)}
                    className={`py-2 rounded-lg text-[11px] font-bold border ${
                      mode === m
                        ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-obsidian-950 text-slate-400 border-obsidian-700'
                    }`}
                  >
                    {m === 'SEND_NOW' ? 'Send Now' : m === 'SCHEDULE' ? 'Schedule' : 'Draft'}
                  </button>
                ))}
              </div>
            </div>

            {mode === 'SCHEDULE' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Schedule Date/Time (local)
                </label>
                <input
                  required
                  type="datetime-local"
                  disabled={isDemoAdmin}
                  value={scheduledForLocal}
                  onChange={(e) => setScheduledForLocal(e.target.value)}
                  className="w-full rounded-lg bg-obsidian-950 border border-obsidian-700 px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            {/* Live Preview */}
            {(title || body) && (
              <div className="rounded-lg border border-obsidian-700 bg-obsidian-950 p-3 space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Mobile Preview</p>
                <p className="text-xs font-bold text-white">{title || 'Notification Title'}</p>
                <p className="text-[11px] text-slate-300">{body || 'Notification message preview…'}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isDemoAdmin || submitting}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-bold text-white"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'SCHEDULE' ? <Clock className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              {mode === 'DRAFT' ? 'Save Draft' : mode === 'SCHEDULE' ? 'Schedule Notification' : 'Queue & Send Now'}
            </button>
          </form>
        </div>

        {/* History Table */}
        <div className="xl:col-span-2 rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white">Notification History</h2>
            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg bg-obsidian-950 border border-obsidian-700 px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="">All Statuses</option>
                {Object.keys(STATUS_BADGES).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg bg-obsidian-950 border border-obsidian-700 px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="">All Types</option>
                <option value="ADMIN_ANNOUNCEMENT">Announcement</option>
                <option value="TASK_PUBLISHED">Task Published</option>
                <option value="TASK_APPROVED">Task Approved</option>
                <option value="TASK_REJECTED">Task Rejected</option>
                <option value="WALLET_CREDIT">Wallet Credit</option>
                <option value="REFERRAL_JOINED">Referral Joined</option>
                <option value="RANK_UPGRADED">Rank Upgraded</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 text-emerald-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No notifications found for the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-obsidian-700 text-slate-400 uppercase">
                    <th className="py-2 pr-3">Title & Type</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Audience / In-App / Push</th>
                    <th className="py-2 pr-3">Scheduled (IST)</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-obsidian-800">
                  {items.map((c) => (
                    <tr key={c.id} className="hover:bg-obsidian-800/50">
                      <td className="py-3 pr-3 max-w-[220px]">
                        <p className="font-semibold text-white truncate">{c.title}</p>
                        <p className="text-[11px] text-slate-400">{c.type}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${
                            STATUS_BADGES[c.status] || STATUS_BADGES.DRAFT
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-slate-300 font-mono text-[11px]">
                        {c.metrics?.audienceCount ?? 0} / {c.metrics?.inAppCreated ?? 0} /{' '}
                        {c.metrics?.pushAccepted ?? 0}
                        {(c.metrics?.pushFailed ?? 0) > 0 && (
                          <span className="text-rose-400 ml-1">({c.metrics.pushFailed} err)</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-slate-400 whitespace-nowrap">
                        {formatIST(c.scheduledFor)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => handleInspect(c.id)}
                          className="p-1.5 rounded bg-obsidian-800 hover:bg-obsidian-700 text-slate-200"
                          title="Inspect details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {!isDemoAdmin && ['DRAFT', 'SCHEDULED', 'PROCESSING'].includes(c.status) && (
                          <button
                            onClick={() => handleCancel(c.id)}
                            className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300"
                            title="Cancel"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!isDemoAdmin && ['FAILED', 'PARTIAL_FAILURE'].includes(c.status) && (
                          <button
                            onClick={() => handleRetry(c.id)}
                            className="p-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300"
                            title="Retry"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedDetail && (
            <div className="mt-4 rounded-lg border border-obsidian-700 bg-obsidian-950 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Detail: {selectedDetail.campaign?.title}
                </h3>
                <button
                  onClick={() => setSelectedDetail(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <p className="text-xs text-slate-300">{selectedDetail.campaign?.body}</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 text-[11px]">
                <div className="rounded bg-obsidian-900 p-2">
                  <div className="text-slate-400">Audience</div>
                  <div className="font-bold text-white">{selectedDetail.campaign?.metrics?.audienceCount ?? 0}</div>
                </div>
                <div className="rounded bg-obsidian-900 p-2">
                  <div className="text-slate-400">In-App</div>
                  <div className="font-bold text-emerald-300">{selectedDetail.campaign?.metrics?.inAppCreated ?? 0}</div>
                </div>
                <div className="rounded bg-obsidian-900 p-2">
                  <div className="text-slate-400">Provider Accepted</div>
                  <div className="font-bold text-sky-300">{selectedDetail.campaign?.metrics?.pushAccepted ?? 0}</div>
                </div>
                <div className="rounded bg-obsidian-900 p-2">
                  <div className="text-slate-400">Failed</div>
                  <div className="font-bold text-rose-300">{selectedDetail.campaign?.metrics?.pushFailed ?? 0}</div>
                </div>
                <div className="rounded bg-obsidian-900 p-2">
                  <div className="text-slate-400">Read (In-App)</div>
                  <div className="font-bold text-purple-300">{selectedDetail.campaign?.metrics?.readCount ?? 0}</div>
                </div>
              </div>
              {selectedDetail.sampleFailures?.length > 0 && (
                <div className="pt-2">
                  <p className="text-[11px] font-semibold text-rose-300 mb-1">Recent Failure Reasons</p>
                  <ul className="space-y-1 text-[11px] text-slate-400 font-mono">
                    {selectedDetail.sampleFailures.slice(0, 5).map((f: any, idx: number) => (
                      <li key={idx}>
                        [{f.errorCode || f.status}] {f.errorMessage || '—'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
