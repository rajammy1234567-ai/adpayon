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
  PowerOff,
  History,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const PLACEMENT_SECTIONS: Array<{
  group: string;
  items: Array<{ key: string; label: string }>;
}> = [
  {
    group: 'Home & Earn Hub',
    items: [
      { key: 'homeBanner', label: '1. Home Dashboard — Banner' },
      { key: 'homeNative', label: '1b. Home Dashboard — Native' },
      { key: 'earnHubNative', label: '2. Earn Hub — Native' },
      { key: 'earnHubInterstitial', label: '2b. Earn Hub — Interstitial' },
    ],
  },
  {
    group: 'News & Video Wall',
    items: [
      { key: 'newsFeedNative', label: '3. News Listing — Native' },
      { key: 'newsDetailsBanner', label: '4. News Reading — Banner' },
      { key: 'videoWallNative', label: '5. Video Listing — Native' },
    ],
  },
  {
    group: 'Games, Quiz & Spin',
    items: [
      { key: 'gamesBanner', label: '6. Games Listing — Banner' },
      { key: 'gamesNative', label: '6b. Games Listing — Native' },
      { key: 'gameCompletionInterstitial', label: '7. Game Completion — Interstitial' },
      { key: 'dailyQuizBanner', label: '8. Daily Quiz — Banner (Outside Controls)' },
      { key: 'quizResultsInterstitial', label: '9. Quiz Results — Interstitial' },
      { key: 'spinWheelBanner', label: '10. Spin Wheel — Banner (Outside Controls)' },
    ],
  },
  {
    group: 'Shopping & Offers',
    items: [
      { key: 'shoppingBanner', label: '11. Shopping — Banner' },
      { key: 'shoppingNative', label: '11b. Shopping — Native' },
      { key: 'shoppingCategoriesNative', label: '12. Shopping Categories — Native' },
      { key: 'offersListingNative', label: '13. Offers Listing — Native' },
    ],
  },
  {
    group: 'Growth, Academy & Meetings',
    items: [
      { key: 'socialMediaNative', label: '14. Social Media Tasks — Native' },
      { key: 'businessPromotionBanner', label: '15. Business Promotion — Banner' },
      { key: 'marketingMaterialsNative', label: '16. Marketing Materials — Native' },
      { key: 'academyCoursesBanner', label: '17. Academy Courses — Banner' },
      { key: 'academyCoursesNative', label: '17b. Academy Courses — Native' },
      { key: 'courseDetailsBanner', label: '18. Course Details — Banner' },
      { key: 'liveMeetingsBanner', label: '19. Live Meetings — Banner' },
    ],
  },
  {
    group: 'Referrals & Profile',
    items: [
      { key: 'referralBanner', label: '20. Referral Dashboard — Banner' },
      { key: 'profileBanner', label: '21. Profile — Banner' },
    ],
  },
];

