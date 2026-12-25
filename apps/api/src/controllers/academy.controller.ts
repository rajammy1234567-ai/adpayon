import crypto from 'node:crypto';
import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AcademyCourse,
  AcademyEnrollment,
  AdminAuditLog,
  AppConfig,
  IAcademyCourse,
  IAcademyEnrollment,
  User,
  WalletLedgerEntry,
} from '../models';

const lessonSchema = z.object({
  lessonId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(2).max(140),
  summary: z.string().trim().max(400).optional().default(''),
  contentType: z.enum(['VIDEO', 'ARTICLE', 'PDF']).default('VIDEO'),
  mediaUrl: z.string().trim().max(512).optional().default(''),
  bodyMarkdown: z.string().trim().max(15000).optional().default(''),
  durationMinutes: z.number().int().min(1).max(300).optional().default(5),
  order: z.number().int().min(1).optional().default(1),
});

const quizQuestionSchema = z.object({
  questionId: z.string().trim().min(1).max(64),
  prompt: z.string().trim().min(3).max(400),
  options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
  correctIndex: z.number().int().min(0).max(5),
  explanation: z.string().trim().max(500).optional().default(''),
});

const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(140),
  slug: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1500).optional().default(''),
  category: z
    .enum([
      'ONBOARDING',
      'SOCIAL_GROWTH',
      'REFERRAL_MASTERY',
      'FINANCIAL_LITERACY',
      'COMPLIANCE',
      'LEADERSHIP',
    ])
    .optional()
    .default('ONBOARDING'),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional().default('BEGINNER'),
  thumbnailUrl: z.string().trim().max(512).optional().default(''),
  estimatedMinutes: z.number().int().min(1).max(1000).optional().default(15),
  lessons: z.array(lessonSchema).optional().default([]),
  quizQuestions: z.array(quizQuestionSchema).optional().default([]),
  passingScorePercent: z.number().int().min(1).max(100).optional().default(70),
  rewardPoints: z.number().int().min(0).max(100000).optional().default(0),
  certificateEnabled: z.boolean().optional().default(true),
  certificateTitle: z.string().trim().max(140).optional().default(''),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('PUBLISHED'),
  isFeatured: z.boolean().optional().default(false),
  displayOrder: z.number().int().min(0).max(10000).optional().default(10),
});

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) +
    '-' +
    crypto.randomBytes(2).toString('hex')
  );
}

