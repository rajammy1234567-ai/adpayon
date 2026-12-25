import { Response } from 'express';
import multer from 'multer';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { SocialMediaSubmission } from '../models';
import {
  uploadProofToGridFS,
  getProofFromGridFS,
  uploadBannerMediaToGridFS,
  getMediaRangeFromGridFS,
} from '../services/storage/proofStorage';
import { logger } from '../config/logger';

// Memory storage for multer with 5MB limit (proofs)
const storage = multer.memoryStorage();
export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1,
  },
}).fields([
  { name: 'proof', maxCount: 1 },
  { name: 'screenshot', maxCount: 1 },
  { name: 'image', maxCount: 1 },
]);

// Memory storage for admin banner photo/video (25MB limit)
export const adminMediaUploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB
    files: 1,
  },
}).fields([
  { name: 'media', maxCount: 1 },
  { name: 'file', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'video', maxCount: 1 },
]);

/**
 * POST /api/uploads/proof
 * Authenticated upload of screenshot proof for Task Hub & Earn Hub.
 */
export async function uploadProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user?._id;
  if (!userId) {
    res.status(401).json({ success: false, error: { message: 'Authentication required' } });
    return;
  }

  const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
  const singleFile = req.file;

  const targetFile =
    singleFile ||
    files?.proof?.[0] ||
    files?.screenshot?.[0] ||
    files?.image?.[0];

  if (!targetFile || !targetFile.buffer || targetFile.buffer.length === 0) {
    res.status(400).json({
      success: false,
      error: { code: 'NO_FILE', message: 'No screenshot file was uploaded. Select an image to upload.' },
    });
    return;
  }

  try {
    const result = await uploadProofToGridFS(
      targetFile.buffer,
      targetFile.originalname || 'screenshot.png',
      userId.toString()
    );

    res.status(201).json({
      success: true,
      data: result,
      message: 'Screenshot uploaded successfully.',
    });
  } catch (err: any) {
    logger.warn({ err }, 'Proof upload validation failed');
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_IMAGE', message: err.message || 'Image validation failed' },
    });
  }
}

/**
 * GET /api/uploads/proof/:fileId
 * Authenticated retrieval of screenshot proof.
 * Restricted strictly to submitter and admins.
 */
export async function getProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { fileId } = req.params;
  const currentUser = req.user;

  if (!currentUser) {
    res.status(401).json({ success: false, error: { message: 'Authentication required' } });
    return;
  }

  try {
    const proof = await getProofFromGridFS(fileId);
    if (!proof) {
      res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Proof file not found' },
      });
      return;
    }

    // Authorization check: Submitter OR Full Admin OR Scoped Social Media Sub-Admin for social proof
    const isOwner = proof.metadata?.userId === currentUser._id.toString();
    const isAdmin = currentUser.role === 'ADMIN';
    let isAuthorizedSubAdmin = false;
    if (
      currentUser.role === 'SUB_ADMIN' &&
      Array.isArray(currentUser.subAdminPermissions) &&
      currentUser.subAdminPermissions.includes('SOCIAL_MEDIA_REVIEW')
    ) {
      const socialProofExists = await SocialMediaSubmission.exists({
        proofImageUrl: { $regex: fileId },
      });
      isAuthorizedSubAdmin = Boolean(socialProofExists);
    }

    if (!isOwner && !isAdmin && !isAuthorizedSubAdmin) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Access denied. You do not have permission to view this proof screenshot.',
        },
      });
      return;
    }

    res.setHeader('Content-Type', proof.metadata.mimeType || 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    proof.stream.pipe(res);
  } catch (err: any) {
    logger.error({ err }, 'Failed to stream proof file');
    res.status(500).json({
      success: false,
      error: { code: 'STORAGE_ERROR', message: 'Failed to retrieve proof file' },
    });
  }
}

/**
 * POST /api/admin/uploads/media
 * Admin upload of campaign/logo image stored persistently in GridFS.
 */
export async function uploadAdminMedia(req: AuthenticatedRequest, res: Response): Promise<void> {
  const adminId = (req as any).admin?.id || req.user?._id?.toString() || 'admin';
  const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
  const targetFile =
    req.file ||
    files?.media?.[0] ||
    files?.file?.[0] ||
    files?.image?.[0] ||
    files?.video?.[0] ||
    files?.proof?.[0] ||
    files?.screenshot?.[0];

  if (!targetFile || !targetFile.buffer || targetFile.buffer.length === 0) {
    res.status(400).json({
      success: false,
      error: { code: 'NO_FILE', message: 'No photo or video file was uploaded.' },
    });
    return;
  }

  try {
    const result = await uploadBannerMediaToGridFS(
      targetFile.buffer,
      targetFile.originalname || 'banner-media',
      `admin:${adminId}`
    );

    res.status(201).json({
      success: true,
      data: result,
      message: 'Banner media uploaded successfully.',
    });
  } catch (err: any) {
    logger.warn({ err }, 'Admin media upload validation failed');
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MEDIA', message: err.message || 'Media validation failed' },
    });
  }
}

/**
 * GET /api/media/:fileId
 * Public retrieval of uploaded banner photos/videos stored in GridFS (with HTTP Range support for video).
 */
export async function getPublicMedia(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { fileId } = req.params;
  try {
    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const metaOnly = await getMediaRangeFromGridFS(fileId);
      if (!metaOnly) {
        res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Media not found' } });
        return;
      }
      (metaOnly.stream as any).destroy?.();
      const total = metaOnly.length;
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
      if (start >= total || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const chunk = await getMediaRangeFromGridFS(fileId, start, end);
      if (!chunk) {
        res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Media not found' } });
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(end - start + 1));
      res.setHeader('Content-Type', chunk.metadata?.mimeType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      chunk.stream.pipe(res);
      return;
    }

    const media = await getMediaRangeFromGridFS(fileId);
    if (!media) {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Media not found' } });
      return;
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(media.length));
    res.setHeader('Content-Type', media.metadata?.mimeType || 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    media.stream.pipe(res);
  } catch (err: any) {
    logger.error({ err }, 'Failed to stream public media');
    res.status(500).json({ success: false, error: { code: 'STORAGE_ERROR', message: 'Failed to retrieve media' } });
  }
}