export const AdManagement: React.FC = () => {
  const { admin } = useAuth();
  const isDemoAdmin = Boolean(admin?.isDemoAdmin);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<any>(null);
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [countriesInput, setCountriesInput] = useState('IN, US');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdConfig();
      const cfg = res.data?.config;
      setConfig(cfg);
      setDiagnostics(res.data?.diagnostics);
      setAuditLogs(res.data?.auditLogs || []);
      setCountriesInput((cfg?.targetCountries || ['IN', 'US']).join(', '));
    } catch (err: any) {
      setError(err?.message || 'Failed to load AdMob configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async (overrideEmergency?: boolean) => {
    if (!config) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const targetCountries = countriesInput
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length >= 2 && c.length <= 3);

      const emergency =
        typeof overrideEmergency === 'boolean' ? overrideEmergency : Boolean(config.emergencyShutdown);

      const payload: Record<string, any> = {
        emergencyShutdown: emergency,
        testPreviewMode: emergency ? false : Boolean(config.testPreviewMode),
        umpConsentRequired: config.umpConsentRequired !== false,
        appAdsTxtVerified: Boolean(config.appAdsTxtVerified),
        targetCountries,
        mediationEnabled: false,
        formats: {
          banner: Boolean(config.formats?.banner),
          native: Boolean(config.formats?.native),
          interstitial: Boolean(config.formats?.interstitial),
          appOpen: false,
          rewarded: false,
          rewardedInterstitial: false,
        },
        placements: config.placements,
        unitGroups: config.unitGroups || [],
        nativeInterval: Number(config.nativeInterval) || 6,
        interstitialCooldownSeconds: Number(config.interstitialCooldownSeconds) || 300,
        interstitialMaxPerSession: Number(config.interstitialMaxPerSession) ?? 3,
        interstitialInitialGraceSeconds: Number(config.interstitialInitialGraceSeconds) || 180,
      };
      if (!isDemoAdmin) {
        payload.adsEnabled = emergency ? false : Boolean(config.adsEnabled);
        payload.publisherId = config.publisherId || '';
        payload.units = config.units;
      }
      const res = await api.updateAdConfig(payload);
      setConfig(res.data);
      await loadConfig();
      setMessage(
        emergency
          ? 'Emergency AdMob shutdown activated. All live and preview ads disabled.'
          : 'AdMob configuration saved with hard safety limits and audit logged.'
      );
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
          <h1 className="text-2xl font-extrabold text-white">Google AdMob &amp; Ads Control Center</h1>
          <p className="text-xs text-slate-400 mt-1">
            Centralized 21-section placement readiness, single publisher configuration, frequency caps &amp; emergency shutdown.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2 text-xs font-bold text-white"
          >
            <PowerOff className="w-3.5 h-3.5" />
            Emergency Shutdown
          </button>
          {config?.updatedAt && (
            <div className="text-xs text-slate-400 bg-obsidian-900 border border-obsidian-700 px-3 py-1.5 rounded-lg">
              v{config.version || 1} • {new Date(config.updatedAt).toLocaleString()}
            </div>
          )}
        </div>
      </div>

      {/* Compliance & Real Reporting Notice */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-200 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong>Compliance &amp; Reporting Diagnostics:</strong>{' '}
          {diagnostics?.reportingNote ||
            'AdMob Reporting API is not connected yet. Zero fabricated impressions or revenue.'}{' '}
          Live ads remain OFF by default until Google Play Data Safety, UMP consent, and <code>app-ads.txt</code> are verified.
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">{error}</div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {config && (
        <div className="space-y-6">
          {/* Global Switches */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-white">Global Live Ads (adsEnabled)</div>
                <div className="text-xs text-slate-400">
                  Keep OFF until real AdMob publisher approval &amp; native build consent are verified.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={isDemoAdmin || config.emergencyShutdown}
                checked={Boolean(config.adsEnabled)}
                onChange={(e) => setConfig({ ...config, adsEnabled: e.target.checked })}
                className="w-5 h-5"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-obsidian-700 bg-obsidian-900 p-4 cursor-pointer">
              <div>
                <div className="text-sm font-bold text-white">Test / Preview Mode (testPreviewMode)</div>
                <div className="text-xs text-slate-400">
                  Renders non-clickable preview placeholders in Expo Go / test builds when live ads are OFF.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={config.emergencyShutdown}
                checked={Boolean(config.testPreviewMode)}
                onChange={(e) => setConfig({ ...config, testPreviewMode: e.target.checked })}
                className="w-5 h-5"
              />
            </label>
          </div>

          {/* Publisher, Compliance & Country Targeting */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4 text-xs">
            <h2 className="text-sm font-bold text-white">Single Publisher, Compliance &amp; Country Targeting</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-400 mb-1">Authorized AdMob Publisher ID (pub-XXXXXXXXXXXXXXXX)</label>
                <input
                  type="text"
                  disabled={isDemoAdmin}
                  placeholder="pub-0000000000000000"
                  value={config.publisherId || ''}
                  onChange={(e) => setConfig({ ...config, publisherId: e.target.value })}
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Target Countries (comma-separated ISO codes)</label>
                <input
                  type="text"
                  value={countriesInput}
                  onChange={(e) => setCountriesInput(e.target.value)}
                  className="w-full rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-1.5 text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-2">
                <span className="text-slate-200 font-medium">UMP Privacy Consent Required</span>
                <input
                  type="checkbox"
                  checked={config.umpConsentRequired !== false}
                  onChange={(e) => setConfig({ ...config, umpConsentRequired: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-2">
                <span className="text-slate-200 font-medium">app-ads.txt Verified</span>
                <input
                  type="checkbox"
                  checked={Boolean(config.appAdsTxtVerified)}
                  onChange={(e) => setConfig({ ...config, appAdsTxtVerified: e.target.checked })}
                />
              </label>
              <div className="flex items-center justify-between rounded-lg border border-obsidian-800 bg-obsidian-950/60 px-3 py-2 text-slate-400">
                <span>Third-Party Mediation (Locked)</span>
                <Lock className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          {/* Formats */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-400" />
              Ad Formats (Optional Formats Locked OFF Pending Review)
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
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
              {['App Open (Locked)', 'Rewarded Video (Locked)', 'Rewarded Interstitial (Locked)'].map((lbl) => (
                <div
                  key={lbl}
                  className="flex items-center justify-between rounded-lg border border-obsidian-800 bg-obsidian-950/50 px-3 py-2.5 text-slate-500"
                >
                  <span>{lbl}</span>
                  <Lock className="w-3.5 h-3.5" />
                </div>
              ))}
            </div>
          </div>

          {/* All 21 Section Placements */}
          <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">21-Section Placement Controls (Independent ON/OFF)</h2>
            <div className="space-y-4">
              {PLACEMENT_SECTIONS.map((grp) => (
                <div key={grp.group} className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    {grp.group}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                    {grp.items.map((p) => (
                      <label
                        key={p.key}
                        className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 px-3 py-2 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-xs text-amber-300 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to Official Google Test IDs
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {(['android', 'ios'] as const).map((plat) => (
                <div key={plat} className="space-y-2.5 rounded-lg border border-obsidian-800 bg-obsidian-950 p-3.5">
                  <div className="font-bold uppercase text-emerald-400">{plat}</div>
                  {(['appId', 'banner', 'native', 'interstitial', 'rewarded', 'rewardedInterstitial', 'appOpen'] as const).map((field) => (
                    <div key={field}>
                      <label className="block text-slate-400 mb-1">{field}</label>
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

          {/* Diagnostics & Audit History */}
          {diagnostics && (
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-2 text-xs">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Hard-Blocked Prohibited Screens &amp; Reporting Status
              </h2>
              <p className="text-slate-400 font-mono">
                {(diagnostics.prohibitedScreens || []).join(', ')}
              </p>
              <p className="text-amber-300">
                Reporting API Connected: {diagnostics.reportingConnected ? 'YES' : 'NO (Impressions/Revenue reported only after connecting real AdMob Reporting API)'}
              </p>
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="rounded-xl border border-obsidian-700 bg-obsidian-900 p-5 space-y-2 text-xs">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                Configuration Audit History
              </h2>
              {auditLogs.slice(0, 8).map((log) => (
                <div key={log._id} className="flex justify-between text-slate-400 border-b border-obsidian-800 pb-1">
                  <span className="font-mono text-emerald-300">{log.action}</span>
                  <span>{new Date(log.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          <button
            onClick={() => handleSave()}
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
