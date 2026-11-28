import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  uploadMiddleware,
  adminMediaUploadMiddleware,
  uploadProof,
  getProof,
  uploadAdminMedia,
  getPublicMedia,
} from '../controllers/upload.controller';

const router = Router();

// Upload proof screenshot (authenticated submitter)
router.post('/uploads/proof', requireAuth, uploadMiddleware, uploadProof);

// Retrieve proof screenshot (authenticated submitter or admin)
router.get('/uploads/proof/:fileId', requireAuth, getProof);

// Admin banner photo/video upload (persisted in GridFS)
router.post('/admin/uploads/media', requireAdmin, adminMediaUploadMiddleware, uploadAdminMedia);

// Public campaign/logo media serving
router.get('/media/:fileId', getPublicMedia);

export const uploadRouter = router;
