import React, { useEffect, useState } from 'react';
import { api, resolveMediaUrl } from '../services/api';
import {
  Plus,
  Edit2,
  Trash2,
  Loader2,
  Upload,
  CheckCircle2,
  PauseCircle,
  Image as ImageIcon,
  Video as VideoIcon,
  Link2,
} from 'lucide-react';

type Placement = 'HOME_CAROUSEL' | 'HOME_SPONSORED';
type MediaType = 'IMAGE' | 'VIDEO';
type ClickMode = 'NONE' | 'INTERNAL_SCREEN' | 'OFFER' | 'EXTERNAL_URL';
type BannerStatus = 'PUBLISHED' | 'PAUSED' | 'DRAFT';

interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  mediaUrl?: string;
  mediaType?: MediaType;
  placements?: string[];
  destinationType?: string;
  targetOfferId?: string;
  targetScreen?: string;
  destinationUrl?: string;
  status?: BannerStatus;
  active: boolean;
  displayOrder: number;
  clicksCount: number;
  createdAt: string;
}

const INTERNAL_SCREENS = [
  { value: 'DailyQuiz', label: 'Daily Quiz' },
  { value: 'SpinWheel', label: 'Spin Wheel' },
  { value: 'ScratchEarn', label: 'Scratch & Win' },
  { value: 'FreePuzzle', label: 'Photo Puzzle' },
  { value: 'GameZone', label: 'Game Zone' },
  { value: 'VideoWall', label: 'Watch Video' },
  { value: 'NewsTasks', label: 'Read News' },
  { value: 'ReferralInvite', label: 'Refer & Earn' },
  { value: 'Offers', label: 'Offers Tab' },
];

