import { Schema, model, Document, Types } from 'mongoose';

export type UserRole = 'USER' | 'ADMIN' | 'SUB_ADMIN' | 'SUPPORT' | 'FINANCE_AUDITOR';
export type UserStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'BANNED';

export const SUB_ADMIN_PERMISSIONS = [
  'SOCIAL_MEDIA_VIEW',
  'SOCIAL_MEDIA_REVIEW',
  'SOCIAL_MEDIA_MANAGE',
  'OFFER18_VIEW',
  'OFFER18_MANAGE',
  'ACADEMY_MANAGE',
  'MARKETING_MANAGE',
  'MEETINGS_MANAGE',
  'SUPPORT_REPLY',
  'BANNERS_MANAGE',
  'OFFERS_MANAGE',
] as const;

export type SubAdminPermission = (typeof SUB_ADMIN_PERMISSIONS)[number];

export interface IUser extends Document {
  walletMutationVersion?: number;
  _id: Types.ObjectId;
  mobile?: string;
  email?: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  subAdminPermissions?: string[];
  status: UserStatus;
  referralCode: string;
  sponsorId?: Types.ObjectId | null;
  ancestors: Types.ObjectId[];
  directReferralsCount: number;
  mobileVerified?: boolean;
  mobileVerifiedAt?: Date | null;
  failedLoginAttempts?: number;
  lockUntil?: Date | null;
  sessionVersion?: number;
  streakCount?: number;
  metadata?: {
    language?: 'hi' | 'en';
    kycStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
    kycDetails?: Record<string, any>;
    accountDeleted?: boolean;
    deletedAt?: Date;
    accountType?: string;
    [key: string]: any;
  };
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    walletMutationVersion: { type: Number, default: 0 },
    mobile: {
      type: String,
      required: false,
      unique: true,
      sparse: true,
      trim: true,
      match: [/^\+?[1-9]\d{9,14}$/, 'Invalid mobile phone number format'],
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false, // Security: Never return password hash in default queries
    },
    role: {
      type: String,
      enum: ['USER', 'ADMIN', 'SUB_ADMIN', 'SUPPORT', 'FINANCE_AUDITOR'],
      default: 'USER',
    },
    subAdminPermissions: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'BANNED'],
      default: 'PENDING_VERIFICATION',
    },
    referralCode: {
      type: String,
      required: [true, 'Referral code is required'],
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: [30, 'Referral code cannot exceed 30 characters'],
    },
    sponsorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true,
      index: true,
    },
    ancestors: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      immutable: true,
      index: true,
    },
    directReferralsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    mobileVerified: {
      type: Boolean,
      default: false,
    },
    mobileVerifiedAt: {
      type: Date,
      default: null,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    sessionVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    streakCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    metadata: {
      language: { type: String, enum: ['hi', 'en'], default: 'en' },
      kycStatus: {
        type: String,
        enum: ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'],
        default: 'NOT_SUBMITTED',
      },
      accountType: {
        type: String,
        default: 'USER',
      },
      isDemoAdmin: {
        type: Boolean,
        default: false,
      },
      demoPasswordOnly: {
        type: Boolean,
        default: false,
      },
      accountDeleted: {
        type: Boolean,
        default: false,
      },
      deletedAt: {
        type: Date,
        default: null,
      },
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

// Compound indexes for unilevel referral tree performance
userSchema.index({ sponsorId: 1, createdAt: -1 });
userSchema.index({ ancestors: 1, createdAt: -1 });
userSchema.index({ sponsorId: 1, status: 1 });
userSchema.index({ ancestors: 1, status: 1 });

export const User = model<IUser>('User', userSchema);

