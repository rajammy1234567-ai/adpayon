import { Request, Response } from 'express';
import { SponsoredBanner, ISponsoredBanner } from '../models/SponsoredBanner';

function serializeBanner(b: ISponsoredBanner) {
  const status = b.status || (b.active ? 'PUBLISHED' : 'PAUSED');
  const rawPlacements = b.placements && b.placements.length > 0 ? b.placements : ['HOME_SPONSORED'];
  const placements = rawPlacements.filter((p) => p === 'HOME_CAROUSEL' || p === 'HOME_SPONSORED');
  const resolvedMediaUrl = b.mediaUrl || b.imageUrl;
  const mediaType = b.mediaType || (/\.(mp4|webm|mov)(\?|$)/i.test(resolvedMediaUrl) ? 'VIDEO' : 'IMAGE');
  const destinationType =
    b.destinationType ||
    (b.destinationUrl && b.destinationUrl.startsWith('https://')
      ? 'EXTERNAL_URL'
      : 'NONE');

  return {
    id: b._id.toString(),
    title: b.title,
    campaignName: b.campaignName || b.title,
    companyName: b.companyName || b.sponsorName,
    sponsorName: b.sponsorName || b.companyName || 'Partner',
    imageUrl: resolvedMediaUrl,
    mediaUrl: resolvedMediaUrl,
    mediaType,
    logoUrl: b.logoUrl || '',
    headline: b.headline || b.title,
    description: b.description || '',
    hideOverlayText: Boolean(b.hideOverlayText),
    cropFocus: b.cropFocus || 'center',
    isVerifiedPartner: Boolean(b.isVerifiedPartner),
    placements,
    destinationType,
    targetOfferId: b.targetOfferId || '',
    targetCategory: b.targetCategory || 'ALL',
    targetScreen: b.targetScreen || '',
    destinationUrl: b.destinationUrl || '',
    detailPhotoUrl: b.detailPhotoUrl || '',
    detailDescription: b.detailDescription || '',
    detailCtaText: b.detailCtaText || b.ctaText || 'Explore',
    ctaText: b.ctaText || 'Explore',
    status,
    active: status === 'PUBLISHED' && b.active,
    displayOrder: b.displayOrder ?? 0,
    startDate: b.startDate ? b.startDate.toISOString() : undefined,
    endDate: b.endDate ? b.endDate.toISOString() : undefined,
    clicksCount: b.clicksCount || 0,
    impressionsCount: b.impressionsCount || 0,
    createdAt: b.createdAt.toISOString(),
  };
}

function isBannerCurrentlyLive(b: ISponsoredBanner, now: Date): boolean {
  const status = b.status || (b.active ? 'PUBLISHED' : 'PAUSED');
  if (status !== 'PUBLISHED' || !b.active) return false;
  if (b.startDate && b.startDate.getTime() > now.getTime()) return false;
  if (b.endDate && b.endDate.getTime() < now.getTime()) return false;
  return true;
}

