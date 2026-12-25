import React, { useCallback, useEffect, useState } from 'react';
import {
  Share2,
  Plus,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  Pencil,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  X,
  Eye,
  History,
  Search,
  FileText,
} from 'lucide-react';
import { api } from '../services/api';

const PLATFORMS = ['YOUTUBE', 'INSTAGRAM', 'FACEBOOK', 'TWITTER_X', 'TELEGRAM', 'WHATSAPP', 'OTHER'] as const;
const ACTIONS = ['FOLLOW', 'LIKE', 'SHARE', 'COMMENT', 'SUBSCRIBE', 'POST_STORY', 'VIDEO_REEL', 'CUSTOM'] as const;
const STATUS_FILTERS = ['PENDING', 'RESUBMISSION_REQUESTED', 'APPROVED', 'REJECTED', 'ALL'] as const;

export const SocialMediaManagement: React.FC = () => {
  const [tab, setTab] = useState<'TASKS' | 'SUBMISSIONS' | 'AUDIT'>('SUBMISSIONS');
  const [tasks, setTasks] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [subFilter, setSubFilter] = useState<string>('PENDING');
  const [platformFilter, setPlatformFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Authenticated full-screen zoomable screenshot viewer
  const [previewSub, setPreviewSub] = useState<any | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [zoom, setZoom] = useState(1);

  // Review history modal
  const [historySub, setHistorySub] = useState<any | null>(null);

  // Task form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number]>('INSTAGRAM');
  const [actionType, setActionType] = useState<(typeof ACTIONS)[number]>('FOLLOW');
  const [targetUrl, setTargetUrl] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [hashtagsText, setHashtagsText] = useState('#ADPAYON');
  const [rewardPoints, setRewardPoints] = useState('0');
  const [budgetPointsTotal, setBudgetPointsTotal] = useState('0');
  const [dailySubmissionCap, setDailySubmissionCap] = useState('0');
  const [displayOrder, setDisplayOrder] = useState('10');
  const [isFundedReward, setIsFundedReward] = useState(false);
  const [badgeTag, setBadgeTag] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED'>('ACTIVE');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, sRes, aRes] = await Promise.all([
        api.listSocialMediaTasks(),
        api.listSocialMediaSubmissions({
          status: subFilter === 'ALL' ? '' : subFilter,
          platform: platformFilter,
          search: searchQuery.trim(),
        }),
        api.listSocialMediaAuditLogs().catch(() => ({ data: { logs: [] } })),
      ]);
      setTasks(tRes.data?.tasks || []);
      setSubmissions(sRes.data?.submissions || []);
      setAuditLogs(aRes.data?.logs || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Social Media Department data');
    } finally {
      setLoading(false);
    }
  }, [subFilter, platformFilter, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const openProofModal = async (sub: any) => {
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl('');
    setPreviewError('');
    setZoom(1);
    setPreviewSub(sub);
    if (!sub.proofImageUrl) {
      setPreviewError('No screenshot image attached to this submission.');
      return;
    }
    setPreviewLoading(true);
    try {
      const url = await api.fetchAuthorizedBlobUrl(sub.proofImageUrl);
      setPreviewBlobUrl(url);
    } catch (err: any) {
      setPreviewError(err?.message || 'Unable to fetch authenticated proof screenshot.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setPlatform('INSTAGRAM');
    setActionType('FOLLOW');
    setTargetUrl('');
    setCampaignName('');
    setInstructions('');
    setHashtagsText('#ADPAYON');
    setRewardPoints('0');
    setBudgetPointsTotal('0');
    setDailySubmissionCap('0');
    setDisplayOrder('10');
    setIsFundedReward(false);
    setBadgeTag('');
    setStatus('ACTIVE');
  };

  const openEdit = (t: any) => {
    setEditingId(t.id);
    setTitle(t.title || '');
    setDescription(t.description || '');
    setPlatform(t.platform || 'INSTAGRAM');
    setActionType(t.actionType || 'FOLLOW');
    setTargetUrl(t.targetUrl || '');
    setCampaignName(t.campaignName || '');
    setInstructions(t.instructions || '');
    setHashtagsText((t.hashtags || []).join(', '));
    setRewardPoints(String(t.rewardPoints ?? 0));
    setBudgetPointsTotal(String(t.budgetPointsTotal ?? 0));
    setDailySubmissionCap(String(t.dailySubmissionCap ?? 0));
    setDisplayOrder(String(t.displayOrder ?? 10));
    setIsFundedReward(t.isFundedReward === true);
    setBadgeTag(t.badgeTag || '');
    setStatus(t.status || 'ACTIVE');
    setShowForm(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const hashtags = hashtagsText
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const pts = Math.max(0, Math.round(Number(rewardPoints) || 0));
      const payload = {
        title: title.trim(),
        description: description.trim(),
        platform,
        actionType,
        targetUrl: targetUrl.trim(),
        campaignName: campaignName.trim(),
        instructions: instructions.trim(),
        hashtags,
        isFundedReward,
        rewardPoints: isFundedReward ? pts : 0,
        budgetPointsTotal: Math.max(0, Math.round(Number(budgetPointsTotal) || 0)),
        dailySubmissionCap: Math.max(0, Math.round(Number(dailySubmissionCap) || 0)),
        displayOrder: Math.max(0, Math.round(Number(displayOrder) || 10)),
        badgeTag: badgeTag.trim(),
        status,
      };

      if (editingId) {
        await api.updateSocialMediaTask(editingId, payload);
        setMsg('Social Media task updated.');
      } else {
        await api.createSocialMediaTask(payload);
        setMsg('Social Media task created.');
      }
      setShowForm(false);
      resetForm();
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (
    id: string,
    decision: 'APPROVE' | 'REJECT' | 'REQUEST_RESUBMISSION'
  ) => {
    let reason = '';
    if (decision === 'REJECT') {
      reason =
        window.prompt('Enter rejection reason for user:', 'Screenshot or handle could not be verified.') ||
        '';
      if (!reason.trim()) return;
    } else if (decision === 'REQUEST_RESUBMISSION') {
      reason =
        window.prompt(
          'Enter clear instructions for proof resubmission:',
          'Please upload a clearer screenshot showing the date and username.'
        ) || '';
      if (!reason.trim()) return;
    }
    setError('');
    setMsg('');
    try {
      const res = await api.reviewSocialMediaSubmission(id, {
        decision,
        rejectionReason: reason.trim(),
      });
      setMsg(
        decision === 'APPROVE'
          ? res?.data?.rewardedPoints > 0
            ? `Submission approved and +${res.data.rewardedPoints} PTS credited.`
            : 'Demo proof submission marked Approved (0 funded PTS).'
          : decision === 'REQUEST_RESUBMISSION'
          ? 'Resubmission requested from user.'
          : 'Submission rejected.'
      );
      if (previewSub?.id === id) setPreviewSub(null);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Review failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Share2 className="w-6 h-6 text-emerald-400" />
            Social Media Department
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage promotional social tasks, inspect full-screen proof screenshots, request resubmissions, and audit reviews.
          </p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
            setTab('TASKS');
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          <Plus className="w-4 h-4" />
          New Social Task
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

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setTab('SUBMISSIONS')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'SUBMISSIONS'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Proof Verification Queue ({submissions.length})
        </button>
        <button
          onClick={() => setTab('TASKS')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'TASKS'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Social Tasks &amp; Budgets ({tasks.length})
        </button>
        <button
          onClick={() => setTab('AUDIT')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'AUDIT'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          Audit Logs ({auditLogs.length})
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSaveTask} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              {editingId ? 'Edit Social Media Task' : 'Create Social Media Task'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-400">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. [DEMO] Follow ADPAYON Official Instagram"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Campaign Name</label>
              <input
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="e.g. Creator Demo Showcase"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Platform *</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Action Type *</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Target URL *</label>
              <input
                required
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://instagram.com/adpayon"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="md:col-span-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFundedReward}
                  onChange={(e) => {
                    setIsFundedReward(e.target.checked);
                    if (!e.target.checked) setRewardPoints('0');
                  }}
                />
                <span>Genuine Funded Reward Campaign (uncheck for Unfunded Demo Practice Task = 0 PTS)</span>
              </label>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                {isFundedReward ? 'Funded Reward Enabled' : 'Demo Only (0 PTS)'}
              </span>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Reward Points (Integer)</label>
              <input
                required
                type="number"
                min={0}
                disabled={!isFundedReward}
                value={isFundedReward ? rewardPoints : '0'}
                onChange={(e) => setRewardPoints(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Campaign Budget Cap (Points, 0 = Unlimited)</label>
              <input
                type="number"
                min={0}
                value={budgetPointsTotal}
                onChange={(e) => setBudgetPointsTotal(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Daily Submission Cap &amp; Display Order</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={dailySubmissionCap}
                  onChange={(e) => setDailySubmissionCap(e.target.value)}
                  placeholder="Daily cap (0=none)"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <input
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(e.target.value)}
                  placeholder="Order"
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Hashtags (comma separated)</label>
              <input
                value={hashtagsText}
                onChange={(e) => setHashtagsText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Badge Tag &amp; Status</label>
              <div className="flex gap-2">
                <input
                  value={badgeTag}
                  onChange={(e) => setBadgeTag(e.target.value)}
                  placeholder="Optional badge"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="PAUSED">PAUSED</option>
                  <option value="COMPLETED">COMPLETED</option>
                </select>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Instructions &amp; Description</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Step-by-step instructions and screenshot rules..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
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
              {editingId ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      )}

      {tab === 'SUBMISSIONS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => setSubFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    subFilter === s
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  {s.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user name, mobile, handle, or URL..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading...
            </div>
          ) : submissions.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No {subFilter.toLowerCase().replace(/_/g, ' ')} social media proof submissions.
            </div>
          ) : (
            <div className="grid gap-3">
              {submissions.map((sub) => {
                const isActionable = sub.status === 'PENDING' || sub.status === 'RESUBMITTED';
                return (
                  <div
                    key={sub.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{sub.task?.title || 'Task'}</span>
                        <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {sub.task?.platform} / {sub.task?.actionType}
                        </span>
                        <span className="text-xs font-semibold text-amber-400">
                          {sub.task?.isFundedReward === false ? 'Demo (0 PTS)' : `+${sub.task?.rewardPoints || 0} PTS`}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded border border-slate-700 text-slate-300">
                          {sub.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">
                        User: <strong>{sub.user?.name || 'Customer'}</strong> ({sub.user?.mobile}) • Handle:{' '}
                        <strong>{sub.socialHandle || 'N/A'}</strong> • Submitted:{' '}
                        {new Date(sub.createdAt).toLocaleString()}
                      </p>
                      {sub.notes ? <p className="text-xs text-slate-400">User note: {sub.notes}</p> : null}
                      <div className="flex flex-wrap gap-3 text-xs pt-0.5">
                        {sub.proofImageUrl ? (
                          <button
                            type="button"
                            onClick={() => openProofModal(sub)}
                            className="text-emerald-400 inline-flex items-center gap-1 hover:underline font-medium"
                          >
                            <Eye className="w-3.5 h-3.5" /> Inspect Proof Full-Screen &amp; Zoom
                          </button>
                        ) : null}
                        {sub.proofUrl ? (
                          <a
                            href={sub.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-400 inline-flex items-center gap-1 hover:underline font-medium"
                          >
                            Open Post Link <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : null}
                        {Array.isArray(sub.reviewHistory) && sub.reviewHistory.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setHistorySub(sub)}
                            className="text-amber-300 inline-flex items-center gap-1 hover:underline font-medium"
                          >
                            <History className="w-3.5 h-3.5" /> Review History ({sub.reviewHistory.length})
                          </button>
                        ) : null}
                      </div>
                      {sub.resubmissionRequestedReason ? (
                        <p className="text-xs text-amber-300">
                          Resubmission note: {sub.resubmissionRequestedReason}
                        </p>
                      ) : null}
                      {sub.rejectionReason ? (
                        <p className="text-xs text-rose-400">Rejection reason: {sub.rejectionReason}</p>
                      ) : null}
                    </div>
                    {isActionable && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleReview(sub.id, 'APPROVE')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Approve
                        </button>
                        <button
                          onClick={() => handleReview(sub.id, 'REQUEST_RESUBMISSION')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-semibold text-xs"
                        >
                          <RotateCcw className="w-4 h-4" /> Request Resubmission
                        </button>
                        <button
                          onClick={() => handleReview(sub.id, 'REJECT')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 font-semibold text-xs"
                        >
                          <XCircle className="w-4 h-4" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'TASKS' && (
        <div className="grid gap-3">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{t.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                    {t.platform} • {t.actionType}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                    {t.isFundedReward === false ? 'Demo (0 PTS)' : `${t.rewardPoints} PTS`}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{t.status}</span>
                </div>
                <p className="text-xs text-slate-400">
                  Approved: {t.approvedCount} • Budget Spent: {t.budgetPointsSpent}
                  {t.budgetPointsTotal > 0 ? ` / ${t.budgetPointsTotal} PTS` : ' (Uncapped)'}
                  {t.dailySubmissionCap > 0 ? ` • Daily Cap: ${t.dailySubmissionCap}` : ''}
                  {t.badgeTag ? ` • Badge: ${t.badgeTag}` : ''}
                </p>
              </div>
              <button
                onClick={() => openEdit(t)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'AUDIT' && (
        <div className="space-y-2">
          {auditLogs.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No social media audit entries recorded yet.
            </div>
          ) : (
            auditLogs.map((log: any) => (
              <div
                key={log._id || log.id}
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs flex flex-wrap justify-between gap-2"
              >
                <div>
                  <span className="font-semibold text-emerald-300">{log.action}</span>{' '}
                  <span className="text-slate-400">on {log.targetEntity}</span>
                  {log.adminId ? (
                    <span className="text-slate-300">
                      {' '}by {log.adminId.name || log.adminId.mobile} ({log.adminId.role})
                    </span>
                  ) : null}
                </div>
                <span className="text-slate-500">{new Date(log.createdAt).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Full-Screen Zoomable Screenshot Modal */}
      {previewSub && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-800 bg-slate-950">
            <div>
              <p className="text-sm font-semibold text-white">
                {previewSub.task?.title} — {previewSub.user?.name} ({previewSub.user?.mobile})
              </p>
              <p className="text-xs text-slate-400">
                Handle: {previewSub.socialHandle || 'N/A'} • Status: {previewSub.status}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(2))))}
                className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-slate-300 w-12 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
                className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {previewSub.proofUrl && (
                <a
                  href={previewSub.proofUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-semibold inline-flex items-center gap-1"
                >
                  Post URL <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {(previewSub.status === 'PENDING' || previewSub.status === 'RESUBMITTED') && (
                <>
                  <button
                    onClick={() => handleReview(previewSub.id, 'APPROVE')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => handleReview(previewSub.id, 'REQUEST_RESUBMISSION')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold"
                  >
                    Resubmit
                  </button>
                  <button
                    onClick={() => handleReview(previewSub.id, 'REJECT')}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold"
                  >
                    Reject
                  </button>
                </>
              )}
              <button
                onClick={() => setPreviewSub(null)}
                className="p-2 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-6">
            {previewLoading ? (
              <div className="flex items-center gap-2 text-slate-300 text-sm">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading authorized proof image...
              </div>
            ) : previewError ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
                {previewError}
              </div>
            ) : (
              <img
                src={previewBlobUrl}
                alt="Proof Screenshot"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-[80vh] max-w-full rounded-xl border border-slate-700 shadow-2xl transition-transform"
              />
            )}
          </div>
        </div>
      )}

      {/* Review History Modal */}
      {historySub && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Review History — {historySub.task?.title}</h3>
              <button onClick={() => setHistorySub(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {(historySub.reviewHistory || []).map((entry: any, i: number) => (
                <div key={i} className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-emerald-300">{entry.action}</span>
                    <span className="text-slate-500">{new Date(entry.at).toLocaleString()}</span>
                  </div>
                  <p className="text-slate-300">
                    Actor: {entry.actorRole} {entry.reason ? `• Reason: ${entry.reason}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
