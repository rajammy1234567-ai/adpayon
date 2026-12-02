import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import {
  getReferralSummary,
  getDirectReferrals,
  getTreeChildren,
  getDownline,
  getReferralLeaderboard,
  validateReferralCode,
  getReferralLevels,
  getReferralRewards,
} from '../controllers/referral.controller';

export const referralRouter = Router();

referralRouter.get('/validate/:code', validateReferralCode);

// All authenticated referral endpoints
referralRouter.get('/summary', requireAuth, getReferralSummary);
referralRouter.get('/directs', requireAuth, getDirectReferrals);
referralRouter.get('/tree', requireAuth, getTreeChildren);
referralRouter.get('/downline', requireAuth, getDownline);
referralRouter.get('/levels', requireAuth, getReferralLevels);
referralRouter.get('/rewards', requireAuth, getReferralRewards);
referralRouter.get('/leaderboard', requireAuth, getReferralLeaderboard);