// Public: Get all active, published, non-expired banners (optionally filtered by placement)
export async function getActiveBanners(req: Request, res: Response): Promise<void> {
  try {
    const placement = req.query.placement as string | undefined;
    const now = new Date();
    const banners = await SponsoredBanner.find({ active: true }).sort({ displayOrder: 1, createdAt: -1 });

    const filtered = banners.filter((b) => {
      if (!isBannerCurrentlyLive(b, now)) return false;
      const list = (b.placements && b.placements.length > 0 ? b.placements : ['HOME_SPONSORED']).filter(
        (p) => p === 'HOME_CAROUSEL' || p === 'HOME_SPONSORED'
      );
      if (placement) {
        if (placement !== 'HOME_CAROUSEL' && placement !== 'HOME_SPONSORED') return false;
        return list.includes(placement as any);
      }
      return list.length > 0;
    });

    res.json({
      success: true,
      data: filtered.map(serializeBanner),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to fetch banners' } });
  }
}

// Public: Get single published, non-expired banner for Campaign Detail screen
export async function getPublicBannerById(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const banner = await SponsoredBanner.findById(id);
    if (!banner || !isBannerCurrentlyLive(banner, new Date())) {
      res.status(404).json({ success: false, error: { message: 'Campaign not found or inactive' } });
      return;
    }
    res.json({ success: true, data: serializeBanner(banner) });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to load campaign' } });
  }
}

// Public: Record click on banner (no automatic Points credit)
export async function trackBannerClick(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    await SponsoredBanner.findByIdAndUpdate(id, { $inc: { clicksCount: 1 } });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: List all banners
export async function adminListBanners(req: Request, res: Response): Promise<void> {
  try {
    const banners = await SponsoredBanner.find().sort({ displayOrder: 1, createdAt: -1 });
    res.json({
      success: true,
      data: banners.map(serializeBanner),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

function validateExternalUrlIfNeeded(destinationType: string, destinationUrl?: string): string | null {
  if (destinationType === 'EXTERNAL_URL') {
    if (!destinationUrl || !destinationUrl.trim().startsWith('https://')) {
      return 'External URL destination must start with https://';
    }
  }
  return null;
}

// Admin: Create banner
export async function adminCreateBanner(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body || {};
    const mediaUrl = (body.mediaUrl || body.imageUrl || '').trim();
    if (!mediaUrl) {
      res.status(400).json({
        success: false,
        error: { message: 'Banner photo or video is required' },
      });
      return;
    }

    const placements =
      Array.isArray(body.placements) && body.placements.length > 0
        ? body.placements.filter((p: string) => p === 'HOME_CAROUSEL' || p === 'HOME_SPONSORED')
        : ['HOME_SPONSORED'];
    const safePlacements = placements.length > 0 ? placements : ['HOME_SPONSORED'];
    const isTop = safePlacements.includes('HOME_CAROUSEL');
    const title =
      (body.campaignName || body.title || '').trim() ||
      (isTop ? 'Home Top Banner' : 'Sponsored Partner Banner');
    const companyName = (body.companyName || body.sponsorName || '').trim() || (isTop ? 'AdPayOn' : 'Partner');

    const destinationType = body.destinationType || 'NONE';
    const urlErr = validateExternalUrlIfNeeded(destinationType, body.destinationUrl);
    if (urlErr) {
      res.status(400).json({ success: false, error: { message: urlErr } });
      return;
    }

    const status = body.status || (body.active === false ? 'PAUSED' : 'PUBLISHED');
    const active = status === 'PUBLISHED';
    const mediaType = body.mediaType === 'VIDEO' || /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl) ? 'VIDEO' : 'IMAGE';

    const banner = new SponsoredBanner({
      title,
      campaignName: title,
      companyName,
      sponsorName: companyName,
      imageUrl: mediaUrl,
      mediaUrl,
      mediaType,
      logoUrl: body.logoUrl || '',
      headline: body.headline !== undefined ? body.headline : title,
      description: body.description || '',
      hideOverlayText: body.hideOverlayText !== undefined ? Boolean(body.hideOverlayText) : true,
      cropFocus: body.cropFocus || 'center',
      isVerifiedPartner: Boolean(body.isVerifiedPartner),
      placements: safePlacements,
      destinationType,
      targetOfferId: body.targetOfferId || '',
      targetCategory: body.targetCategory || 'ALL',
      targetScreen: body.targetScreen || '',
      destinationUrl: body.destinationUrl || '',
      detailPhotoUrl: body.detailPhotoUrl || '',
      detailDescription: body.detailDescription || '',
      detailCtaText: body.detailCtaText || body.ctaText || 'Explore',
      ctaText: body.ctaText || 'Explore',
      status,
      active,
      displayOrder: Number(body.displayOrder) || 0,
      startDate: body.startDate ? new Date(body.startDate) : null,
      endDate: body.endDate ? new Date(body.endDate) : null,
    });
    await banner.save();

    res.status(201).json({
      success: true,
      data: serializeBanner(banner),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Update banner
export async function adminUpdateBanner(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const body = req.body || {};

    const banner = await SponsoredBanner.findById(id);
    if (!banner) {
      res.status(404).json({ success: false, error: { message: 'Banner not found' } });
      return;
    }

    const nextDestType = body.destinationType || banner.destinationType || 'CATEGORY';
    const nextDestUrl = body.destinationUrl !== undefined ? body.destinationUrl : banner.destinationUrl;
    const urlErr = validateExternalUrlIfNeeded(nextDestType, nextDestUrl);
    if (urlErr) {
      res.status(400).json({ success: false, error: { message: urlErr } });
      return;
    }

    if (body.campaignName !== undefined || body.title !== undefined) {
      const t = (body.campaignName ?? body.title).trim();
      banner.title = t;
      banner.campaignName = t;
    }
    if (body.companyName !== undefined || body.sponsorName !== undefined) {
      const c = (body.companyName ?? body.sponsorName).trim();
      banner.companyName = c;
      banner.sponsorName = c;
    }
    if (body.mediaUrl !== undefined || body.imageUrl !== undefined) {
      const nextMedia = (body.mediaUrl ?? body.imageUrl).trim();
      banner.imageUrl = nextMedia;
      banner.mediaUrl = nextMedia;
    }
    if (body.mediaType === 'IMAGE' || body.mediaType === 'VIDEO') {
      banner.mediaType = body.mediaType;
    }
    if (body.logoUrl !== undefined) banner.logoUrl = body.logoUrl;
    if (body.headline !== undefined) banner.headline = body.headline;
    if (body.description !== undefined) banner.description = body.description;
    if (body.hideOverlayText !== undefined) banner.hideOverlayText = Boolean(body.hideOverlayText);
    if (body.cropFocus !== undefined) banner.cropFocus = body.cropFocus;
    if (body.isVerifiedPartner !== undefined) banner.isVerifiedPartner = Boolean(body.isVerifiedPartner);
    if (Array.isArray(body.placements) && body.placements.length > 0) banner.placements = body.placements;
    if (body.destinationType !== undefined) banner.destinationType = body.destinationType;
    if (body.targetOfferId !== undefined) banner.targetOfferId = body.targetOfferId;
    if (body.targetCategory !== undefined) banner.targetCategory = body.targetCategory;
    if (body.targetScreen !== undefined) banner.targetScreen = body.targetScreen;
    if (body.destinationUrl !== undefined) banner.destinationUrl = body.destinationUrl;
    if (body.detailPhotoUrl !== undefined) banner.detailPhotoUrl = body.detailPhotoUrl;
    if (body.detailDescription !== undefined) banner.detailDescription = body.detailDescription;
    if (body.detailCtaText !== undefined) banner.detailCtaText = body.detailCtaText;
    if (body.ctaText !== undefined) banner.ctaText = body.ctaText;
    if (body.displayOrder !== undefined) banner.displayOrder = Number(body.displayOrder);
    if (body.startDate !== undefined) banner.startDate = body.startDate ? new Date(body.startDate) : undefined;
    if (body.endDate !== undefined) banner.endDate = body.endDate ? new Date(body.endDate) : undefined;

    if (body.status !== undefined) {
      banner.status = body.status;
      banner.active = body.status === 'PUBLISHED';
    } else if (body.active !== undefined) {
      banner.active = Boolean(body.active);
      banner.status = banner.active ? 'PUBLISHED' : 'PAUSED';
    }

    await banner.save();

    res.json({
      success: true,
      data: serializeBanner(banner),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Delete banner
export async function adminDeleteBanner(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const banner = await SponsoredBanner.findByIdAndDelete(id);
    if (!banner) {
      res.status(404).json({ success: false, error: { message: 'Banner not found' } });
      return;
    }
    res.json({ success: true, message: 'Banner deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}
