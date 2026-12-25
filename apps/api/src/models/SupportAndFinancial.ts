import { Schema, model, Document, Types } from 'mongoose';

export type SupportTicketCategory =
  | 'ACCOUNT'
  | 'WALLET_POINTS'
  | 'TASKS'
  | 'MEETINGS'
  | 'ACADEMY'
  | 'BUSINESS_PROMOTION'
  | 'FINANCIAL_PREVIEW'
  | 'OTHER';

export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type SupportTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ISupportTicket extends Document {
  _id: Types.ObjectId;
  ticketNumber: string;
  userId: Types.ObjectId;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  adminReply?: string;
  repliedBy?: Types.ObjectId | null;
  repliedAt?: Date | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const supportTicketSchema = new Schema<ISupportTicket>(
  {
    ticketNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      enum: [
        'ACCOUNT',
        'WALLET_POINTS',
        'TASKS',
        'MEETINGS',
        'ACADEMY',
        'BUSINESS_PROMOTION',
        'FINANCIAL_PREVIEW',
        'OTHER',
      ],
      default: 'OTHER',
    },
    subject: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'MEDIUM',
    },
    status: {
      type: String,
      enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
      default: 'OPEN',
      index: true,
    },
    adminReply: { type: String, trim: true, maxlength: 2000, default: '' },
    repliedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    repliedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'support_tickets' }
);

supportTicketSchema.index({ userId: 1, createdAt: -1 });
supportTicketSchema.index({ status: 1, createdAt: -1 });

export const SupportTicket = model<ISupportTicket>('SupportTicket', supportTicketSchema);

export type FinancialProductCategory =
  | 'BANK_ACCOUNT'
  | 'DEMAT'
  | 'CREDIT_CARD'
  | 'INSURANCE'
  | 'LOAN'
  | 'MUTUAL_FUND'
  | 'OTHER';

export type FinancialProductStatus = 'DRAFT' | 'PREVIEW_ONLY' | 'PAUSED' | 'ARCHIVED';

export interface IFinancialProduct extends Document {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  category: FinancialProductCategory;
  partnerName: string;
  shortDescription: string;
  eligibilitySummary: string;
  keyBenefits: string[];
  requiredDocuments: string[];
  indicativeRewardLabel?: string;
  previewNotice: string;
  status: FinancialProductStatus;
  operationsEnabled: boolean; // Always false until partner compliance verification is signed off
  sortOrder: number;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const financialProductSchema = new Schema<IFinancialProduct>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
    category: {
      type: String,
      enum: ['BANK_ACCOUNT', 'DEMAT', 'CREDIT_CARD', 'INSURANCE', 'LOAN', 'MUTUAL_FUND', 'OTHER'],
      required: true,
      index: true,
    },
    partnerName: { type: String, required: true, trim: true, maxlength: 120 },
    shortDescription: { type: String, required: true, trim: true, maxlength: 800 },
    eligibilitySummary: { type: String, default: '', trim: true, maxlength: 500 },
    keyBenefits: { type: [String], default: [] },
    requiredDocuments: { type: [String], default: [] },
    indicativeRewardLabel: { type: String, trim: true, maxlength: 120, default: 'Subject to Partner Launch' },
    previewNotice: {
      type: String,
      trim: true,
      maxlength: 500,
      default:
        'Preview Only: Genuine financial onboarding and commissions remain disabled pending partner agreements and regulatory compliance verification.',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'PREVIEW_ONLY', 'PAUSED', 'ARCHIVED'],
      default: 'PREVIEW_ONLY',
      index: true,
    },
    operationsEnabled: {
      type: Boolean,
      default: false,
      validate: {
        validator: (v: boolean) => v === false,
        message: 'Financial product live operations remain disabled pending compliance sign-off.',
      },
    },
    sortOrder: { type: Number, default: 10 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'financial_products' }
);

financialProductSchema.index({ status: 1, sortOrder: 1, createdAt: -1 });

export const FinancialProduct = model<IFinancialProduct>(
  'FinancialProduct',
  financialProductSchema
);

export type FinancialLeadStatus = 'PREVIEW_SUBMITTED' | 'UNDER_REVIEW' | 'PARTNER_PENDING' | 'CLOSED';

export interface IFinancialLead extends Document {
  _id: Types.ObjectId;
  leadNumber: string;
  productId: Types.ObjectId;
  userId: Types.ObjectId;
  applicantName: string;
  applicantMobile: string;
  applicantCity?: string;
  monthlyIncomeBand?: string;
  notes?: string;
  consentAccepted: boolean;
  consentTimestamp: Date;
  isPreviewMode: boolean;
  status: FinancialLeadStatus;
  adminNotes?: string;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const financialLeadSchema = new Schema<IFinancialLead>(
  {
    leadNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    productId: { type: Schema.Types.ObjectId, ref: 'FinancialProduct', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    applicantName: { type: String, required: true, trim: true, maxlength: 100 },
    applicantMobile: {
      type: String,
      required: true,
      trim: true,
      match: [/^\+?[1-9]\d{9,14}$/, 'Invalid mobile number format'],
    },
    applicantCity: { type: String, trim: true, maxlength: 80, default: '' },
    monthlyIncomeBand: { type: String, trim: true, maxlength: 60, default: '' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    consentAccepted: { type: Boolean, required: true },
    consentTimestamp: { type: Date, required: true },
    isPreviewMode: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['PREVIEW_SUBMITTED', 'UNDER_REVIEW', 'PARTNER_PENDING', 'CLOSED'],
      default: 'PREVIEW_SUBMITTED',
      index: true,
    },
    adminNotes: { type: String, trim: true, maxlength: 500, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'financial_leads' }
);

financialLeadSchema.index({ userId: 1, createdAt: -1 });
financialLeadSchema.index({ productId: 1, status: 1 });

export const FinancialLead = model<IFinancialLead>('FinancialLead', financialLeadSchema);
