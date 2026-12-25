import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  adminCreateMarketingMaterial,
  adminListMarketingMaterials,
  adminUpdateMarketingMaterial,
  listMarketingMaterials,
  trackMarketingMaterialAction,
} from '../controllers/marketingMaterial.controller';

export const marketingMaterialRouter = Router();

marketingMaterialRouter.get('/marketing-materials', requireAuth, listMarketingMaterials);
marketingMaterialRouter.post('/marketing-materials/:id/track', requireAuth, trackMarketingMaterialAction);

marketingMaterialRouter.get('/admin/marketing-materials', requireAdmin, adminListMarketingMaterials);
marketingMaterialRouter.post('/admin/marketing-materials', requireAdmin, adminCreateMarketingMaterial);
marketingMaterialRouter.put('/admin/marketing-materials/:id', requireAdmin, adminUpdateMarketingMaterial);
