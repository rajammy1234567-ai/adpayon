import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getAdminReferralPolicy,
  updateAdminReferralPolicy,
  getAdminReferralOverview,
  searchAdminReferralUsers,
  getAdminUserReferralNetwork,
  getAdminReferralLedger,
  reverseAdminReferralReward,
  getAdminReferralAudit,
} from '../controllers/adminReferral.controller';

export const adminReferralRouter = Router();

adminReferralRouter.use('/admin/referrals', requireAdmin);

adminReferralRouter.get('/admin/referrals/policy', getAdminReferralPolicy);
adminReferralRouter.put('/admin/referrals/policy', updateAdminReferralPolicy);
adminReferralRouter.get('/admin/referrals/overview', getAdminReferralOverview);
adminReferralRouter.get('/admin/referrals/users', searchAdminReferralUsers);
adminReferralRouter.get('/admin/referrals/users/:id/network', getAdminUserReferralNetwork);
adminReferralRouter.get('/admin/referrals/ledger', getAdminReferralLedger);
adminReferralRouter.post('/admin/referrals/ledger/:id/reverse', reverseAdminReferralReward);
adminReferralRouter.get('/admin/referrals/audit', getAdminReferralAudit);
