import React, { useEffect, useState } from 'react';
import {
  Video,
  Plus,
  Calendar,
  Clock,
  Users,
  Bell,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Pencil,
  Send,
  Loader2,
  Search,
} from 'lucide-react';
import { api } from '../services/api';

interface MeetingItem {
  id: string;
  title: string;
  description: string;
  agenda?: string;
  passcode?: string;
  platform: 'GOOGLE_MEET' | 'ZOOM';
  meetingUrl: string;
  scheduledAt: string;
  durationMinutes: number;
  status: 'DRAFT' | 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED';
  displayStatus: 'LIVE' | 'UPCOMING' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  audienceType: 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE';
  targetUserIds: string[];
  hostUserId?: string | null;
  hostName?: string;
  attendanceCode?: string;
  attendanceRewardPoints?: number;
  recurrence?: { frequency: 'NONE' | 'WEEKLY'; occurrenceNumber?: number; totalOccurrences?: number };
  isPublished: boolean;
  lastAnnouncedAt?: string | null;
}

function toLocalDateTimeInput(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 3600 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const MeetingsManagement: React.FC = () => {
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [agenda, setAgenda] = useState('');
  const [passcode, setPasscode] = useState('');
  const [platform, setPlatform] = useState<'GOOGLE_MEET' | 'ZOOM'>('GOOGLE_MEET');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [scheduledAt, setScheduledAt] = useState(toLocalDateTimeInput());
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [audienceType, setAudienceType] = useState<'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE'>('ALL_USERS');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [hostUserId, setHostUserId] = useState<string>('');
  const [attendanceCode, setAttendanceCode] = useState('');
  const [attendanceRewardPoints, setAttendanceRewardPoints] = useState('0');
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<'NONE' | 'WEEKLY'>('NONE');
  const [weeklyOccurrences, setWeeklyOccurrences] = useState('4');
  const [userSearch, setUserSearch] = useState('');
  const [userOptions, setUserOptions] = useState<{ id: string; name: string; mobile: string }[]>([]);
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [sendAnnouncement, setSendAnnouncement] = useState(false);

  const loadMeetings = async () => {
    try {
      setLoading(true);
      const res = await api.listAdminMeetings(statusFilter);
      setMeetings(res.data?.meetings || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load meetings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeetings();
  }, [statusFilter]);

  useEffect(() => {
    if (audienceType !== 'SELECTED_USERS' && audienceType !== 'DOWNLINE') return;
    let active = true;
    api
      .searchMeetingAudienceUsers(userSearch)
      .then((res) => {
        if (active) setUserOptions(res.data?.users || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [audienceType, userSearch]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setAgenda('');
    setPasscode('');
    setPlatform('GOOGLE_MEET');
    setMeetingUrl('');
    setScheduledAt(toLocalDateTimeInput());
    setDurationMinutes('60');
    setAudienceType('ALL_USERS');
    setSelectedUserIds([]);
    setHostUserId('');
    setAttendanceCode('');
    setAttendanceRewardPoints('0');
    setRecurrenceFrequency('NONE');
    setWeeklyOccurrences('4');
    setPublishImmediately(true);
    setSendAnnouncement(false);
  };

  const openCreate = () => {
    resetForm();
    setShowForm(true);
    setError(null);
    setSuccessMsg(null);
  };

  const openEdit = (m: MeetingItem) => {
    setEditingId(m.id);
    setTitle(m.title);
    setDescription(m.description || '');
    setAgenda(m.agenda || '');
    setPasscode(m.passcode || '');
    setPlatform(m.platform);
    setMeetingUrl(m.meetingUrl);
    setScheduledAt(toLocalDateTimeInput(m.scheduledAt));
    setDurationMinutes(String(m.durationMinutes || 60));
    setAudienceType(m.audienceType || 'ALL_USERS');
    setSelectedUserIds(m.targetUserIds || []);
    setHostUserId(m.hostUserId || '');
    setAttendanceCode(m.attendanceCode || '');
    setAttendanceRewardPoints(String(m.attendanceRewardPoints || 0));
    setRecurrenceFrequency(m.recurrence?.frequency || 'NONE');
    setPublishImmediately(Boolean(m.isPublished));
    setSendAnnouncement(false);
    setShowForm(true);
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const isoDate = new Date(scheduledAt).toISOString();
      if (editingId) {
        await api.updateAdminMeeting(editingId, {
          title: title.trim(),
          description: description.trim(),
          agenda: agenda.trim(),
          passcode: passcode.trim(),
          platform,
          meetingUrl: meetingUrl.trim(),
          scheduledAt: isoDate,
          durationMinutes: Number(durationMinutes) || 60,
          audienceType,
          targetUserIds: audienceType === 'SELECTED_USERS' ? selectedUserIds : [],
          hostUserId: audienceType === 'DOWNLINE' ? hostUserId : undefined,
          attendanceCode: attendanceCode.trim().toUpperCase(),
          attendanceRewardPoints: Math.max(0, Math.round(Number(attendanceRewardPoints) || 0)),
          isPublished: publishImmediately,
        });
        setSuccessMsg('Meeting updated successfully.');
      } else {
        await api.createAdminMeeting({
          title: title.trim(),
          description: description.trim(),
          agenda: agenda.trim(),
          passcode: passcode.trim(),
          platform,
          meetingUrl: meetingUrl.trim(),
          scheduledAt: isoDate,
          durationMinutes: Number(durationMinutes) || 60,
          audienceType,
          targetUserIds: audienceType === 'SELECTED_USERS' ? selectedUserIds : [],
          hostUserId: audienceType === 'DOWNLINE' ? hostUserId : undefined,
          attendanceCode: attendanceCode.trim().toUpperCase(),
          attendanceRewardPoints: Math.max(0, Math.round(Number(attendanceRewardPoints) || 0)),
          recurrenceFrequency,
          weeklyOccurrences: recurrenceFrequency === 'WEEKLY' ? Number(weeklyOccurrences) || 1 : 1,
          publishImmediately,
          sendAnnouncement: publishImmediately && sendAnnouncement,
        });
        setSuccessMsg('Meeting created successfully.');
      }
      setShowForm(false);
      resetForm();
      await loadMeetings();
    } catch (err: any) {
      setError(err?.message || 'Failed to save meeting');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn: () => Promise<any>, okText: string) => {
    setError(null);
    setSuccessMsg(null);
    try {
      await fn();
      setSuccessMsg(okText);
      await loadMeetings();
    } catch (err: any) {
      setError(err?.message || 'Action failed');
    }
  };

  const toggleUserSelection = (id: string) => {
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]));
  };

  const badgeClass = (m: MeetingItem) => {
    if (m.status === 'CANCELLED') return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    if (m.status === 'COMPLETED') return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    if (!m.isPublished) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    if (m.displayStatus === 'LIVE') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Video className="w-6 h-6 text-emerald-400" />
            Live Meetings &amp; Training
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Schedule Google Meet or Zoom sessions and announce them to eligible customers.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
        >
          <Plus className="w-4 h-4" />
          Schedule Meeting
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {successMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              {editingId ? 'Edit Meeting' : 'New Live Meeting / Training'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Meeting Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. ADPAYON Onboarding & Earning Guide"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Platform *</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'GOOGLE_MEET' | 'ZOOM')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="GOOGLE_MEET">Google Meet (meet.google.com)</option>
                <option value="ZOOM">Zoom (zoom.us)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Meeting Join URL (HTTPS) *
              </label>
              <input
                required
                type="url"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder={
                  platform === 'GOOGLE_MEET'
                    ? 'https://meet.google.com/abc-defg-hij'
                    : 'https://us02web.zoom.us/j/1234567890'
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Scheduled Date &amp; Time *
              </label>
              <input
                required
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Duration (minutes) *</label>
              <input
                required
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Topics covered, host notes, or preparation instructions"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Agenda / Talking Points</label>
              <textarea
                rows={2}
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="1. Platform Updates • 2. Growth Training • 3. Q&A"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Meeting Passcode (Optional)</label>
              <input
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="e.g. 884422"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Attendance Check-In Code &amp; Reward PTS</label>
              <div className="flex gap-2">
                <input
                  value={attendanceCode}
                  onChange={(e) => setAttendanceCode(e.target.value.toUpperCase())}
                  placeholder="Code e.g. MEET100"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white uppercase"
                />
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={attendanceRewardPoints}
                  onChange={(e) => setAttendanceRewardPoints(e.target.value)}
                  placeholder="PTS"
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            {!editingId && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Schedule Recurrence</label>
                <div className="flex gap-2">
                  <select
                    value={recurrenceFrequency}
                    onChange={(e) => setRecurrenceFrequency(e.target.value as any)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="NONE">Single Session</option>
                    <option value="WEEKLY">Weekly Recurring Series</option>
                  </select>
                  {recurrenceFrequency === 'WEEKLY' && (
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={weeklyOccurrences}
                      onChange={(e) => setWeeklyOccurrences(e.target.value)}
                      className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      title="Number of weekly occurrences"
                    />
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Audience</label>
              <select
                value={audienceType}
                onChange={(e) => setAudienceType(e.target.value as 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="ALL_USERS">All Active Users</option>
                <option value="SELECTED_USERS">Selected Users</option>
                <option value="DOWNLINE">Authorized Downline Only (by Host Leader)</option>
              </select>
            </div>

            <div className="flex flex-col justify-center gap-2 pt-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishImmediately}
                  onChange={(e) => setPublishImmediately(e.target.checked)}
                />
                Publish immediately to customer app
              </label>
              {!editingId && publishImmediately && (
                <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendAnnouncement}
                    onChange={(e) => setSendAnnouncement(e.target.checked)}
                  />
                  Send in-app announcement notification now
                </label>
              )}
            </div>
          </div>

          {(audienceType === 'SELECTED_USERS' || audienceType === 'DOWNLINE') && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={
                    audienceType === 'DOWNLINE'
                      ? 'Search downline host leader by name or mobile...'
                      : 'Search active users by name or mobile...'
                  }
                  className="flex-1 bg-transparent text-sm text-white outline-none"
                />
                <span className="text-xs text-emerald-400">
                  {audienceType === 'DOWNLINE'
                    ? hostUserId
                      ? '1 host selected'
                      : 'Select 1 host'
                    : `${selectedUserIds.length} selected`}
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
                {userOptions.map((u) => {
                  const checked =
                    audienceType === 'DOWNLINE' ? hostUserId === u.id : selectedUserIds.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                        checked
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                          : 'border-slate-800 text-slate-300'
                      }`}
                    >
                      <input
                        type={audienceType === 'DOWNLINE' ? 'radio' : 'checkbox'}
                        name={audienceType === 'DOWNLINE' ? 'downlineHostPicker' : undefined}
                        checked={checked}
                        onChange={() =>
                          audienceType === 'DOWNLINE' ? setHostUserId(u.id) : toggleUserSelection(u.id)
                        }
                      />
                      <span className="truncate font-medium">{u.name}</span>
                      <span className="text-slate-400 ml-auto">{u.mobile}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingId ? 'Save Changes' : 'Create Meeting'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {['ALL', 'DRAFT', 'SCHEDULED', 'COMPLETED', 'CANCELLED'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              statusFilter === st
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Meetings List */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin mr-2" />
          Loading meetings...
        </div>
      ) : meetings.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-slate-400">
          No meetings found for this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {meetings.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-white">{m.title}</span>
                  <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeClass(m)}`}>
                    {m.isPublished ? m.displayStatus : 'DRAFT'}
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {m.platform === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom'}
                  </span>
                </div>
                {m.description ? <p className="text-xs text-slate-400">{m.description}</p> : null}
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    {new Date(m.scheduledAt).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    {m.durationMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-indigo-400" />
                    {m.audienceType === 'ALL_USERS'
                      ? 'All Users'
                      : `${m.targetUserIds?.length || 0} Selected Users`}
                  </span>
                  <a
                    href={m.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                  >
                    Open Link <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => openEdit(m)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                {!m.isPublished && m.status !== 'CANCELLED' && m.status !== 'COMPLETED' && (
                  <button
                    onClick={() => runAction(() => api.publishAdminMeeting(m.id), 'Meeting published.')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-300 hover:bg-emerald-500/30"
                  >
                    <Send className="w-3.5 h-3.5" /> Publish
                  </button>
                )}
                {m.isPublished && m.status !== 'CANCELLED' && m.status !== 'COMPLETED' && (
                  <button
                    onClick={() =>
                      runAction(() => api.announceAdminMeeting(m.id), 'Announcement notification queued.')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-xs text-indigo-300 hover:bg-indigo-500/30"
                  >
                    <Bell className="w-3.5 h-3.5" /> Announce
                  </button>
                )}
                {m.status !== 'COMPLETED' && m.status !== 'CANCELLED' && (
                  <>
                    <button
                      onClick={() =>
                        runAction(() => api.completeAdminMeeting(m.id), 'Meeting marked completed.')
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                    </button>
                    <button
                      onClick={() => runAction(() => api.cancelAdminMeeting(m.id), 'Meeting cancelled.')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/25"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
