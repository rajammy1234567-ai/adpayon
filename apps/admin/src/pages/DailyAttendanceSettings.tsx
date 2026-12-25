import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, AlertCircle, Loader2, Save, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

const MAX_DAY_REWARD = 100000;

export const DailyAttendanceSettings: React.FC = () => {
  const [enabled, setEnabled] = useState(true);
  const [dayInputs, setDayInputs] = useState<string[]>(['5', '10', '15', '20', '25', '30', '50']);
  const [version, setVersion] = useState<number>(1);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [recentRecords, setRecentRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsRes, recordsRes] = await Promise.all([
        api.getAttendanceSettings(),
        api.listAttendanceRecords(1, 15).catch(() => ({ data: { records: [] } })),
      ]);

      if (settingsRes?.data) {
        setEnabled(settingsRes.data.attendanceEnabled !== false);
        if (
          Array.isArray(settingsRes.data.attendanceRewards) &&
          settingsRes.data.attendanceRewards.length === 7
        ) {
          setDayInputs(settingsRes.data.attendanceRewards.map((v: number) => String(v)));
        }
        setVersion(settingsRes.data.version ?? 1);
        setUpdatedAt(settingsRes.data.updatedAt || null);
      }

      if (Array.isArray(recordsRes?.data?.records)) {
        setRecentRecords(recordsRes.data.records);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load Daily Attendance settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const parsedRewards = dayInputs.map((raw) => {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return NaN;
    return Number(trimmed);
  });

  const isFormValid = parsedRewards.every(
    (val) => Number.isInteger(val) && val >= 0 && val <= MAX_DAY_REWARD
  );

  const totalCycleReward = parsedRewards.reduce(
    (sum, val) => sum + (Number.isInteger(val) && val >= 0 ? val : 0),
    0
  );

  const handleDayChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    setDayInputs((prev) => prev.map((v, idx) => (idx === index ? digitsOnly : v)));
    setError('');
    setMessage('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    for (let i = 0; i < 7; i++) {
      const val = parsedRewards[i];
      if (!Number.isInteger(val) || val < 0 || val > MAX_DAY_REWARD) {
        setError(
          `Day ${i + 1} reward must be a non-negative integer between 0 and ${MAX_DAY_REWARD.toLocaleString()} points.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const res = await api.updateAttendanceSettings({
        attendanceEnabled: enabled,
        attendanceRewards: parsedRewards,
      });
      if (res?.data) {
        setEnabled(res.data.attendanceEnabled !== false);
        setDayInputs(res.data.attendanceRewards.map((v: number) => String(v)));
        setVersion(res.data.version ?? version + 1);
        setUpdatedAt(res.data.updatedAt || new Date().toISOString());
      }
      setMessage(
        'Daily Attendance settings saved and logged to Audit Logs. Changes apply prospectively to future claims only.'
      );
    } catch (err: any) {
      setError(err.message || 'Failed to save Daily Attendance settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Calendar className="w-6 h-6 text-emerald-400" />
            Daily Attendance Settings
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure the 7-day consecutive IST (Asia/Kolkata) attendance reward cycle.
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-obsidian-900 border border-obsidian-700 text-xs">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span className="text-slate-400">Config v{version}</span>
          {updatedAt ? (
            <span className="text-slate-500">
              • Updated {new Date(updatedAt).toLocaleDateString('en-IN')}
            </span>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
        </div>
      ) : (
        <>
          <form
            onSubmit={handleSave}
            className="bg-obsidian-900 border border-obsidian-700 rounded-2xl p-6 space-y-6 shadow-lg"
          >
            {/* Enable / Disable Attendance Rewards */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-obsidian-800">
              <div>
                <h2 className="text-base font-bold text-white">Attendance Rewards Status</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Toggle customer eligibility for daily attendance check-in rewards. Resets daily at 00:00 IST.
                </p>
              </div>

              <label className="inline-flex items-center gap-3 cursor-pointer select-none px-4 py-2 rounded-xl bg-obsidian-950 border border-obsidian-700">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => {
                    setEnabled(e.target.checked);
                    setMessage('');
                  }}
                  className="w-4 h-4 rounded border-obsidian-600 text-emerald-500 focus:ring-emerald-500"
                />
                <span
                  className={`text-xs font-bold uppercase tracking-wider ${
                    enabled ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {enabled ? 'Enabled' : 'Disabled'}
                </span>
              </label>
            </div>

            {/* Day 1 through Day 7 Independent Reward Inputs */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-white">7-Day Reward Schedule (Points)</h3>
                  <p className="text-xs text-slate-400">
                    Each day accepts an integer from 0 to {MAX_DAY_REWARD.toLocaleString()} points.
                  </p>
                </div>

                <div className="px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2">
                  <span className="text-xs text-amber-200">Total 7-Day Cycle Reward:</span>
                  <span className="text-sm font-extrabold text-amber-300">
                    {totalCycleReward.toLocaleString()} Points
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {dayInputs.map((val, idx) => {
                  const numVal = parsedRewards[idx];
                  const invalid = !Number.isInteger(numVal) || numVal < 0 || numVal > MAX_DAY_REWARD;
                  return (
                    <label
                      key={idx}
                      className={`block p-3 rounded-xl border bg-obsidian-950 ${
                        invalid ? 'border-rose-500/60' : 'border-obsidian-700'
                      }`}
                    >
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                        Day {idx + 1}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={val}
                        onChange={(e) => handleDayChange(idx, e.target.value)}
                        aria-label={`Day ${idx + 1} reward points`}
                        className="w-full rounded-lg border border-obsidian-700 bg-obsidian-900 px-2.5 py-2 text-sm font-bold text-white focus:border-emerald-500 focus:outline-none"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block">Points</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Prospective Policy Notice */}
            <div className="rounded-xl bg-obsidian-950 border border-obsidian-800 px-4 py-3 text-xs text-slate-400">
              <strong className="text-slate-200">Prospective Application:</strong> Saving updated reward
              values applies strictly to future claims and never alters previously credited attendance
              records or wallet ledger transactions. All changes are recorded in Admin Audit Logs.
            </div>

            {error ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            {message ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{message}</span>
              </div>
            ) : null}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !isFormValid}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-lg disabled:opacity-50 transition"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{saving ? 'Saving Settings...' : 'Save Attendance Settings'}</span>
              </button>
            </div>
          </form>

          {/* Recent Attendance Claims Log */}
          <div className="bg-obsidian-900 border border-obsidian-700 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-white">Recent Attendance Claims (IST Calendar)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Authoritative log of customer check-ins and credited ledger points.
              </p>
            </div>

            {recentRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-obsidian-950 rounded-xl border border-obsidian-800">
                No attendance claims recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-obsidian-800 text-slate-400">
                      <th className="py-2 pr-4 font-semibold">Customer</th>
                      <th className="py-2 pr-4 font-semibold">IST Date</th>
                      <th className="py-2 pr-4 font-semibold">Cycle Day</th>
                      <th className="py-2 pr-4 font-semibold">Points</th>
                      <th className="py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-obsidian-800/70">
                    {recentRecords.map((rec) => (
                      <tr key={rec._id}>
                        <td className="py-2.5 pr-4 text-white font-medium">
                          {rec.userId?.name || 'User'}{' '}
                          {rec.userId?.mobile ? (
                            <span className="text-slate-500 font-mono">({rec.userId.mobile})</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-300">{rec.date}</td>
                        <td className="py-2.5 pr-4 text-amber-300 font-bold">Day {rec.dayOfCycle}/7</td>
                        <td className="py-2.5 pr-4 text-emerald-400 font-bold">
                          +{rec.pointsAwarded} PTS
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rec.status === 'APPROVED'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : rec.status === 'REJECTED'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default DailyAttendanceSettings;