async function finalizeCourseCompletionIfEligible(
  course: IAcademyCourse,
  enrollment: IAcademyEnrollment,
  userId: Types.ObjectId,
  session: mongoose.ClientSession
): Promise<{ newlyCompleted: boolean; rewardPointsGranted: number }> {
  const totalLessons = course.lessons.length;
  const allLessonsDone =
    totalLessons === 0 ||
    course.lessons.every((l) => enrollment.completedLessonIds.includes(l.lessonId));
  const requiresQuiz = course.quizQuestions.length > 0;
  const quizSatisfied = !requiresQuiz || enrollment.quizPassed;

  if (!allLessonsDone || !quizSatisfied) {
    return { newlyCompleted: false, rewardPointsGranted: 0 };
  }

  let newlyCompleted = false;
  if (!enrollment.completed) {
    enrollment.completed = true;
    enrollment.completedAt = new Date();
    newlyCompleted = true;
  }

  if (course.certificateEnabled && !enrollment.certificateCode) {
    enrollment.certificateCode = `ACAD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    enrollment.certificateIssuedAt = new Date();
  }

  let rewardPointsGranted = enrollment.rewardPointsGranted || 0;
  const configuredReward = Number(course.rewardPoints || 0);
  if (configuredReward > 0 && !enrollment.ledgerEntryId) {
    await User.findByIdAndUpdate(userId, { $inc: { walletMutationVersion: 1 } }, { session });
    const idempotencyKey = `ACADEMY_COURSE_REWARD_${course._id.toString()}_${userId.toString()}`;
    const existingLedger = await WalletLedgerEntry.findOne({ idempotencyKey }).session(session);
    let ledgerDocId: Types.ObjectId;
    if (!existingLedger) {
      const [ledgerDoc] = await WalletLedgerEntry.create(
        [
          {
            userId,
            entryType: 'TASK_REWARD',
            amountPaise: 0,
            pointsEquivalent: configuredReward,
            status: 'CONFIRMED',
            balanceBeforePaise: 0,
            balanceAfterPaise: 0,
            referenceEntity: 'AcademyEnrollment',
            referenceId: enrollment._id,
            idempotencyKey,
            notes: `ADPAYON Academy Completed: ${course.title}`,
            metadata: {
              activity: 'ACADEMY_COURSE',
              courseId: course._id.toString(),
              courseTitle: course.title,
              rewardPolicy: 'REDEEMABLE_V1',
              rewardClassification: 'PROMOTIONAL_POINTS',
              unit: 'POINTS',
              points: configuredReward,
            },
          },
        ],
        { session }
      );
      ledgerDocId = ledgerDoc._id;
    } else {
      ledgerDocId = existingLedger._id;
    }
    enrollment.ledgerEntryId = ledgerDocId;
    enrollment.rewardPointsGranted = configuredReward;
    rewardPointsGranted = configuredReward;
  }

  await enrollment.save({ session });
  return { newlyCompleted, rewardPointsGranted };
}

/**
 * GET /api/academy/courses
 */
export async function listAcademyCourses(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!._id;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    const featureEnabled = config?.featureFlags?.academyEnabled ?? true;

    const [courses, enrollments] = await Promise.all([
      AcademyCourse.find({ status: 'PUBLISHED' })
        .sort({ isFeatured: -1, displayOrder: 1, createdAt: -1 })
        .limit(100)
        .lean(),
      AcademyEnrollment.find({ userId }).lean(),
    ]);

    const enrollMap = new Map(enrollments.map((e) => [e.courseId.toString(), e]));
    let completedCount = 0;
    let certificatesEarned = 0;
    let totalAcademyPoints = 0;
    for (const e of enrollments) {
      if (e.completed) completedCount += 1;
      if (e.certificateCode) certificatesEarned += 1;
      totalAcademyPoints += Number(e.rewardPointsGranted || 0);
    }

    res.status(200).json({
      success: true,
      data: {
        featureEnabled,
        summary: {
          totalCourses: courses.length,
          completedCount,
          certificatesEarned,
          totalAcademyPoints,
        },
        courses: courses.map((c) => {
          const e = enrollMap.get(c._id.toString());
          return {
            id: c._id.toString(),
            title: c.title,
            slug: c.slug,
            description: c.description,
            category: c.category,
            level: c.level,
            thumbnailUrl: c.thumbnailUrl || '',
            estimatedMinutes: c.estimatedMinutes,
            lessonCount: c.lessons.length,
            hasQuiz: c.quizQuestions.length > 0,
            passingScorePercent: c.passingScorePercent,
            rewardPoints: c.rewardPoints,
            certificateEnabled: c.certificateEnabled,
            isFeatured: c.isFeatured,
            displayOrder: c.displayOrder ?? 10,
            progressPercent: e?.progressPercent || 0,
            completed: e?.completed || false,
            quizPassed: e?.quizPassed || false,
            certificateCode: e?.certificateCode || null,
            rewardPointsGranted: e?.rewardPointsGranted || 0,
          };
        }),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'ACADEMY_LIST_FAILED', message: err?.message || 'Failed to load Academy courses' },
    });
  }
}

/**
 * GET /api/academy/courses/:id
 */
export async function getAcademyCourseDetail(req: AuthenticatedRequest, res: Response): Promise<void> {
  const courseId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(courseId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid course ID' } });
    return;
  }

  const course = await AcademyCourse.findOne({ _id: courseId, status: 'PUBLISHED' }).lean();
  if (!course) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Course not found' } });
    return;
  }

  const enrollment = await AcademyEnrollment.findOne({
    courseId: course._id,
    userId: req.user!._id,
  }).lean();

  res.status(200).json({
    success: true,
    data: {
      course: {
        id: course._id.toString(),
        title: course.title,
        description: course.description,
        category: course.category,
        level: course.level,
        estimatedMinutes: course.estimatedMinutes,
        passingScorePercent: course.passingScorePercent,
        rewardPoints: course.rewardPoints,
        certificateEnabled: course.certificateEnabled,
        certificateTitle: course.certificateTitle || course.title,
        lessons: [...course.lessons].sort((a, b) => a.order - b.order),
        quizQuestions: course.quizQuestions.map((q) => ({
          questionId: q.questionId,
          prompt: q.prompt,
          options: q.options,
        })),
      },
      enrollment: {
        completedLessonIds: enrollment?.completedLessonIds || [],
        progressPercent: enrollment?.progressPercent || 0,
        quizAttempts: enrollment?.quizAttempts || 0,
        bestQuizScorePercent: enrollment?.bestQuizScorePercent ?? null,
        quizPassed: enrollment?.quizPassed || false,
        completed: enrollment?.completed || false,
        certificateCode: enrollment?.certificateCode || null,
        certificateIssuedAt: enrollment?.certificateIssuedAt || null,
        rewardPointsGranted: enrollment?.rewardPointsGranted || 0,
      },
    },
  });
}

/**
 * POST /api/academy/courses/:id/lessons/:lessonId/complete
 */
export async function completeAcademyLesson(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id: courseId, lessonId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(courseId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid course ID' } });
    return;
  }

  const session = await mongoose.startSession();
  try {
    const outcome = await session.withTransaction(async () => {
      const course = await AcademyCourse.findOne({ _id: courseId, status: 'PUBLISHED' }).session(session);
      if (!course) {
        return { status: 404 as const, message: 'Course not found' };
      }

      const lessonExists = course.lessons.some((l) => l.lessonId === lessonId);
      if (!lessonExists) {
        return { status: 404 as const, message: 'Lesson not found in this course' };
      }

      let enrollment = await AcademyEnrollment.findOne({
        courseId: course._id,
        userId: req.user!._id,
      }).session(session);

      if (!enrollment) {
        [enrollment] = await AcademyEnrollment.create(
          [{ courseId: course._id, userId: req.user!._id }],
          { session }
        );
      }

      if (!enrollment.completedLessonIds.includes(lessonId)) {
        enrollment.completedLessonIds.push(lessonId);
      }
      enrollment.progressPercent =
        course.lessons.length > 0
          ? Math.min(100, Math.round((enrollment.completedLessonIds.length / course.lessons.length) * 100))
          : 100;
      await enrollment.save({ session });

      const finalized = await finalizeCourseCompletionIfEligible(
        course,
        enrollment,
        req.user!._id,
        session
      );

      return {
        status: 200 as const,
        data: {
          completedLessonIds: enrollment.completedLessonIds,
          progressPercent: enrollment.progressPercent,
          completed: enrollment.completed,
          certificateCode: enrollment.certificateCode || null,
          rewardPointsGranted: finalized.rewardPointsGranted,
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ success: false, error: { message: outcome.message } });
      return;
    }

    res.status(200).json({ success: true, data: outcome.data });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'LESSON_COMPLETE_FAILED', message: err?.message || 'Failed to save lesson progress' },
    });
  } finally {
    await session.endSession();
  }
}

/**
 * POST /api/academy/courses/:id/quiz/submit
 */
export async function submitAcademyQuiz(req: AuthenticatedRequest, res: Response): Promise<void> {
  const courseId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(courseId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid course ID' } });
    return;
  }

  const answers = req.body?.answers;
  if (!answers || typeof answers !== 'object') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Quiz answers map is required.' },
    });
    return;
  }

  const session = await mongoose.startSession();
  try {
    const outcome = await session.withTransaction(async () => {
      const course = await AcademyCourse.findOne({ _id: courseId, status: 'PUBLISHED' }).session(session);
      if (!course) {
        return { status: 404 as const, message: 'Course not found' };
      }
      if (course.quizQuestions.length === 0) {
        return { status: 400 as const, message: 'This course has no quiz.' };
      }

      let correctCount = 0;
      for (const q of course.quizQuestions) {
        const selected = Number((answers as Record<string, unknown>)[q.questionId]);
        if (Number.isInteger(selected) && selected === q.correctIndex) {
          correctCount += 1;
        }
      }

      const scorePercent = Math.round((correctCount / course.quizQuestions.length) * 100);
      const passed = scorePercent >= course.passingScorePercent;

      let enrollment = await AcademyEnrollment.findOne({
        courseId: course._id,
        userId: req.user!._id,
      }).session(session);
      if (!enrollment) {
        [enrollment] = await AcademyEnrollment.create(
          [{ courseId: course._id, userId: req.user!._id }],
          { session }
        );
      }

      enrollment.quizAttempts += 1;
      enrollment.bestQuizScorePercent = Math.max(enrollment.bestQuizScorePercent || 0, scorePercent);
      if (passed && !enrollment.quizPassed) {
        enrollment.quizPassed = true;
        enrollment.quizPassedAt = new Date();
      }
      await enrollment.save({ session });

      const finalized = await finalizeCourseCompletionIfEligible(
        course,
        enrollment,
        req.user!._id,
        session
      );

      return {
        status: 200 as const,
        data: {
          scorePercent,
          passingScorePercent: course.passingScorePercent,
          passed,
          quizAttempts: enrollment.quizAttempts,
          completed: enrollment.completed,
          certificateCode: enrollment.certificateCode || null,
          rewardPointsGranted: finalized.rewardPointsGranted,
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ success: false, error: { message: outcome.message } });
      return;
    }

    res.status(200).json({ success: true, data: outcome.data });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'QUIZ_SUBMIT_FAILED', message: err?.message || 'Failed to grade quiz' },
    });
  } finally {
    await session.endSession();
  }
}

/**
 * GET /api/admin/academy/courses
 */
export async function adminListAcademyCourses(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const courses = await AcademyCourse.find().sort({ isFeatured: -1, displayOrder: 1, createdAt: -1 }).limit(100).lean();
  res.status(200).json({
    success: true,
    data: {
      courses: courses.map((c) => ({ ...c, id: c._id.toString() })),
    },
  });
}

/**
 * POST /api/admin/academy/courses
 */
export async function adminCreateAcademyCourse(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createCourseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid course payload' },
    });
    return;
  }

  for (const q of parsed.data.quizQuestions) {
    if (q.correctIndex >= q.options.length) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: `Question "${q.prompt}" correctIndex exceeds options length.` },
      });
      return;
    }
  }

  const course = await AcademyCourse.create({
    ...parsed.data,
    slug: parsed.data.slug || slugify(parsed.data.title),
    createdBy: req.user!._id,
    updatedBy: req.user!._id,
  });

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'ACADEMY_COURSE_CREATED',
    targetEntity: 'AcademyCourse',
    targetId: course._id.toString(),
    details: { title: course.title, rewardPoints: course.rewardPoints, status: course.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: { course: { ...course.toObject(), id: course._id.toString() } },
  });
}

/**
 * PUT /api/admin/academy/courses/:id
 */
export async function adminUpdateAcademyCourse(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid course ID' } });
    return;
  }

  const parsed = createCourseSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid course update' },
    });
    return;
  }

  const updated = await AcademyCourse.findByIdAndUpdate(
    req.params.id,
    { $set: { ...parsed.data, updatedBy: req.user!._id } },
    { new: true, runValidators: true }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Course not found' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'ACADEMY_COURSE_UPDATED',
    targetEntity: 'AcademyCourse',
    targetId: updated._id.toString(),
    details: { title: updated.title, rewardPoints: updated.rewardPoints, status: updated.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { course: { ...updated.toObject(), id: updated._id.toString() } },
  });
}
