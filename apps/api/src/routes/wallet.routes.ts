import { getRedemptionOptions, createRedemptionQuote, updateRedemptionPolicy } from '../controllers/redemption.controller';
import {
  listMyBeneficiaries,
  createBeneficiary,
  deleteBeneficiary,
  submitWithdrawalFoundation,
  listMyWithdrawals,
  adminListBeneficiaries,
  adminReviewBeneficiary,
  adminGetWithdrawalReconciliation,
} from '../controllers/withdrawalFoundation.controller';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getWalletSummary,
  getWalletTransactions,
  submitKyc,
  deleteUserAccount,
  adminListWithdrawals,
  adminReviewWithdrawal,
  adminListUsers,
} from '../controllers/wallet.controller';

export const walletRouter = Router();

walletRouter.get('/wallet/redemption-options', requireAuth, getRedemptionOptions);
walletRouter.post('/wallet/redemption-quote', requireAuth, createRedemptionQuote);
walletRouter.get('/admin/redemption-policy', requireAdmin, getRedemptionOptions);
walletRouter.put('/admin/redemption-policy', requireAdmin, updateRedemptionPolicy);

// User Wallet & INR/USD Withdrawal Foundation Endpoints (Earner Auth required)
walletRouter.get('/wallet/summary', requireAuth, getWalletSummary);
walletRouter.get('/wallet/transactions', requireAuth, getWalletTransactions);
walletRouter.get('/wallet/beneficiaries', requireAuth, listMyBeneficiaries);
walletRouter.post('/wallet/beneficiaries', requireAuth, createBeneficiary);
walletRouter.delete('/wallet/beneficiaries/:id', requireAuth, deleteBeneficiary);
walletRouter.post('/wallet/withdraw', requireAuth, submitWithdrawalFoundation);
walletRouter.get('/wallet/withdrawals', requireAuth, listMyWithdrawals);

// User KYC & Play Store Account Deletion Endpoints (supports both /users and /user)
walletRouter.post('/users/kyc', requireAuth, submitKyc);
walletRouter.post('/user/kyc', requireAuth, submitKyc);
walletRouter.post('/users/delete-account', requireAuth, deleteUserAccount);
walletRouter.post('/user/delete-account', requireAuth, deleteUserAccount);

// Admin Portal Endpoints (Full Admin required)
walletRouter.get('/admin/withdrawals', requireAdmin, adminListWithdrawals);
walletRouter.get('/admin/withdrawals/reconciliation', requireAdmin, adminGetWithdrawalReconciliation);
walletRouter.post('/admin/withdrawals/:id/review', requireAdmin, adminReviewWithdrawal);
walletRouter.get('/admin/beneficiaries', requireAdmin, adminListBeneficiaries);
walletRouter.post('/admin/beneficiaries/:id/review', requireAdmin, adminReviewBeneficiary);
walletRouter.get('/admin/users', requireAdmin, adminListUsers);