export const BannersManagement: React.FC = () => {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [offers, setOffers] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);

  const [placement, setPlacement] = useState<Placement>('HOME_CAROUSEL');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('IMAGE');
  const [uploading, setUploading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [clickMode, setClickMode] = useState<ClickMode>('NONE');
  const [targetScreen, setTargetScreen] = useState('DailyQuiz');
  const [targetOfferId, setTargetOfferId] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');

  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [bRes, oRes] = await Promise.all([
        api.listBanners(),
        api.listOffers().catch(() => ({ data: [] })),
      ]);
      if (bRes.success) setBanners(bRes.data || []);
      const rawOffers = Array.isArray((oRes as any)?.data)
        ? (oRes as any).data
        : (oRes as any)?.data?.items || [];
      const offerList = rawOffers
        .filter((o: any) => o.status === 'PUBLISHED' || o.active)
        .map((o: any) => ({ id: o.id, title: o.title }));
      setOffers(offerList);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load banners');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const resetForm = () => {
    setPlacement('HOME_CAROUSEL');
    setMediaUrl('');
    setMediaType('IMAGE');
    setClickMode('NONE');
    setTargetScreen('DailyQuiz');
    setTargetOfferId(offers[0]?.id || '');
    setDestinationUrl('');
    setIsPublished(true);
  };

  const openCreate = () => {
    setEditingBanner(null);
    resetForm();
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (b: Banner) => {
    setEditingBanner(b);
    const p = b.placements?.includes('HOME_CAROUSEL') ? 'HOME_CAROUSEL' : 'HOME_SPONSORED';
    setPlacement(p);
    const url = b.mediaUrl || b.imageUrl || '';
    setMediaUrl(url);
    setMediaType(b.mediaType || (/\.(mp4|webm|mov)(\?|$)/i.test(url) ? 'VIDEO' : 'IMAGE'));

    if (b.destinationType === 'INTERNAL_SCREEN' && b.targetScreen) {
      setClickMode('INTERNAL_SCREEN');
      setTargetScreen(b.targetScreen);
    } else if (b.destinationType === 'OFFER' && b.targetOfferId) {
      setClickMode('OFFER');
      setTargetOfferId(b.targetOfferId);
    } else if (b.destinationType === 'EXTERNAL_URL' && b.destinationUrl) {
      setClickMode('EXTERNAL_URL');
      setDestinationUrl(b.destinationUrl);
    } else {
      setClickMode('NONE');
      setDestinationUrl('');
    }

    setIsPublished((b.status || (b.active ? 'PUBLISHED' : 'PAUSED')) === 'PUBLISHED');
    setError(null);
    setModalOpen(true);
  };

  const handleUploadMedia = async (file?: File | null) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await api.uploadCampaignMedia(file);
      if (uploaded?.url) {
        setMediaUrl(uploaded.url);
        setMediaType(uploaded.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE');
        setPreviewError(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Media upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!mediaUrl.trim()) {
      setError('Please upload a photo or video first.');
      return;
    }
    if (clickMode === 'EXTERNAL_URL' && !destinationUrl.trim().startsWith('https://')) {
      setError('External URL must start with https://');
      return;
    }
    if (clickMode === 'OFFER' && !targetOfferId) {
      setError('Please select an offer or choose None.');
      return;
    }

    const payload: Record<string, any> = {
      placements: [placement],
      mediaUrl: mediaUrl.trim(),
      imageUrl: mediaUrl.trim(),
      mediaType,
      destinationType: clickMode,
      targetScreen: clickMode === 'INTERNAL_SCREEN' ? targetScreen : '',
      targetOfferId: clickMode === 'OFFER' ? targetOfferId : '',
      destinationUrl: clickMode === 'EXTERNAL_URL' ? destinationUrl.trim() : '',
      status: isPublished ? 'PUBLISHED' : 'PAUSED',
      active: isPublished,
    };

    try {
      setSaving(true);
      if (editingBanner) {
        await api.updateBanner(editingBanner.id, payload);
      } else {
        await api.createBanner(payload);
      }
      setModalOpen(false);
      await fetchData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save banner');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (b: Banner) => {
    const nextPublished = !b.active;
    try {
      await api.updateBanner(b.id, {
        status: nextPublished ? 'PUBLISHED' : 'PAUSED',
        active: nextPublished,
      });
      await fetchData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update status');
    }
  };

  const handleDelete = async (b: Banner) => {
    if (!window.confirm('Delete this banner?')) return;
    try {
      await api.deleteBanner(b.id);
      await fetchData();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete banner');
    }
  };

  const renderClickSummary = (b: Banner) => {
    if (b.destinationType === 'INTERNAL_SCREEN' && b.targetScreen) {
      const found = INTERNAL_SCREENS.find((s) => s.value === b.targetScreen);
      return `App: ${found ? found.label : b.targetScreen}`;
    }
    if (b.destinationType === 'OFFER' && b.targetOfferId) {
      const found = offers.find((o) => o.id === b.targetOfferId);
      return `Offer: ${found ? found.title : b.targetOfferId}`;
    }
    if (b.destinationType === 'EXTERNAL_URL' && b.destinationUrl) {
      return b.destinationUrl;
    }
    return 'Non-clickable';
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Banners</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage Home Top promotions and Sponsored Partner banners (Photo or Video).
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2.5 text-sm font-semibold text-white transition"
        >
          <Plus className="w-4 h-4" />
          Add Banner
        </button>
      </div>

      {error && !modalOpen && (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin mr-2" />
          Loading banners...
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-center">
          <p className="text-slate-300 font-medium">No banners yet.</p>
          <p className="text-slate-500 text-sm mt-1">Click &ldquo;Add Banner&rdquo; to upload a photo or video.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {banners.map((b) => {
            const url = b.mediaUrl || b.imageUrl;
            const isVideo = b.mediaType === 'VIDEO' || /\.(mp4|webm|mov)(\?|$)/i.test(url);
            const isHomeTop = b.placements?.includes('HOME_CAROUSEL');

            return (
              <div
                key={b.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/75 overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[2/1] bg-slate-950">
                  {isVideo ? (
                    <video
                      src={resolveMediaUrl(url)}
                      muted
                      loop
                      controls
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={resolveMediaUrl(url)}
                      alt={b.title || 'Banner'}
                      className="w-full h-full object-cover"
                    />
                  )}

                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-1 text-xs font-semibold text-white">
                      {isHomeTop ? 'Home Top' : 'Sponsored Partner'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/90 px-2.5 py-1 text-xs font-semibold text-white">
                      {isVideo ? <VideoIcon className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                      {isVideo ? 'Video' : 'Photo'}
                    </span>
                  </div>

                  <div className="absolute top-3 right-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        b.active
                          ? 'bg-emerald-500/90 text-white'
                          : 'bg-amber-500/90 text-slate-950'
                      }`}
                    >
                      {b.active ? <CheckCircle2 className="w-3 h-3" /> : <PauseCircle className="w-3 h-3" />}
                      {b.active ? 'Published' : 'Paused'}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                      <Link2 className="w-3.5 h-3.5 shrink-0 text-violet-400" />
                      <span className="truncate">{renderClickSummary(b)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleToggleStatus(b)}
                      className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition"
                    >
                      {b.active ? 'Pause' : 'Publish'}
                    </button>
                    <button
                      onClick={() => openEdit(b)}
                      className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-200 transition"
                      title="Edit"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(b)}
                      className="rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 p-1.5 text-red-400 transition"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-white">
                {editingBanner ? 'Edit Banner' : 'Add Banner'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                Close
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  1. Placement
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPlacement('HOME_CAROUSEL')}
                    className={`rounded-xl border p-3 text-left transition ${
                      placement === 'HOME_CAROUSEL'
                        ? 'border-violet-500 bg-violet-600/20 text-white'
                        : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-sm font-semibold">Home Top</div>
                    <div className="text-xs text-slate-400 mt-0.5">ADPAYON promotion</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlacement('HOME_SPONSORED')}
                    className={`rounded-xl border p-3 text-left transition ${
                      placement === 'HOME_SPONSORED'
                        ? 'border-violet-500 bg-violet-600/20 text-white'
                        : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-sm font-semibold">Sponsored Partner</div>
                    <div className="text-xs text-slate-400 mt-0.5">Business / partner ad</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  2. Photo or Video ({mediaType === 'VIDEO' ? 'Video detected' : 'Photo detected'})
                </label>

                {mediaUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950 aspect-[2/1] mb-2">
                    {previewError ? (
                      <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-rose-300 bg-rose-500/10">
                        {previewError}
                      </div>
                    ) : mediaType === 'VIDEO' ? (
                      <video
                        src={resolveMediaUrl(mediaUrl)}
                        muted
                        loop
                        controls
                        playsInline
                        onError={() => setPreviewError('Video preview failed to load from the API server.')}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={resolveMediaUrl(mediaUrl)}
                        alt="Preview"
                        onError={() => setPreviewError('Image preview failed to load from the API server.')}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                ) : null}

                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 bg-slate-800/50 hover:bg-slate-800 px-4 py-3 text-sm font-medium text-slate-200 cursor-pointer transition">
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-violet-400" />
                      {mediaUrl ? 'Replace Photo or Video' : 'Upload Photo or Video (JPG, PNG, WebP, MP4, WebM)'}
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => handleUploadMedia(e.target.files?.[0])}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  3. Click Link (Optional)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                  {(
                    [
                      ['NONE', 'None'],
                      ['INTERNAL_SCREEN', 'App Screen'],
                      ['OFFER', 'Existing Offer'],
                      ['EXTERNAL_URL', 'HTTPS URL'],
                    ] as [ClickMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setClickMode(mode)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                        clickMode === mode
                          ? 'border-violet-500 bg-violet-600/20 text-white'
                          : 'border-slate-700 bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {clickMode === 'INTERNAL_SCREEN' && (
                  <select
                    value={targetScreen}
                    onChange={(e) => setTargetScreen(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white"
                  >
                    {INTERNAL_SCREENS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                )}

                {clickMode === 'OFFER' && (
                  <select
                    value={targetOfferId}
                    onChange={(e) => setTargetOfferId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white"
                  >
                    {offers.length === 0 ? (
                      <option value="">No published offers available</option>
                    ) : (
                      offers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title}
                        </option>
                      ))
                    )}
                  </select>
                )}

                {clickMode === 'EXTERNAL_URL' && (
                  <input
                    type="url"
                    value={destinationUrl}
                    onChange={(e) => setDestinationUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-slate-500"
                  />
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-800/40 px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-white">Status</div>
                  <div className="text-xs text-slate-400">
                    {isPublished ? 'Published (visible on Home)' : 'Paused (hidden from users)'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPublished((v) => !v)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    isPublished ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {isPublished ? 'Published' : 'Paused'}
                </button>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Save Banner
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
