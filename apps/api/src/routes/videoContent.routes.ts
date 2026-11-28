import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import { videoSessionRateLimiter } from '../middleware/rateLimiters';
import {
  getPublishedVideos,
  adminListVideos,
  adminCreateVideo,
  adminUpdateVideo,
  adminDeleteVideo,
} from '../controllers/videoContent.controller';
import { createContentSessionHandlers } from '../controllers/contentSession.controller';

export const videoContentRouter = Router();
const videoSession = createContentSessionHandlers('VIDEO');

// Public / User routes
videoContentRouter.get('/videos', getPublishedVideos);
videoContentRouter.get('/videos/:id/session/status', requireAuth, videoSessionRateLimiter, videoSession.getSessionStatus);
videoContentRouter.post('/videos/:id/session/start', requireAuth, videoSessionRateLimiter, videoSession.startSession);
videoContentRouter.post('/videos/:id/session/leave', requireAuth, videoSessionRateLimiter, videoSession.leaveSession);
videoContentRouter.post('/videos/:id/session/return', requireAuth, videoSessionRateLimiter, videoSession.returnSession);
videoContentRouter.post('/videos/:id/session/cancel', requireAuth, videoSessionRateLimiter, videoSession.cancelSession);
videoContentRouter.post('/videos/:id/session/heartbeat', requireAuth, videoSessionRateLimiter, videoSession.heartbeatSession);
videoContentRouter.post('/videos/:id/session/claim', requireAuth, videoSessionRateLimiter, videoSession.claimSession);

// Admin routes
videoContentRouter.get('/admin/videos', requireAdmin, adminListVideos);
videoContentRouter.post('/admin/videos', requireAdmin, adminCreateVideo);
videoContentRouter.put('/admin/videos/:id', requireAdmin, adminUpdateVideo);
videoContentRouter.delete('/admin/videos/:id', requireAdmin, adminDeleteVideo);

