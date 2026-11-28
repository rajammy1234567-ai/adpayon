import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getActivitiesStatus,
  spinWheel,
  getScratchState,
  startScratchCard,
  completeScratchCard,
  scratchCard,
  startPuzzle,
  validatePuzzle,
  startGameZone,
  completeGameZone,
  getQuizQuestions,
  submitQuizAnswers,
  adminGetConfigs,
  adminUpdateConfig,
  adminListAttempts,
  adminReviewAttempt,
} from '../controllers/playEarn.controller';

export const playEarnRouter = Router();

// User routes
playEarnRouter.get('/play-earn/activities', requireAuth, getActivitiesStatus);
playEarnRouter.post('/play-earn/spin', requireAuth, spinWheel);
playEarnRouter.get('/play-earn/scratch/state', requireAuth, getScratchState);
playEarnRouter.post('/play-earn/scratch/start', requireAuth, startScratchCard);
playEarnRouter.post('/play-earn/scratch/complete', requireAuth, completeScratchCard);
playEarnRouter.post('/play-earn/scratch', requireAuth, scratchCard);
playEarnRouter.post('/play-earn/puzzle/start', requireAuth, startPuzzle);
playEarnRouter.post('/play-earn/puzzle/validate', requireAuth, validatePuzzle);
playEarnRouter.post('/play-earn/game-zone/start', requireAuth, startGameZone);
playEarnRouter.post('/play-earn/game-zone/complete', requireAuth, completeGameZone);
playEarnRouter.get('/play-earn/quiz/questions', requireAuth, getQuizQuestions);
playEarnRouter.post('/play-earn/quiz/submit', requireAuth, submitQuizAnswers);

// Admin routes
playEarnRouter.get('/admin/play-earn/configs', requireAdmin, adminGetConfigs);
playEarnRouter.put('/admin/play-earn/configs/:activityType', requireAdmin, adminUpdateConfig);
playEarnRouter.get('/admin/play-earn/attempts', requireAdmin, adminListAttempts);
playEarnRouter.post('/admin/play-earn/attempts/:id/review', requireAdmin, adminReviewAttempt);

