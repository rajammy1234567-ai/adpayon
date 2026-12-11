import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getRankCatalogue,
  getMyRankProgress,
  getAdminRankPolicy,
  updateAdminRankPolicy,
} from '../controllers/rank.controller';

export const rankRouter = Router();

rankRouter.get('/ranks/catalogue', getRankCatalogue);
rankRouter.get('/ranks/my-progress', requireAuth, getMyRankProgress);
rankRouter.get('/admin/ranks/policy', requireAdmin, getAdminRankPolicy);
rankRouter.put('/admin/ranks/policy', requireAdmin, updateAdminRankPolicy);
