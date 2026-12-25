import { Schema, model, Document, Types } from 'mongoose';

export type AcademyCategory =
  | 'ONBOARDING'
  | 'SOCIAL_GROWTH'
  | 'REFERRAL_MASTERY'
  | 'FINANCIAL_LITERACY'
  | 'COMPLIANCE'
  | 'LEADERSHIP';

export type AcademyLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type AcademyCourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type AcademyLessonContentType = 'VIDEO' | 'ARTICLE' | 'PDF';

export interface IAcademyLesson {
  lessonId: string;
  title: string;
  summary?: string;
  contentType: AcademyLessonContentType;
  mediaUrl?: string;
  bodyMarkdown?: string;
  durationMinutes: number;
  order: number;
}

export interface IAcademyQuizQuestion {
  questionId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

export interface IAcademyCourse extends Document {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  description: string;
  category: AcademyCategory;
  level: AcademyLevel;
  thumbnailUrl?: string;
  estimatedMinutes: number;
  lessons: IAcademyLesson[];
  quizQuestions: IAcademyQuizQuestion[];
  passingScorePercent: number;
  rewardPoints: number;
  certificateEnabled: boolean;
  certificateTitle?: string;
  status: AcademyCourseStatus;
  isFeatured: boolean;
  displayOrder: number;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const academyLessonSchema = new Schema<IAcademyLesson>(
  {
    lessonId: { type: String, required: true, trim: true, maxlength: 64 },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    summary: { type: String, trim: true, maxlength: 400, default: '' },
    contentType: {
      type: String,
      enum: ['VIDEO', 'ARTICLE', 'PDF'],
      default: 'VIDEO',
    },
    mediaUrl: { type: String, trim: true, maxlength: 512, default: '' },
    bodyMarkdown: { type: String, trim: true, maxlength: 15000, default: '' },
    durationMinutes: { type: Number, default: 5, min: 1, max: 300 },
    order: { type: Number, default: 1, min: 1 },
  },
  { _id: false }
);

const academyQuizQuestionSchema = new Schema<IAcademyQuizQuestion>(
  {
    questionId: { type: String, required: true, trim: true, maxlength: 64 },
    prompt: { type: String, required: true, trim: true, maxlength: 400 },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length >= 2 && arr.length <= 6,
        message: 'Each quiz question must have between 2 and 6 options.',
      },
    },
    correctIndex: { type: Number, required: true, min: 0, max: 5 },
    explanation: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false }
);

const academyCourseSchema = new Schema<IAcademyCourse>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 1500 },
    category: {
      type: String,
      enum: [
        'ONBOARDING',
        'SOCIAL_GROWTH',
        'REFERRAL_MASTERY',
        'FINANCIAL_LITERACY',
        'COMPLIANCE',
        'LEADERSHIP',
      ],
      default: 'ONBOARDING',
      index: true,
    },
    level: {
      type: String,
      enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'],
      default: 'BEGINNER',
    },
    thumbnailUrl: { type: String, trim: true, maxlength: 512, default: '' },
    estimatedMinutes: { type: Number, default: 15, min: 1, max: 1000 },
    lessons: { type: [academyLessonSchema], default: [] },
    quizQuestions: { type: [academyQuizQuestionSchema], default: [] },
    passingScorePercent: { type: Number, default: 70, min: 1, max: 100 },
    rewardPoints: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000,
      validate: { validator: Number.isInteger, message: 'rewardPoints must be an integer' },
    },
    certificateEnabled: { type: Boolean, default: true },
    certificateTitle: { type: String, trim: true, maxlength: 140, default: '' },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    isFeatured: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 10 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'academy_courses' }
);

academyCourseSchema.index({ status: 1, isFeatured: -1, createdAt: -1 });

export const AcademyCourse = model<IAcademyCourse>('AcademyCourse', academyCourseSchema);

export interface IAcademyEnrollment extends Document {
  _id: Types.ObjectId;
  courseId: Types.ObjectId;
  userId: Types.ObjectId;
  completedLessonIds: string[];
  progressPercent: number;
  quizAttempts: number;
  bestQuizScorePercent?: number | null;
  quizPassed: boolean;
  quizPassedAt?: Date | null;
  completed: boolean;
  completedAt?: Date | null;
  certificateCode?: string | null;
  certificateIssuedAt?: Date | null;
  rewardPointsGranted: number;
  ledgerEntryId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const academyEnrollmentSchema = new Schema<IAcademyEnrollment>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'AcademyCourse', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    completedLessonIds: { type: [String], default: [] },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    quizAttempts: { type: Number, default: 0, min: 0 },
    bestQuizScorePercent: { type: Number, default: null, min: 0, max: 100 },
    quizPassed: { type: Boolean, default: false },
    quizPassedAt: { type: Date, default: null },
    completed: { type: Boolean, default: false, index: true },
    completedAt: { type: Date, default: null },
    certificateCode: { type: String, trim: true, uppercase: true, sparse: true, unique: true },
    certificateIssuedAt: { type: Date, default: null },
    rewardPointsGranted: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'rewardPointsGranted must be an integer' },
    },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry', default: null },
  },
  { timestamps: true, collection: 'academy_enrollments' }
);

academyEnrollmentSchema.index({ courseId: 1, userId: 1 }, { unique: true });

export const AcademyEnrollment = model<IAcademyEnrollment>(
  'AcademyEnrollment',
  academyEnrollmentSchema
);
