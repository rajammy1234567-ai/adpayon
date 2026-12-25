import React, { useCallback, useEffect, useState } from 'react';
import {
  Link2,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../services/api';

export const Offer18Management: React.FC = () => {
  const [tab, setTab] = useState<'SETTINGS' | 'OFFERS' | 'CONVERSIONS'>('SETTINGS');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Settings
  const [settings, setSettings] = useState<any>({});
  const [enabled, setEnabled] = useState(false);
  const [accountType, setAccountType] = useState<'AFFILIATE' | 'NETWORK'>('AFFILIATE');
  const [affiliateId, setAffiliateId] = useState('');
  const [mid, setMid] = useState('');
  const [apiUrl, setApiUrl] = useState('https://api.offer18.com/api/af/offers');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [secretKeyInput, setSecretKeyInput] = useState('');
  const [postbackSecretInput, setPostbackSecretInput] = useState('');
  const [onlyIncentivizedAuthorized, setOnlyIncentivizedAuthorized] = useState(true);
  const [allowedCountriesText, setAllowedCountriesText] = useState('IN');
  const [allowedDevicesText, setAllowedDevicesText] = useState('ANDROID, IOS');
  const [dailyConversionCap, setDailyConversionCap] = useState('0');
  const [connStatus, setConnStatus] = useState<any>(null);

  // Catalog, Imported & Conversions
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [remoteOffers, setRemoteOffers] = useState<any[]>([]);
  const [importedOffers, setImportedOffers] = useState<any[]>([]);
  const [conversions, setConversions] = useState<any[]>([]);
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [convFilter, setConvFilter] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [setRes, stRes, impRes, convRes, catRes] = await Promise.all([
        api.getOffer18Settings(),
        api.getOffer18ConnectionStatus(),
        api.listImportedOffer18Offers(),
        api.getOffer18ConversionsAndReport(convFilter),
        api.listCategories().catch(() => ({ data: [] })),
      ]);
      const cfg = setRes.data || {};
      setSettings(cfg);
      setEnabled(Boolean(cfg.enabled));
      setAccountType(cfg.accountType === 'NETWORK' ? 'NETWORK' : 'AFFILIATE');
      setAffiliateId(cfg.affiliateId || '');
      setMid(cfg.mid || '');
      setApiUrl(cfg.apiUrl || 'https://api.offer18.com/api/af/offers');
      setOnlyIncentivizedAuthorized(cfg.onlyIncentivizedAuthorized !== false);
      setAllowedCountriesText((cfg.allowedCountries || ['IN']).join(', '));
      setAllowedDevicesText((cfg.allowedDevices || ['ANDROID', 'IOS']).join(', '));
      setDailyConversionCap(String(cfg.dailyConversionCap ?? 0));
      setConnStatus(stRes.data || null);
      setImportedOffers(impRes.data?.offers || []);
      setConversions(convRes.data?.conversions || []);
      setReconciliation(convRes.data?.reconciliation || null);
      const cats = Array.isArray((catRes as any).data) ? (catRes as any).data : [];
      setCategories(cats);
      if (!selectedCategoryId && cats[0]?.id) {
        setSelectedCategoryId(cats[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Offer18 management');
    } finally {
      setLoading(false);
    }
  }, [convFilter, selectedCategoryId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const payload: any = {
        enabled,
        accountType,
        affiliateId: affiliateId.trim(),
        mid: mid.trim(),
        apiUrl: apiUrl.trim(),
        onlyIncentivizedAuthorized,
        allowedCountries: allowedCountriesText
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
        allowedDevices: allowedDevicesText
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
        dailyConversionCap: Math.max(0, Number(dailyConversionCap) || 0),
      };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();
      if (secretKeyInput.trim()) payload.secretKey = secretKeyInput.trim();
      if (postbackSecretInput.trim()) payload.postbackSecret = postbackSecretInput.trim();

      await api.updateOffer18Settings(payload);
      setApiKeyInput('');
      setSecretKeyInput('');
      setPostbackSecretInput('');
      setMsg('Offer18 settings saved.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to save Offer18 settings');
    } finally {
      setSaving(false);
    }
  };

  const handleFetchRemote = async () => {
    setSyncing(true);
    setError('');
    setMsg('');
    try {
      const res = await api.fetchOffer18Offers();
      const items = Array.isArray(res.data) ? res.data : [];
      setRemoteOffers(items);
      setMsg(`Fetched ${items.length} authorized incentivized offers from Offer18.`);
      setTab('OFFERS');
    } catch (err: any) {
      setError(err?.message || 'Offer18 sync blocked or disabled');
    } finally {
      setSyncing(false);
    }
  };

  const handleImportOffer = async (o: any) => {
    if (!selectedCategoryId) {
      setError('Select a target category before importing an Offer18 offer.');
      return;
    }
    setError('');
    setMsg('');
    try {
      await api.importOffer18Offer({
        offer18OfferId: String(o.offerId || o.offer18OfferId || ''),
        categoryId: selectedCategoryId,
        title: o.title || o.name,
        description: o.description || 'Imported Offer18 partner task',
        trackingUrlTemplate: o.trackingUrlTemplate || o.click_url || 'https://example.com',
        advertiserPayout: Number(o.advertiserPayout || 0),
        advertiserCurrency: o.advertiserCurrency || 'INR',
        rewardPoints: 0,
        isIncentivizedAuthorized: Boolean(o.isIncentivizedAuthorized),
        allowedCountries: o.allowedCountries || ['IN'],
        allowedDevices: o.allowedDevices || ['ANDROID', 'IOS'],
        status: 'DRAFT',
      });
      setMsg(`Imported Offer18 #${o.offerId || o.offer18OfferId} as DRAFT.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Import failed');
    }
  };

  const handleUpdateImported = async (id: string, patch: any) => {
    setError('');
    setMsg('');
    try {
      await api.updateImportedOffer18Offer(id, patch);
      setMsg('Imported Offer18 offer updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Update failed');
    }
  };

  const summaryStats = reconciliation
    ? [
        { label: 'Clicked', val: reconciliation.CLICKED?.count || 0 },
        { label: 'Pending', val: reconciliation.PENDING?.count || 0 },
        { label: 'Approved', val: reconciliation.APPROVED?.count || 0 },
        {
          label: 'Reversed/Rej',
          val: (reconciliation.REJECTED?.count || 0) + (reconciliation.CANCELLED?.count || 0),
        },
        { label: 'Points Awarded', val: reconciliation.APPROVED?.totalRewardCoins || 0 },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Link2 className="w-6 h-6 text-emerald-400" />
            Offer18 Affiliate Integration
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Official Offer18 Affiliate API &amp; S2S postback adapter, incentivized traffic enforcement, and conversion reconciliation.
          </p>
        </div>
        <button
          onClick={handleFetchRemote}
          disabled={syncing || !enabled}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm"
        >
          {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Sync Offer18 Offers
        </button>
      </div>

      {connStatus && (
        <div
          className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
            connStatus.enabled
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-amber-500/40 bg-amber-500/10'
          }`}
        >
          <div className="flex items-center gap-3 text-sm">
            {connStatus.enabled ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div>
              <p className="font-semibold text-white">
                Provider Status: {connStatus.status || (connStatus.enabled ? 'READY' : 'DISABLED')}
              </p>
              <p className="text-xs text-slate-300">
                Credentials Configured: {connStatus.configured ? 'Yes' : 'No'} • Postback Auth:{' '}
                {connStatus.hasPostbackSecret ? 'Secret Configured' : 'Unconfigured'} • Account Mode:{' '}
                {connStatus.accountType || 'AFFILIATE'}
              </p>
            </div>
          </div>
          {settings.postbackUrlTemplate && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(settings.postbackUrlTemplate);
                setMsg('S2S Postback URL template copied to clipboard.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Postback URL
            </button>
          )}
        </div>
      )}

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

      <div className="flex gap-2 border-b border-slate-800 pb-3">
        {[
          { key: 'SETTINGS', label: 'Provider Settings' },
          { key: 'OFFERS', label: `Imported Offers (${importedOffers.length})` },
          { key: 'CONVERSIONS', label: `Conversions & Reconciliation (${conversions.length})` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as any)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold ${
              tab === t.key
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading Offer18 workspace...
        </div>
      ) : tab === 'SETTINGS' ? (
        <form onSubmit={handleSaveSettings} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-white">Server Credentials &amp; Guards</h2>
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Enable Offer18 Integration
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Offer18 Account Mode</label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="AFFILIATE">AFFILIATE (aid + mid + key)</option>
                <option value="NETWORK">NETWORK (mid + key + secret)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Merchant / Network ID (mid)</label>
              <input
                value={mid}
                onChange={(e) => setMid(e.target.value)}
                placeholder="e.g. 1"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Offer18 Affiliate ID (aid)</label>
              <input
                value={affiliateId}
                onChange={(e) => setAffiliateId(e.target.value)}
                placeholder="e.g. 12345"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                API Key ({settings.apiKeyMasked || 'Not set'})
              </label>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Leave blank to keep existing server key"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Network Secret Key ({settings.secretKeyMasked || 'Not set'})
              </label>
              <input
                type="password"
                value={secretKeyInput}
                onChange={(e) => setSecretKeyInput(e.target.value)}
                placeholder="Optional (NETWORK mode)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                S2S Postback Secret ({settings.postbackSecretMasked || 'Not set'})
              </label>
              <input
                type="password"
                value={postbackSecretInput}
                onChange={(e) => setPostbackSecretInput(e.target.value)}
                placeholder="Leave blank to keep existing secret"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">API Endpoint URL</label>
              <input
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Global Daily Conversion Cap (0 = Unlimited)</label>
              <input
                type="number"
                min={0}
                value={dailyConversionCap}
                onChange={(e) => setDailyConversionCap(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Allowed Countries (ISO comma separated)</label>
              <input
                value={allowedCountriesText}
                onChange={(e) => setAllowedCountriesText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Allowed Devices</label>
              <input
                value={allowedDevicesText}
                onChange={(e) => setAllowedDevicesText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={onlyIncentivizedAuthorized}
              onChange={(e) => setOnlyIncentivizedAuthorized(e.target.checked)}
            />
            Enforce Incentivized Traffic Authorization ONLY (blocks non-incentive offers from sync/click)
          </label>

          {settings.postbackUrlTemplate && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <p className="text-[11px] font-semibold text-slate-400 mb-1">S2S Postback Callback Template:</p>
              <code className="text-xs text-emerald-300 break-all">{settings.postbackUrlTemplate}</code>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Offer18 Configuration
            </button>
          </div>
        </form>
      ) : tab === 'OFFERS' ? (
        <div className="space-y-4">
          {categories.length > 0 && (
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-300">Default Category for Imported Offers:</label>
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
              >
                {categories.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {remoteOffers.length > 0 && (
            <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-4 space-y-3">
              <h3 className="text-sm font-semibold text-emerald-300">Synced Remote Offer18 Catalog</h3>
              <div className="grid gap-2">
                {remoteOffers.map((ro) => (
                  <div key={ro.offerId} className="rounded-xl border border-slate-800 bg-slate-950 p-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        #{ro.offerId} — {ro.title}
                      </p>
                      <p className="text-xs text-slate-400">
                        Payout: {ro.advertiserPayout} {ro.advertiserCurrency} • Countries: {(ro.allowedCountries || []).join(', ')}
                      </p>
                    </div>
                    <button
                      onClick={() => handleImportOffer(ro)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> Import Draft
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {importedOffers.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No Offer18 offers imported yet. Configure Offer18 credentials and sync authorized offers when ready.
            </div>
          ) : (
            <div className="grid gap-3">
              {importedOffers.map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{o.title}</span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        O18 #{o.offer18?.offerId || 'N/A'}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        {o.rewardPoints} PTS
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                        {o.status}
                      </span>
                      {o.offer18?.isIncentivizedAuthorized && (
                        <span className="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          Incentivized Approved
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">
                      Payout: {o.offer18?.advertiserPayout || 0} {o.offer18?.advertiserCurrency || 'INR'} • Countries:{' '}
                      {(o.offer18?.allowedCountries || ['IN']).join(', ')} • Daily Cap: {o.offer18?.dailyCap || 0}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        const nextPts = Number(
                          window.prompt('Set customer reward points:', String(o.rewardPoints || 0))
                        );
                        if (!Number.isNaN(nextPts) && nextPts >= 0) {
                          handleUpdateImported(o.id, { rewardPoints: Math.round(nextPts) });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" /> Set Points
                    </button>
                    <button
                      onClick={() =>
                        handleUpdateImported(o.id, {
                          status: o.status === 'PUBLISHED' ? 'PAUSED' : 'PUBLISHED',
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-xs font-semibold text-emerald-300"
                    >
                      {o.status === 'PUBLISHED' ? 'Pause' : 'Publish'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {summaryStats.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {summaryStats.map((stat) => (
                <div key={stat.label} className="rounded-xl border border-slate-800 bg-slate-900 p-3">
                  <p className="text-[11px] text-slate-400">{stat.label}</p>
                  <p className="text-lg font-bold text-white">{stat.val}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            {['', 'CLICKED', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].map((st) => (
              <button
                key={st || 'ALL'}
                onClick={() => setConvFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  convFilter === st
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {st || 'ALL'}
              </button>
            ))}
          </div>

          {conversions.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No Offer18 click/conversion events recorded yet.
            </div>
          ) : (
            <div className="grid gap-2">
              {conversions.map((c: any) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs flex flex-wrap justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-white">{c.clickId}</span> •{' '}
                    <span className="text-slate-300">{c.offer?.title || c.offer18OfferId}</span> • User:{' '}
                    <span className="text-slate-300">{c.user?.mobile || 'N/A'}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-amber-300 font-semibold">
                      Payout: {c.advertiserPayout || 0} • {c.rewardCoins || 0} PTS
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">{c.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
