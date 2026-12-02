import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Lock,
  RotateCcw,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

export const AdManagement: React.FC = () => {
  const { admin } = useAuth();
  const isDemoAdmin = Boolean(admin?.isDemoAdmin);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<any>(null);
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdConfig();
      setConfig(res.data?.config);
      setDiagnostics(res.data?.diagnostics);
    } catch (err: any) {
      setError(err?.message || 'Failed to load AdMob configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const payload: Record<string, any> = {
        testPreviewMode: config.testPreviewMode,
        formats: {
          banner: Boolean(config.formats?.banner),
          native: Boolean(config.formats?.native),
          interstitial: Boolean(config.formats?.interstitial),
          appOpen: false,
          rewarded: false,
        },
        placements: config.placements,
        nativeInterval: Number(config.nativeInterval) || 6,
        interstitialCooldownSeconds: Number(config.interstitialCooldownSeconds) || 300,
        interstitialMaxPerSession: Number(config.interstitialMaxPerSession) ?? 3,
        interstitialInitialGraceSeconds: Number(config.interstitialInitialGraceSeconds) || 180,
      };
      if (!isDemoAdmin) {
        payload.adsEnabled = config.adsEnabled;
        payload.units = config.units;
      }
      const res = await api.updateAdConfig(payload);
      setConfig(res.data);
      setMessage('AdMob configuration saved with hard safety limits and audit logged.');
    } catch (err: any) {
      setError(err?.message || 'Validation or save failed');
    } finally {
      setSaving(false);
    }
  };

  const resetToOfficialTestUnits = () => {
    if (!diagnostics?.officialTestUnits || !config) return;
    setConfig({
      ...config,
      units: diagnostics.officialTestUnits,
    });
    setMessage('Restored official Google AdMob test unit IDs (unsaved — click Save to persist).');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Loading Advertisement Configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Google AdMob &amp; Ads Management</h1>
          <p className="text-xs text-slate-400 mt-1">
            Conservative, Play-compliant AdMob kill switch, placement controls, and test/preview configuration.
          </p>
        </div>
        {config?.updatedAt && (
          <div className="text-xs text-slate-400 bg-obsidian-900 border border-obsidian-700 px-3 py-1.5 rounded-lg">
            Version {config.version || 1} • Updated {new Date(config.updatedAt).toLocaleString()}
          </div>
        )}
      </div>

      {/* Compliance Notice */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-200 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong>Compliance &amp; Reporting Notice:</strong> Configuration &amp; diagnostics only (no fabricated AdMob impressions, revenue, or eCPM).
          Real production ads remain OFF by default until Google Play Data Safety, UMP consent, and <code>app-ads.txt</code> are verified.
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

      {config && (
        <div className="space-y-6">
          {/* Global Kill Switch & Test Preview Mode */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label
              className={`flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 ${
                isDemoAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-white">Global Ads Kill Switch (Live SDK)</div>
                <div className="text-xs text-slate-400">
                  {isDemoAdmin
                    ? 'Protected for full administrators. Use Test / Preview Mode for placeholder previews.'
                    : 'Keep OFF until compliance remediation & dev-client native build.'}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={isDemoAdmin}
                checked={Boolean(config.adsEnabled)}
                onChange={(e) => setConfig({ ...config, adsEnabled: e.target.checked })}
                className="w-5 h-5 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-white">Expo Go Test / Preview Mode</div>
                <div className="text-xs text-slate-400">Renders safe non-native AdPreviewPlaceholder cards in Expo Go.</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(config.testPreviewMode)}
                onChange={(e) => setConfig({ ...config, testPreviewMode: e.target.checked })}
                className="w-5 h-5 accent-violet-500"
              />
            </label>
          </div>

          {/* Formats */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-400" />
              Ad Formats (Hard-Locked Safety Policy)
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
              {(['banner', 'native', 'interstitial'] as const).map((fmt) => (
                <label
                  key={fmt}
                  className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-2.5 cursor-pointer"
                >
                  <span className="font-semibold text-white capitalize">{fmt}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config.formats?.[fmt])}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        formats: { ...config.formats, [fmt]: e.target.checked },
                      })
                    }
                  />
                </label>
              ))}
              <div className="flex items-center justify-between rounded-lg border border-obsidian-800 bg-obsidian-950/50 px-3 py-2.5 text-slate-500">
                <span>App-Open (Locked)</span>
                <Lock className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-obsidian-800 bg-obsidian-950/50 px-3 py-2.5 text-slate-500">
                <span>Rewarded (Locked)</span>
                <Lock className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          {/* Screen-wise Placements */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Eligible Screen Placements</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {[
                { key: 'homeBanner', label: 'Home Adaptive Banner' },
                { key: 'homeNative', label: 'Home Native Feed (Lower)' },
                { key: 'newsFeedNative', label: 'News Feed Native (Every N)' },
                { key: 'newsDetailsBanner', label: 'News Details (1st-Party Only)' },
                { key: 'videoWallNative', label: 'Video Wall Native' },
                { key: 'referralBanner', label: 'Referral Screen Banner' },
              ].map((p) => (
                <label
                  key={p.key}
                  className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-2.5 cursor-pointer"
                >
                  <span className="text-slate-200 font-medium">{p.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config.placements?.[p.key])}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        placements: { ...config.placements, [p.key]: e.target.checked },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Frequency & Cooldowns */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">Frequency &amp; Lifecycle Caps (Hard Floors Enforced)</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Native Interval (min 6)</label>
                <input
                  type="number"
                  min={6}
                  max={30}
                  value={config.nativeInterval ?? 6}
                  onChange={(e) => setConfig({ ...config, nativeInterval: Number(e.target.value) })}
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Interstitial Cooldown (min 300s)</label>
                <input
                  type="number"
                  min={300}
                  max={3600}
                  value={config.interstitialCooldownSeconds ?? 300}
                  onChange={(e) =>
                    setConfig({ ...config, interstitialCooldownSeconds: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Max Interstitials / Session (0-3)</label>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={config.interstitialMaxPerSession ?? 3}
                  onChange={(e) =>
                    setConfig({ ...config, interstitialMaxPerSession: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Initial Grace Period (min 180s)</label>
                <input
                  type="number"
                  min={180}
                  max={1800}
                  value={config.interstitialInitialGraceSeconds ?? 180}
                  onChange={(e) =>
                    setConfig({ ...config, interstitialInitialGraceSeconds: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-white"
                />
              </div>
            </div>
          </div>

          {/* AdMob Unit IDs */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Platform AdMob App &amp; Unit IDs</h2>
              <button
                type="button"
                disabled={isDemoAdmin}
                onClick={resetToOfficialTestUnits}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-xs text-amber-300 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to Official Google Test IDs
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {(['android', 'ios'] as const).map((plat) => (
                <div key={plat} className="space-y-2.5 rounded-lg border border-obsidian-800 bg-obsidian-950 p-3.5">
                  <div className="font-bold uppercase text-emerald-400">{plat}</div>
                  {(['appId', 'banner', 'native', 'interstitial'] as const).map((field) => (
                    <div key={field}>
                      <label className="block text-slate-400 mb-1 capitalize">{field}</label>
                      <input
                        type="text"
                        disabled={isDemoAdmin}
                        value={config.units?.[plat]?.[field] || ''}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            units: {
                              ...config.units,
                              [plat]: {
                                ...config.units?.[plat],
                                [field]: e.target.value,
                              },
                            },
                          })
                        }
                        className="w-full rounded border border-obsidian-700 bg-obsidian-900 px-2.5 py-1.5 font-mono text-[11px] text-white disabled:opacity-60"
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Diagnostics */}
          {diagnostics && (
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-2 text-xs">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Hard-Blocked Prohibited Screens (Cannot Be Overridden)
              </h2>
              <p className="text-slate-400 font-mono">
                {(diagnostics.prohibitedScreens || []).join(', ')}
              </p>
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save AdMob Configuration
          </button>
        </div>
      )}
    </div>
  );
};
