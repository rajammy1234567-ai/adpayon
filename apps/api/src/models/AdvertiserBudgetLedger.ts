import { Schema, model, Document, Types } from 'mongoose';

export type AdvertiserLedgerEntryType =
  | 'SYNTHETIC_FUNDING'
  | 'ADMIN_ADJUSTMENT'
  | 'CAMPAIGN_RESERVE'
  | 'CAMPAIGN_RELEASE'
  | 'TASK_COMMIT_SPEND'
  | 'REFUND_REVERSAL';

export interface IAdvertiserBudgetLedger extends Document {
  _id: Types.ObjectId;
  advertiserId: Types.ObjectId;
  sponsorId: string;
  entryType: AdvertiserLedgerEntryType;
  amountPaise: number;
  availableAfterPaise: number;
  reservedAfterPaise: number;
  spentAfterPaise: number;
  campaignId?: Types.ObjectId;
  taskId?: Types.ObjectId;
  taskCompletionId?: Types.ObjectId;
  idempotencyKey: string;
  reason: string;
  actorId?: Types.ObjectId;
  actorRole: 'ADMIN' | 'ADVERTISER' | 'SYSTEM';
  isSynthetic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const advertiserBudgetLedgerSchema = new Schema<IAdvertiserBudgetLedger>(
  {
    advertiserId: { type: Schema.Types.ObjectId, ref: 'AdvertiserAccount', required: true },
    sponsorId: { type: String, required: true, trim: true, uppercase: true },
    entryType: {
      type: String,
      enum: [
        'SYNTHETIC_FUNDING',
        'ADMIN_ADJUSTMENT',
        'CAMPAIGN_RESERVE',
        'CAMPAIGN_RELEASE',
        'TASK_COMMIT_SPEND',
        'REFUND_REVERSAL',
      ],
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      validate: { validator: Number.isInteger, message: 'amountPaise must be an integer' },
    },
    availableAfterPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'availableAfterPaise must be an integer' },
    },
    reservedAfterPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'reservedAfterPaise must be an integer' },
    },
    spentAfterPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'spentAfterPaise must be an integer' },
    },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign' },
    taskId: { type: Schema.Types.ObjectId, ref: 'Task' },
    taskCompletionId: { type: Schema.Types.ObjectId, ref: 'TaskCompletion' },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 200 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    actorId: { type: Schema.Types.ObjectId },
    actorRole: { type: String, enum: ['ADMIN', 'ADVERTISER', 'SYSTEM'], required: true },
    isSynthetic: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, collection: 'advertiser_budget_ledger' }
);

advertiserBudgetLedgerSchema.index({ idempotencyKey: 1 }, { unique: true });
advertiserBudgetLedgerSchema.index({ advertiserId: 1, createdAt: -1, _id: -1 });
advertiserBudgetLedgerSchema.index({ campaignId: 1, createdAt: -1 });

export const AdvertiserBudgetLedger = model<IAdvertiserBudgetLedger>(
  'AdvertiserBudgetLedger',
  advertiserBudgetLedgerSchema
);
