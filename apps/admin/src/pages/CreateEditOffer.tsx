import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Image as ImageIcon, Loader2, Save, Trash2, Upload } from 'lucide-react';
import { api, resolveMediaUrl } from '../services/api';
import { Category, OfferContent, OfferStatus } from '../types';

function slugifyOfferName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 120);
  return base || `offer-${Date.now().toString(36)}`;
}

export const CreateEditOffer: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);

  const [isLoading, setIsLoading] = useState(isEditing);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [existingOffer, setExistingOffer] = useState<any>(null);

  // 8 Focused Form Fields
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [rewardPoints, setRewardPoints] = useState<string>('50');
  const [verificationMode, setVerificationMode] = useState<'MANUAL_PROOF' | 'OFFER18_TRACKED'>('MANUAL_PROOF');
  const [howToCompleteText, setHowToCompleteText] = useState('');
  const [termsText, setTermsText] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  // Offer18 Tracking Fields (shown ONLY when verificationMode === 'OFFER18_TRACKED')
  const [offer18OfferId, setOffer18OfferId] = useState('');
  const [offer18TrackingUrl, setOffer18TrackingUrl] = useState('');
  const [offer18ClickParam, setOffer18ClickParam] = useState('aff_click_id');
  const [offer18ExpectedEvent, setOffer18ExpectedEvent] = useState('');

  useEffect(() => {
    const init = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const catRes = await api.listCategories();
        if (!catRes?.success || !Array.isArray(catRes.data)) {
          throw new Error('Failed to load categories.');
        }
        const cats = catRes.data;
        setCategories(cats);
        if (!categoryId && cats.length > 0) {
          setCategoryId(cats[0].id);
        }

        if (isEditing && id) {
          const offerRes = await api.getOffer(id);
          if (!offerRes?.success || !offerRes.data) {
            throw new Error('Failed to load offer details.');
          }
          const o: any = offerRes.data;
          setExistingOffer(o);
          setTitle(o.title || '');
          setCategoryId(o.categoryId || (cats[0]?.id ?? ''));
          setRewardPoints(String(o.rewardPoints ?? 0));
          setVerificationMode(o.verificationMode === 'OFFER18_TRACKED' ? 'OFFER18_TRACKED' : 'MANUAL_PROOF');
          setTargetUrl(o.completionConditions?.targetUrl || o.offer18?.trackingUrlTemplate || '');
          setHowToCompleteText(Array.isArray(o.instructions) ? o.instructions.join('\n') : '');

          const combinedTerms = [
            ...(Array.isArray(o.content?.eligibility) ? o.content.eligibility : []),
            ...(Array.isArray(o.content?.terms) ? o.content.terms : []),
          ];
          setTermsText(combinedTerms.join('\n'));
          setLogoUrl(o.content?.logoUrl || '');

          if (o.offer18) {
            setOffer18OfferId(o.offer18.offerId || '');
            setOffer18TrackingUrl(o.offer18.trackingUrlTemplate || '');
            setOffer18ClickParam(o.offer18.clickParamName || 'aff_click_id');
            setOffer18ExpectedEvent(o.offer18.expectedEvent || '');
          }
        }
      } catch (err: any) {
        setError(err?.message || 'Unable to load offer form.');
      } finally {
        setIsLoading(false);
      }
    };
    init();
  }, [id, isEditing]);

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      setUploadingLogo(true);
      setError(null);
      const uploaded = await api.uploadCampaignMedia(file);
      setLogoUrl(uploaded.url);
    } catch (err: any) {
      setError(err?.message || 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (targetStatus: OfferStatus) => {
    if (!title.trim() || title.trim().length < 2) {
      setError('Offer Name is required.');
      return;
    }
    if (!categoryId) {
      setError('Category is required.');
      return;
    }
    const points = Math.max(0, Math.floor(Number(rewardPoints) || 0));
    const parsedInstructions = howToCompleteText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedTerms = termsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (verificationMode === 'OFFER18_TRACKED' && !offer18TrackingUrl.trim() && !targetUrl.trim()) {
      setError('Offer18 Tracking URL Template is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      // Preserve existing saved offer data while updating the simplified fields
      const prevContent: OfferContent = existingOffer?.content ? { ...existingOffer.content } : {};
      const nextContent: OfferContent = {
        ...prevContent,
        logoUrl: logoUrl.trim() || undefined,
        terms: parsedTerms,
        // Avoid duplicating previously merged eligibility lines when termsText already includes them
        eligibility: [],
      };

      const autoSlug = existingOffer?.slug || `${slugifyOfferName(title)}-${Date.now().toString(36)}`;
      const fallbackDesc =
        existingOffer?.description ||
        parsedInstructions[0] ||
        `Complete ${title.trim()} to earn ${points} Points.`;
      const safeDesc = fallbackDesc.trim().length >= 5 ? fallbackDesc.trim() : `${fallbackDesc.trim()} Offer`;

      const effectiveTargetUrl =
        verificationMode === 'OFFER18_TRACKED'
          ? offer18TrackingUrl.trim() || targetUrl.trim()
          : targetUrl.trim();

      const payload: Record<string, any> = {
        ...(existingOffer?.displayOrder !== undefined ? { displayOrder: existingOffer.displayOrder } : {}),
        ...(existingOffer?.expiresAt ? { expiresAt: existingOffer.expiresAt } : {}),
        ...(existingOffer?.bannerUrl ? { bannerUrl: existingOffer.bannerUrl } : {}),
        ...(Array.isArray(existingOffer?.images) ? { images: existingOffer.images } : {}),
        ...(existingOffer?.additionalNotes ? { additionalNotes: existingOffer.additionalNotes } : {}),
        ...(Array.isArray(existingOffer?.trainingLinks) ? { trainingLinks: existingOffer.trainingLinks } : {}),
        ...(Array.isArray(existingOffer?.faqs) ? { faqs: existingOffer.faqs } : {}),
        title: title.trim(),
        slug: autoSlug,
        categoryId,
        description: safeDesc,
        rewardPoints: points,
        status: targetStatus,
        instructions: parsedInstructions,
        content: nextContent,
        verificationMode,
        ...(verificationMode === 'OFFER18_TRACKED'
          ? {
              offer18: {
                offerId: offer18OfferId.trim() || undefined,
                trackingUrlTemplate: offer18TrackingUrl.trim() || targetUrl.trim(),
                clickParamName: offer18ClickParam.trim() || 'aff_click_id',
                expectedEvent: offer18ExpectedEvent.trim().toLowerCase() || undefined,
              },
            }
          : {}),
        completionConditions: {
          ...(existingOffer?.completionConditions || {}),
          actionType: existingOffer?.completionConditions?.actionType || 'APP_INSTALL',
          targetUrl: effectiveTargetUrl || undefined,
          requiresProof: verificationMode === 'MANUAL_PROOF',
          completionCodeRequired:
            verificationMode === 'MANUAL_PROOF'
              ? Boolean(existingOffer?.completionConditions?.completionCodeRequired)
              : false,
        },
      };

      if (isEditing && id) {
        await api.updateOffer(id, payload);
      } else {
        await api.createOffer(payload);
      }

      navigate('/offers');
    } catch (err: any) {
      setError(err?.message || 'Failed to save offer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-emerald-500">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-12">
      <div className="flex items-center gap-3 border-b border-obsidian-800 pb-4">
        <button
          type="button"
          onClick={() => navigate('/offers')}
          className="p-2 rounded-lg bg-obsidian-800 text-slate-300 hover:text-white transition"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-black text-white tracking-wide">
            {isEditing ? 'Edit Offer' : 'Create Offer'}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure offer details, verification mode, instructions, and Points reward.
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3.5 rounded-xl flex items-center gap-2.5 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-obsidian-900 border border-obsidian-700/60 rounded-2xl p-6 space-y-5">
        {/* 1. Offer Name */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Offer Name *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Groww Demat Account"
            className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
          />
        </div>

        {/* 2. App / Offer Link */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">App / Offer Link</label>
          <input
            type="url"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://play.google.com/store/apps/details?id=..."
            className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
          />
        </div>

        {/* 3. Category & 4. Reward Points */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Category *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Reward Points *</label>
            <input
              type="number"
              min={0}
              value={rewardPoints}
              onChange={(e) => setRewardPoints(e.target.value)}
              className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
            />
          </div>
        </div>

        {/* 5. Verification */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Verification *</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setVerificationMode('MANUAL_PROOF')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-bold transition ${
                verificationMode === 'MANUAL_PROOF'
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-obsidian-950 border-obsidian-700 text-slate-400 hover:text-white'
              }`}
            >
              Manual Screenshot
            </button>
            <button
              type="button"
              onClick={() => setVerificationMode('OFFER18_TRACKED')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-bold transition ${
                verificationMode === 'OFFER18_TRACKED'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-obsidian-950 border-obsidian-700 text-slate-400 hover:text-white'
              }`}
            >
              Offer18
            </button>
          </div>
        </div>

        {/* Offer18 Required Tracking Fields (hidden for Manual Screenshot) */}
        {verificationMode === 'OFFER18_TRACKED' && (
          <div className="bg-obsidian-950/70 border border-amber-500/30 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Offer18 Offer ID</label>
                <input
                  type="text"
                  value={offer18OfferId}
                  onChange={(e) => setOffer18OfferId(e.target.value)}
                  placeholder="e.g. 12345"
                  className="w-full bg-obsidian-900 border border-obsidian-700 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Click Param Name</label>
                <input
                  type="text"
                  value={offer18ClickParam}
                  onChange={(e) => setOffer18ClickParam(e.target.value)}
                  placeholder="aff_click_id"
                  className="w-full bg-obsidian-900 border border-obsidian-700 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Tracking URL Template *</label>
              <input
                type="url"
                value={offer18TrackingUrl}
                onChange={(e) => setOffer18TrackingUrl(e.target.value)}
                placeholder="https://partner.offer18.com/c?o=...&aff_click_id={aff_click_id}"
                className="w-full bg-obsidian-900 border border-obsidian-700 rounded-lg px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Expected Event (Optional)</label>
              <input
                type="text"
                value={offer18ExpectedEvent}
                onChange={(e) => setOffer18ExpectedEvent(e.target.value)}
                placeholder="e.g. install or registration"
                className="w-full bg-obsidian-900 border border-obsidian-700 rounded-lg px-3 py-2 text-white text-sm"
              />
            </div>
          </div>
        )}

        {/* 6. How to Complete */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">How to Complete</label>
          <textarea
            rows={4}
            value={howToCompleteText}
            onChange={(e) => setHowToCompleteText(e.target.value)}
            placeholder="Har step nayi line mein likhein..."
            className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
          />
        </div>

        {/* 7. Terms & Eligibility (Optional) */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Terms & Eligibility <span className="text-slate-500">(Optional)</span>
          </label>
          <textarea
            rows={3}
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            placeholder="New users only, valid mobile number required..."
            className="w-full bg-obsidian-950 border border-obsidian-700 rounded-lg px-3.5 py-2.5 text-white text-sm"
          />
        </div>

        {/* 8. App Logo (Optional Upload) */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            App Logo <span className="text-slate-500">(Optional)</span>
          </label>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl bg-obsidian-950 border border-obsidian-700 flex items-center justify-center overflow-hidden">
              {logoUrl ? (
                <img src={resolveMediaUrl(logoUrl)} alt="App Logo" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-6 h-6 text-slate-600" />
              )}
            </div>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-slate-200 text-xs font-semibold cursor-pointer transition">
              {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={uploadingLogo}
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
              />
            </label>

            {logoUrl && (
              <button
                type="button"
                onClick={() => setLogoUrl('')}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            )}
          </div>
        </div>

        {/* Bottom Actions: Save Draft & Publish */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-obsidian-800">
          <button
            type="button"
            disabled={isSubmitting || uploadingLogo}
            onClick={() => handleSave('DRAFT')}
            className="px-4 py-2.5 rounded-lg bg-obsidian-800 hover:bg-obsidian-700 text-slate-200 text-sm font-semibold transition"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={isSubmitting || uploadingLogo}
            onClick={() => handleSave('PUBLISHED')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Publish
          </button>
        </div>
      </div>
    </div>
  );
};
