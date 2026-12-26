import React, { useEffect, useState } from 'react';
import { Sliders, Save, Loader2, Lock, FileText } from 'lucide-react';
import { api } from '../services/api';

const FLAG_META: Array<{ key: string; label: string; desc: string }> = [
  { key: 'socialMediaEnabled', label: 'Social Media Department', desc: 'Social tasks, proof upload, badges & streaks' },
  { key: 'businessPromotionEnabled', label: 'Business Promotion Portal', desc: 'Customer advertiser enrollment & campaign requests' },
  { key: 'academyEnabled', label: 'ADPAYON Academy', desc: 'Courses, lessons, quizzes, certificates & course rewards' },
  { key: 'marketingMaterialsEnabled', label: 'Marketing Materials Kit', desc: 'Posters, promo videos, PDFs & personalized QR captions' },
  { key: 'financialCatalogueEnabled', label: 'Financial Product Catalogue (Preview)', desc: 'Preview-only financial catalogue & lead inquiry capture' },
  { key: 'liveMeetingsDownlineHostEnabled', label: 'Downline Leader Meeting Hosting', desc: 'Allow verified downline leaders to host manual Zoom/Meet sessions' },
];

export const FeatureControlsManagement: React.FC = () => {
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [aboutUs, setAboutUs] = useState<any>(null);
  const [aboutLang, setAboutLang] = useState<'en' | 'hi'>('en');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAbout, setSavingAbout] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .getAdminConfig()
      .then((res) => {
        setFlags(res.data?.featureFlags || {});
        if (res.data?.aboutUs) setAboutUs(res.data.aboutUs);
      })
      .catch((e: any) => setErr(e?.message || 'Failed to load feature controls'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      await api.updateAdminConfigFeatureFlags(flags);
      setMsg('Feature visibility flags saved and audit-logged.');
    } catch (e: any) {
      setErr(e?.message || 'Failed to update module visibility');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAboutUs = async () => {
    if (!aboutUs) return;
    setSavingAbout(true);
    setMsg('');
    setErr('');
    try {
      const res = await api.updateAdminAboutUs(aboutUs);
      if (res.data?.aboutUs) setAboutUs(res.data.aboutUs);
      setMsg('Bilingual About Us content saved and audit-logged.');
    } catch (e: any) {
      setErr(e?.message || 'Failed to save About Us content');
    } finally {
      setSavingAbout(false);
    }
  };

  const activeLocale = aboutUs?.[aboutLang];

  const updateLocaleField = (field: 'tagline' | 'overview' | 'mission' | 'payoutDisclosure', value: string) => {
    setAboutUs((prev: any) => ({
      ...prev,
      [aboutLang]: {
        ...prev[aboutLang],
        [field]: value,
      },
    }));
  };

  const updateSectionField = (idx: number, field: 'title' | 'description', value: string) => {
    setAboutUs((prev: any) => {
      const nextSections = [...(prev?.[aboutLang]?.sections || [])];
      nextSections[idx] = { ...nextSections[idx], [field]: value };
      return {
        ...prev,
        [aboutLang]: {
          ...prev[aboutLang],
          sections: nextSections,
        },
      };
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Sliders className="w-6 h-6 text-emerald-400" />
          Module Visibility &amp; About Us CMS
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Control customer visibility of modules and manage bilingual (English &amp; Hindi) About Us content centrally.
        </p>
      </div>

      {err && <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">{err}</div>}
      {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">{msg}</div>}

      {loading ? (
        <div className="py-10 flex items-center justify-center text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading module toggles...
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">Feature Visibility Flags</h2>
            {FLAG_META.map((item) => {
              const checked = flags[item.key] !== false;
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-white text-sm">{item.label}</div>
                    <div className="text-xs text-slate-400">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setFlags((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                    className="w-5 h-5 accent-emerald-500"
                  />
                </label>
              );
            })}

            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/40 p-4 opacity-75">
              <div>
                <div className="font-semibold text-slate-300 text-sm flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Scan Direct (Locked Unimplemented)
                </div>
                <div className="text-xs text-slate-500">
                  Kept unimplemented &amp; disabled pending confirmed functional specification.
                </div>
              </div>
              <span className="text-xs font-mono text-amber-400 px-2 py-1 rounded bg-amber-500/10">DISABLED</span>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Visibility Settings
              </button>
            </div>
          </div>

          {activeLocale && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-400" />
                  About Us CMS (8-Level Referral &amp; Platform Modules)
                </h2>
                <div className="flex gap-2">
                  {(['en', 'hi'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setAboutLang(code)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold ${
                        aboutLang === code
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {code === 'en' ? 'English (EN)' : 'Hindi (HI)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Tagline</label>
                  <input
                    type="text"
                    value={activeLocale.tagline || ''}
                    onChange={(e) => updateLocaleField('tagline', e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Platform Overview</label>
                  <textarea
                    rows={2}
                    value={activeLocale.overview || ''}
                    onChange={(e) => updateLocaleField('overview', e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Mission</label>
                  <textarea
                    rows={2}
                    value={activeLocale.mission || ''}
                    onChange={(e) => updateLocaleField('mission', e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Rewards &amp; Withdrawal Disclosure</label>
                  <textarea
                    rows={2}
                    value={activeLocale.payoutDisclosure || ''}
                    onChange={(e) => updateLocaleField('payoutDisclosure', e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>

                <div className="pt-2 space-y-2">
                  <div className="text-xs font-bold text-slate-300">Module Descriptions ({activeLocale.sections?.length || 0})</div>
                  {(activeLocale.sections || []).map((sec: any, idx: number) => (
                    <div key={sec.key} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                      <div className="text-[10px] font-mono text-emerald-400">{sec.key}</div>
                      <input
                        type="text"
                        value={sec.title || ''}
                        onChange={(e) => updateSectionField(idx, 'title', e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white font-semibold"
                      />
                      <textarea
                        rows={2}
                        value={sec.description || ''}
                        onChange={(e) => updateSectionField(idx, 'description', e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveAboutUs}
                  disabled={savingAbout}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
                >
                  {savingAbout ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save About Us Content
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
