import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  adminCreateFinancialProduct,
  adminListFinancialLeads,
  adminListFinancialProducts,
  adminListSupportTickets,
  adminReplySupportTicket,
  adminUpdateFinancialLeadStatus,
  adminUpdateFinancialProduct,
  createSupportTicket,
  listFinancialProductsPreview,
  listMySupportTickets,
  submitFinancialLeadPreview,
} from '../controllers/supportAndFinancial.controller';

export const supportAndFinancialRouter = Router();

// Help & Support Tickets
supportAndFinancialRouter.get('/support/tickets', requireAuth, listMySupportTickets);
supportAndFinancialRouter.post('/support/tickets', requireAuth, createSupportTicket);
supportAndFinancialRouter.get('/admin/support/tickets', requireAdmin, adminListSupportTickets);
supportAndFinancialRouter.put('/admin/support/tickets/:id', requireAdmin, adminReplySupportTicket);

// Financial Product Catalogue & Lead Preview (strictly preview-only)
supportAndFinancialRouter.get('/financial-catalogue/products', requireAuth, listFinancialProductsPreview);
supportAndFinancialRouter.post('/financial-catalogue/leads', requireAuth, submitFinancialLeadPreview);
supportAndFinancialRouter.get('/admin/financial-catalogue/products', requireAdmin, adminListFinancialProducts);
supportAndFinancialRouter.post('/admin/financial-catalogue/products', requireAdmin, adminCreateFinancialProduct);
supportAndFinancialRouter.put('/admin/financial-catalogue/products/:id', requireAdmin, adminUpdateFinancialProduct);
supportAndFinancialRouter.get('/admin/financial-catalogue/leads', requireAdmin, adminListFinancialLeads);
supportAndFinancialRouter.put('/admin/financial-catalogue/leads/:id', requireAdmin, adminUpdateFinancialLeadStatus);
