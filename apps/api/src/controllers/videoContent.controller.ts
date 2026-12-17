import { Request, Response } from 'express';
import { VideoContent } from '../models/VideoContent';
import { pointsToUsd } from '@adpayon/shared';

function isSupportedVideoUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveYoutubeThumbnailUrl(videoUrl: string): string {
  if (!videoUrl || typeof videoUrl !== 'string') return '';
  try {
    const u = new URL(videoUrl.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    let id = '';
    if (host === 'youtu.be') {
      id = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (u.pathname === '/watch') {
        id = u.searchParams.get('v') || '';
      } else {
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
          id = parts[1];
        }
      }
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '';
  } catch {
    return '';
  }
}

// Public/User: List published videos
export async function getPublishedVideos(req: Request, res: Response): Promise<void> {
  try {
    const { category } = req.query;
    const filter: any = { isPublished: true };
    if (category && category !== 'ALL') {
      filter.category = category;
    }

    const videos = await VideoContent.find(filter).sort({ displayOrder: 1, createdAt: -1 });

    res.json({
      success: true,
      data: videos.map((v) => ({
        id: v._id.toString(),
        title: v.title,
        thumbnailUrl: resolveYoutubeThumbnailUrl(v.videoUrl) || v.thumbnailUrl || '',
        videoUrl: v.videoUrl,
        category: v.category,
        durationSeconds: v.durationSeconds,
        instructions: v.instructions,
        rewardPoints: v.rewardPoints,
        usdValue: pointsToUsd(v.rewardPoints),
        isRewardBearing: v.isRewardBearing,
        isPublished: v.isPublished,
        displayOrder: v.displayOrder,
        createdAt: v.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: List all videos
export async function adminListVideos(req: Request, res: Response): Promise<void> {
  try {
    const videos = await VideoContent.find().sort({ displayOrder: 1, createdAt: -1 });
    res.json({
      success: true,
      data: videos.map((v) => ({
        id: v._id.toString(),
        title: v.title,
        thumbnailUrl: resolveYoutubeThumbnailUrl(v.videoUrl) || v.thumbnailUrl || '',
        videoUrl: v.videoUrl,
        category: v.category,
        durationSeconds: v.durationSeconds,
        instructions: v.instructions,
        rewardPoints: v.rewardPoints,
        usdValue: pointsToUsd(v.rewardPoints),
        isRewardBearing: v.isRewardBearing,
        isPublished: v.isPublished,
        displayOrder: v.displayOrder,
        createdAt: v.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Create video
export async function adminCreateVideo(req: Request, res: Response): Promise<void> {
  try {
    const {
      title,
      videoUrl,
      category,
      durationSeconds,
      instructions,
      rewardPoints,
      isRewardBearing,
      isPublished,
      displayOrder,
    } = req.body;

    if (!title || !videoUrl || !isSupportedVideoUrl(videoUrl)) {
      res.status(400).json({
        success: false,
        error: { message: 'Title and a valid http(s) videoUrl are required' },
      });
      return;
    }

    const resolvedThumb = resolveYoutubeThumbnailUrl(videoUrl);
    const points = Number(rewardPoints) || 0;
    const video = new VideoContent({
      title,
      thumbnailUrl: resolvedThumb,
      videoUrl,
      category: category || 'General',
      durationSeconds: Number(durationSeconds) || 60,
      instructions: Array.isArray(instructions) ? instructions : [],
      rewardPoints: points,
      usdValue: pointsToUsd(points),
      isRewardBearing: Boolean(isRewardBearing),
      isPublished: isPublished !== undefined ? Boolean(isPublished) : true,
      displayOrder: Number(displayOrder) || 0,
    });
    await video.save();

    res.status(201).json({
      success: true,
      data: {
        id: video._id.toString(),
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        videoUrl: video.videoUrl,
        category: video.category,
        durationSeconds: video.durationSeconds,
        instructions: video.instructions,
        rewardPoints: video.rewardPoints,
        usdValue: video.usdValue,
        isRewardBearing: video.isRewardBearing,
        isPublished: video.isPublished,
        displayOrder: video.displayOrder,
        createdAt: video.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Update video
export async function adminUpdateVideo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const video = await VideoContent.findById(id);
    if (!video) {
      res.status(404).json({ success: false, error: { message: 'Video not found' } });
      return;
    }

    const {
      title,
      videoUrl,
      category,
      durationSeconds,
      instructions,
      rewardPoints,
      isRewardBearing,
      isPublished,
      displayOrder,
    } = req.body;

    if (title !== undefined) video.title = title;
    if (videoUrl !== undefined) {
      video.videoUrl = videoUrl;
      video.thumbnailUrl = resolveYoutubeThumbnailUrl(videoUrl);
    }
    if (category !== undefined) video.category = category;
    if (durationSeconds !== undefined) video.durationSeconds = Number(durationSeconds);
    if (instructions !== undefined) video.instructions = instructions;
    if (rewardPoints !== undefined) {
      video.rewardPoints = Number(rewardPoints);
      video.usdValue = pointsToUsd(video.rewardPoints);
    }
    if (isRewardBearing !== undefined) video.isRewardBearing = Boolean(isRewardBearing);
    if (isPublished !== undefined) video.isPublished = Boolean(isPublished);
    if (displayOrder !== undefined) video.displayOrder = Number(displayOrder);

    await video.save();
    res.json({ success: true, data: video });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Delete video
export async function adminDeleteVideo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    await VideoContent.findByIdAndDelete(id);
    res.json({ success: true, message: 'Video deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

