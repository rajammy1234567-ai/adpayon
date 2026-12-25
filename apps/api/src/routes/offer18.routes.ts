import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdminPermission } from '../middleware/adminAuth';
import {
  createOffer18Click,
  fetchOffer18Offers,
  getOffer18ConnectionStatus,
  getOffer18ConversionsAndReport,
  getOffer18Settings,
  getOffer18Status,
  handleOffer18Postback,
  importOffer18Offer,
  listImportedOffer18Offers,
  updateImportedOffer18Offer,
  updateOffer18Settings,
} from '../controllers/offer18.controller';

export const offer18Router = Router();

// Admin & Scoped Sub-Admin Offer18 Management
offer18Router.get(
  '/admin/offer18/settings',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  getOffer18Settings
);
offer18Router.put(
  '/admin/offer18/settings',
  requireAdminPermission('OFFER18_MANAGE'),
  updateOffer18Settings
);
offer18Router.get(
  '/admin/offer18/status',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  getOffer18ConnectionStatus
);
offer18Router.get(
  '/admin/offer18/offers',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  fetchOffer18Offers
);
offer18Router.post(
  '/admin/offer18/import',
  requireAdminPermission('OFFER18_MANAGE'),
  importOffer18Offer
);
offer18Router.get(
  '/admin/offer18/imported',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  listImportedOffer18Offers
);
offer18Router.put(
  '/admin/offer18/offers/:id',
  requireAdminPermission('OFFER18_MANAGE'),
  updateImportedOffer18Offer
);
offer18Router.get(
  '/admin/offer18/conversions',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  getOffer18ConversionsAndReport
);
offer18Router.get(
  '/admin/offer18/reconciliation',
  requireAdminPermission(['OFFER18_VIEW', 'OFFER18_MANAGE']),
  getOffer18ConversionsAndReport
);

// Customer Offer18 Click & Status
offer18Router.post('/offers/:id/offer18/click', requireAuth, createOffer18Click);
offer18Router.get('/offers/:id/offer18/status', requireAuth, getOffer18Status);

// S2S Postback Webhook (GET & POST per Offer18 docs)
offer18Router.get('/webhooks/offer18/postback', handleOffer18Postback);
offer18Router.post('/webhooks/offer18/postback', handleOffer18Postback);
