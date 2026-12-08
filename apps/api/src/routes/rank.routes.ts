import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import {
  getRankCatalogue,
  getMyRankProgress,
  getAdminRankPolicy,
  updateAdminRankPolicy,
} from '../controllers/rank.controller';

export const rankRouter = Router();

rankRouter.get('/ranks/catalogue', getRankCatalogue);
rankRouter.get('/ranks/my-progress', requireAuth, getMyRankProgress);
rankRouter.get('/admin/ranks/policy', requireAuth, requireRole('ADMIN'), getAdminRankPolicy);
rankRouter.put('/admin/ranks/policy', requireAuth, requireRole('ADMIN'), updateAdminRankPolicy);
