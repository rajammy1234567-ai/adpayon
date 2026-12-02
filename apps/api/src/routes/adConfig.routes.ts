import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getPublicAdConfig,
  getAdminAdConfig,
  updateAdminAdConfig,
} from '../controllers/adConfig.controller';

export const adConfigRouter = Router();

adConfigRouter.get('/ads/config', getPublicAdConfig);
adConfigRouter.get('/admin/ads/config', requireAdmin, getAdminAdConfig);
adConfigRouter.put('/admin/ads/config', requireAdmin, updateAdminAdConfig);
