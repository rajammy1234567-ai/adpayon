import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  adminCreateAcademyCourse,
  adminListAcademyCourses,
  adminUpdateAcademyCourse,
  completeAcademyLesson,
  getAcademyCourseDetail,
  listAcademyCourses,
  submitAcademyQuiz,
} from '../controllers/academy.controller';

export const academyRouter = Router();

academyRouter.get('/academy/courses', requireAuth, listAcademyCourses);
academyRouter.get('/academy/courses/:id', requireAuth, getAcademyCourseDetail);
academyRouter.post('/academy/courses/:id/lessons/:lessonId/complete', requireAuth, completeAcademyLesson);
academyRouter.post('/academy/courses/:id/quiz/submit', requireAuth, submitAcademyQuiz);

academyRouter.get('/admin/academy/courses', requireAdmin, adminListAcademyCourses);
academyRouter.post('/admin/academy/courses', requireAdmin, adminCreateAcademyCourse);
academyRouter.put('/admin/academy/courses/:id', requireAdmin, adminUpdateAcademyCourse);
