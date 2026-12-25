import React, { useCallback, useEffect, useState } from 'react';
import { FolderKanban, Plus, Loader2, Upload, Pencil, Download, Share2 } from 'lucide-react';
import { api, resolveMediaUrl } from '../services/api';

export const MarketingMaterialsManagement: React.FC = () => {
  const [materials, setMaterials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'POSTER' | 'VIDEO' | 'PDF' | 'CAPTION_TEMPLATE'>('POSTER');
  const [topic, setTopic] = useState<'REFERRAL' | 'BRAND' | 'TRAINING' | 'PROMOTION' | 'PRODUCT'>('REFERRAL');
  const [language, setLanguage] = useState<'en' | 'hi' | 'bilingual'>('en');
  const [fileUrl, setFileUrl] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [shareCaptionTemplate, setShareCaptionTemplate] = useState(
    'Join me on ADPAYON with referral code {{REFERRAL_CODE}}! Register now: {{REFERRAL_LINK}}'
  );
  const [includeReferralQr, setIncludeReferralQr] = useState(true);
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'ARCHIVED'>('PUBLISHED');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listMarketingMaterials();
      setMaterials(res.data?.materials || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load marketing materials');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadCampaignMedia(file);
      setFileUrl(uploaded.url);
      setMimeType(uploaded.mimeType || file.type || '');
      if (uploaded.mediaType === 'PDF') setCategory('PDF');
      else if (uploaded.mediaType === 'VIDEO') setCategory('VIDEO');
      else setCategory('POSTER');
      setMsg(`Uploaded ${file.name} successfully.`);
    } catch (err: any) {
      setError(err?.message || 'File upload failed');
    } finally {
      setUploading(false);
    }
  };

  const openEdit = (m: any) => {
    setEditingId(m.id);
    setTitle(m.title || '');
    setDescription(m.description || '');
    setCategory(m.category || 'POSTER');
    setTopic(m.topic || 'REFERRAL');
    setLanguage(m.language || 'en');
    setFileUrl(m.fileUrl || '');
    setMimeType(m.mimeType || '');
    setShareCaptionTemplate(m.shareCaptionTemplate || '');
    setIncludeReferralQr(m.includeReferralQr !== false);
    setStatus(m.status || 'PUBLISHED');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        topic,
        language,
        fileUrl: fileUrl.trim(),
        mimeType,
        shareCaptionTemplate: shareCaptionTemplate.trim(),
        includeReferralQr,
        status,
      };
      if (editingId) {
        await api.updateMarketingMaterial(editingId, payload);
        setMsg('Material updated.');
      } else {
        await api.createMarketingMaterial(payload);
        setMsg('Material published.');
      }
      setShowForm(false);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save material');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <FolderKanban className="w-6 h-6 text-emerald-400" />
            Marketing Materials Kit
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload brand posters, promo videos, PDF pitch decks, and referral caption templates.
          </p>
        </div>
        <button
          onClick={() => {
            setEditingId(null);
            setTitle('');
            setDescription('');
            setFileUrl('');
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          <Plus className="w-4 h-4" /> Add Material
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

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Material Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Official ADPAYON Brand Poster"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="DRAFT">DRAFT</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="POSTER">POSTER (Image)</option>
                <option value="VIDEO">VIDEO (MP4/WebM)</option>
                <option value="PDF">PDF Brochure / Deck</option>
                <option value="CAPTION_TEMPLATE">CAPTION_TEMPLATE</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Topic &amp; Language</label>
              <div className="flex gap-2">
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value as any)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="REFERRAL">REFERRAL</option>
                  <option value="BRAND">BRAND</option>
                  <option value="TRAINING">TRAINING</option>
                  <option value="PROMOTION">PROMOTION</option>
                  <option value="PRODUCT">PRODUCT</option>
                </select>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as any)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="en">EN</option>
                  <option value="hi">HI</option>
                  <option value="bilingual">EN+HI</option>
                </select>
              </div>
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={includeReferralQr}
                  onChange={(e) => setIncludeReferralQr(e.target.checked)}
                />
                Show personal Referral QR
              </label>
            </div>
            <div className="md:col-span-3 flex flex-wrap gap-2 items-center">
              <input
                value={fileUrl}
                onChange={(e) => setFileUrl(e.target.value)}
                placeholder="File URL (/api/media/...) or upload PNG/JPG/MP4/PDF"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-xs text-white cursor-pointer">
                <Upload className="w-4 h-4" />
                {uploading ? 'Uploading...' : 'Upload Poster / Video / PDF'}
                <input
                  type="file"
                  accept="image/*,video/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadFile(f);
                  }}
                />
              </label>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs text-slate-300 mb-1">
                Share Caption Template (supports {'{{NAME}}'}, {'{{REFERRAL_CODE}}'}, {'{{REFERRAL_LINK}}'})
              </label>
              <textarea
                rows={2}
                value={shareCaptionTemplate}
                onChange={(e) => setShareCaptionTemplate(e.target.value)}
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
              {editingId ? 'Save Material' : 'Publish Material'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading...
        </div>
      ) : (
        <div className="grid gap-3">
          {materials.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{m.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">{m.category}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{m.status}</span>
                </div>
                <p className="text-xs text-slate-400">
                  <Download className="w-3.5 h-3.5 inline mr-1" />
                  {m.downloadCount} downloads • <Share2 className="w-3.5 h-3.5 inline mx-1" />
                  {m.shareCount} shares
                  {m.fileUrl ? (
                    <a
                      href={resolveMediaUrl(m.fileUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 ml-2 hover:underline"
                    >
                      Open Asset
                    </a>
                  ) : null}
                </p>
              </div>
              <button
                onClick={() => openEdit(m)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
