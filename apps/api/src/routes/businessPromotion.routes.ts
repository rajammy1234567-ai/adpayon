import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import {
  createBusinessCampaign,
  createBusinessTask,
  enrollBusinessPromotion,
  getMyBusinessPromotion,
  manageBusinessCampaignBudget,
} from '../controllers/businessPromotion.controller';

export const businessPromotionRouter = Router();

businessPromotionRouter.get('/business-promotion/me', requireAuth, getMyBusinessPromotion);
businessPromotionRouter.post('/business-promotion/enroll', requireAuth, enrollBusinessPromotion);
businessPromotionRouter.post('/business-promotion/campaigns', requireAuth, createBusinessCampaign);
businessPromotionRouter.post('/business-promotion/campaigns/:id/budget', requireAuth, manageBusinessCampaignBudget);
businessPromotionRouter.post('/business-promotion/tasks', requireAuth, createBusinessTask);
