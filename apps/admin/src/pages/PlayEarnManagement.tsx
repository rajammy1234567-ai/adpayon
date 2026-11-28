import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Loader2, Save, Gamepad2, AlertCircle } from 'lucide-react';

export const PlayEarnManagement: React.FC = () => {
  const [configs, setConfigs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const fetchConfigs = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getPlayEarnConfigs();
      setConfigs(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load Play & Earn configs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfigs();
  }, []);

  const handleUpdate = async (activityType: string, updatedFields: any) => {
    try {
      setSavingKey(activityType);
      await api.updatePlayEarnConfig(activityType, updatedFields);
      await fetchConfigs();
      alert(`Updated settings for ${activityType}`);
    } catch (err: any) {
      alert(err.message || 'Failed to update config');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
          <Gamepad2 className="w-6 h-6 text-emerald-400" /> Play & Earn Activities Management
        </h1>
        <p className="text-sm text-slate-400">
          Configure daily attempt limits, reward points, spin wheel segments, and quiz questions. Outgoing outcomes are strictly server-validated.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5" />
            <span>{error}</span>
          </div>
          <button onClick={fetchConfigs} className="px-3 py-1 bg-red-600 text-white rounded text-xs">Retry</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {configs.map((c) => (
            <div key={c.activityType} className="bg-obsidian-900 border border-obsidian-700/60 rounded-xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-obsidian-800 pb-3">
                <div>
                  <h3 className="text-base font-bold text-white">{c.title}</h3>
                  <span className="text-xs text-slate-400 uppercase tracking-wider">{c.activityType}</span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={(e) => handleUpdate(c.activityType, { enabled: e.target.checked })}
                    className="rounded border-obsidian-700 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className={`text-xs font-bold ${c.enabled ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {c.enabled ? 'ENABLED' : 'DISABLED'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Daily Limit</label>
                  <input
                    type="number"
                    defaultValue={c.dailyLimit}
                    onBlur={(e) => handleUpdate(c.activityType, { dailyLimit: Number(e.target.value) })}
                    className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-2.5 py-1.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Min Points</label>
                  <input
                    type="number"
                    defaultValue={c.minPoints}
                    onBlur={(e) => handleUpdate(c.activityType, { minPoints: Number(e.target.value) })}
                    className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-2.5 py-1.5 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Max Points</label>
                  <input
                    type="number"
                    defaultValue={c.maxPoints}
                    onBlur={(e) => handleUpdate(c.activityType, { maxPoints: Number(e.target.value) })}
                    className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-2.5 py-1.5 text-white text-sm"
                  />
                </div>
              </div>

              {c.activityType === 'SPIN_WHEEL' && (
                <div className="bg-obsidian-950/60 p-3 rounded-lg border border-obsidian-800 text-xs space-y-2">
                  <span className="font-semibold text-slate-300 block">Wheel Segments (comma-separated coins):</span>
                  <input
                    type="text"
                    defaultValue={(c.spinSegments || []).join(',')}
                    onBlur={(e) => {
                      const segs = e.target.value.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isInteger(n) && n >= 0);
                      if (segs.length > 0) handleUpdate(c.activityType, { spinSegments: segs });
                    }}
                    className="w-full bg-obsidian-900 border border-obsidian-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              )}

              {c.activityType === 'QUIZ' && (
                <div className="bg-obsidian-950/60 p-3 rounded-lg border border-obsidian-800 text-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-300">
                      Quiz Questions ({(c.quizQuestions || []).length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextQ = [
                          ...(c.quizQuestions || []),
                          {
                            id: `q-${Date.now()}`,
                            question: 'New Quiz Question?',
                            options: ['Option A', 'Option B', 'Option C', 'Option D'],
                            correctOptionIndex: 0,
                            rewardPoints: 10,
                          },
                        ];
                        handleUpdate(c.activityType, { quizQuestions: nextQ });
                      }}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]"
                    >
                      + Add Question
                    </button>
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {(c.quizQuestions || []).map((q: any, qIdx: number) => (
                      <div key={q.id || qIdx} className="p-2.5 rounded bg-obsidian-900 border border-obsidian-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            defaultValue={q.question}
                            onBlur={(e) => {
                              const updated = [...(c.quizQuestions || [])];
                              updated[qIdx] = { ...q, question: e.target.value };
                              handleUpdate(c.activityType, { quizQuestions: updated });
                            }}
                            className="flex-1 bg-obsidian-950 border border-obsidian-700 rounded px-2 py-1 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = (c.quizQuestions || []).filter((_: any, i: number) => i !== qIdx);
                              handleUpdate(c.activityType, { quizQuestions: updated });
                            }}
                            className="px-2 py-1 rounded bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 text-[10px] font-bold"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(q.options || []).map((opt: string, oIdx: number) => (
                            <input
                              key={oIdx}
                              type="text"
                              defaultValue={opt}
                              onBlur={(e) => {
                                const updated = [...(c.quizQuestions || [])];
                                const newOpts = [...(q.options || [])];
                                newOpts[oIdx] = e.target.value;
                                updated[qIdx] = { ...q, options: newOpts };
                                handleUpdate(c.activityType, { quizQuestions: updated });
                              }}
                              className="bg-obsidian-950 border border-obsidian-700 rounded px-2 py-1 text-[11px] text-slate-300"
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-3 pt-1">
                          <label className="text-[11px] text-slate-400">
                            Correct Index (0-3):
                            <input
                              type="number"
                              min={0}
                              max={3}
                              defaultValue={q.correctOptionIndex ?? 0}
                              onBlur={(e) => {
                                const updated = [...(c.quizQuestions || [])];
                                updated[qIdx] = { ...q, correctOptionIndex: Number(e.target.value) };
                                handleUpdate(c.activityType, { quizQuestions: updated });
                              }}
                              className="ml-1.5 w-12 bg-obsidian-950 border border-obsidian-700 rounded px-1.5 py-0.5 text-white"
                            />
                          </label>
                          <label className="text-[11px] text-slate-400">
                            Reward Coins:
                            <input
                              type="number"
                              min={0}
                              defaultValue={q.rewardPoints ?? 10}
                              onBlur={(e) => {
                                const updated = [...(c.quizQuestions || [])];
                                updated[qIdx] = { ...q, rewardPoints: Number(e.target.value) };
                                handleUpdate(c.activityType, { quizQuestions: updated });
                              }}
                              className="ml-1.5 w-16 bg-obsidian-950 border border-obsidian-700 rounded px-1.5 py-0.5 text-white"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {c.activityType === 'NUMBER_PUZZLE' && (
                <div className="bg-obsidian-950/60 p-3 rounded-lg border border-obsidian-800 text-xs">
                  <span className="font-semibold text-slate-300 block mb-1">Puzzle Settings:</span>
                  <span className="text-slate-400">Target: 3x3 Grid [1-8, 0]. Time Limit: {c.puzzleConfig?.timeLimitSeconds || 120}s.</span>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  disabled={savingKey === c.activityType}
                  className="px-3 py-1.5 bg-obsidian-800 hover:bg-obsidian-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  {savingKey === c.activityType ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Saved Auto
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

