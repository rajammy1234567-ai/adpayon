import { Router } from 'express';
import {
  getNewsFeed,
  listAllNewsAdmin,
  createNewsArticle,
  updateNewsArticle,
  publishNewsArticle,
  unpublishNewsArticle,
  deleteNewsArticle,
} from '../controllers/news.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import { videoSessionRateLimiter } from '../middleware/rateLimiters';
import { createContentSessionHandlers } from '../controllers/contentSession.controller';

const router = Router();
const newsSession = createContentSessionHandlers('NEWS');

// Public / User read & server-timed session endpoints
router.get('/news', getNewsFeed);
router.post('/news/:id/session/start', requireAuth, videoSessionRateLimiter, newsSession.startSession);
router.post('/news/:id/session/reader-loaded', requireAuth, videoSessionRateLimiter, newsSession.readerLoadedSession);
router.post('/news/:id/session/reset', requireAuth, videoSessionRateLimiter, newsSession.resetReaderSession);
router.post('/news/:id/session/heartbeat', requireAuth, videoSessionRateLimiter, newsSession.heartbeatSession);
router.post('/news/:id/session/claim', requireAuth, videoSessionRateLimiter, newsSession.claimSession);

// Protected Admin curation endpoints
router.get('/admin/news', requireAdmin, listAllNewsAdmin);
router.post('/admin/news', requireAdmin, createNewsArticle);
router.patch('/admin/news/:id', requireAdmin, updateNewsArticle);
router.post('/admin/news/:id/publish', requireAdmin, publishNewsArticle);
router.post('/admin/news/:id/unpublish', requireAdmin, unpublishNewsArticle);
router.delete('/admin/news/:id', requireAdmin, deleteNewsArticle);

export const newsRouter = router;
