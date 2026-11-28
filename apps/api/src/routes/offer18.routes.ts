import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  fetchOffer18Offers,
  importOffer18Offer,
  createOffer18Click,
  getOffer18Status,
  handleOffer18Postback,
} from '../controllers/offer18.controller';

export const offer18Router = Router();

// Admin Offer18 Catalog & Import
offer18Router.get('/admin/offer18/offers', requireAuth, requireAdmin, fetchOffer18Offers);
offer18Router.post('/admin/offer18/import', requireAuth, requireAdmin, importOffer18Offer);

// User Offer18 Click & Status
offer18Router.post('/offers/:id/offer18/click', requireAuth, createOffer18Click);
offer18Router.get('/offers/:id/offer18/status', requireAuth, getOffer18Status);

// S2S Postback Webhook (supports both GET and POST as used by Offer18)
offer18Router.get('/webhooks/offer18/postback', handleOffer18Postback);
offer18Router.post('/webhooks/offer18/postback', handleOffer18Postback);
