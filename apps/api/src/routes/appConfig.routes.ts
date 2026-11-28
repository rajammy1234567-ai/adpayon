import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getPublicAppConfig,
  adminGetAppConfig,
  adminUpdateAppConfig,
} from '../controllers/appConfig.controller';

export const appConfigRouter = Router();

appConfigRouter.get('/config/public', getPublicAppConfig);
appConfigRouter.get('/admin/config', requireAuth, requireAdmin, adminGetAppConfig);
appConfigRouter.put('/admin/config', requireAuth, requireAdmin, adminUpdateAppConfig);
