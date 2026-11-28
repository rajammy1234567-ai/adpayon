import { Schema, model, Document, Types } from 'mongoose';

export type Offer18ClickStatus = 'CLICKED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface IOffer18PostbackEvent {
  receivedAt: Date;
  rawStatus: string;
  mappedStatus: Offer18ClickStatus;
  conversionId?: string;
  payout?: number;
  currency?: string;
  ipAddress?: string;
  payload: Record<string, any>;
}

export interface IOffer18Click extends Document {
  _id: Types.ObjectId;
  clickId: string;
  userId: Types.ObjectId;
  offerId: Types.ObjectId;
  offer18OfferId: string;
  trackingUrl: string;
  status: Offer18ClickStatus;
  conversionId?: string;
  advertiserPayout?: number;
  rewardCoins: number;
  ledgerEntryId?: Types.ObjectId;
  reversalLedgerEntryId?: Types.ObjectId;
  ipAddress?: string;
  userAgent?: string;
  postbackHistory: IOffer18PostbackEvent[];
  approvedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const offer18PostbackEventSchema = new Schema<IOffer18PostbackEvent>(
  {
    receivedAt: { type: Date, default: Date.now },
    rawStatus: { type: String, required: true },
    mappedStatus: {
      type: String,
      enum: ['CLICKED', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
      required: true,
    },
    conversionId: { type: String },
    payout: { type: Number },
    currency: { type: String },
    ipAddress: { type: String },
    payload: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const offer18ClickSchema = new Schema<IOffer18Click>(
  {
    clickId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    offerId: {
      type: Schema.Types.ObjectId,
      ref: 'Offer',
      required: true,
      index: true,
    },
    offer18OfferId: {
      type: String,
      required: true,
      index: true,
    },
    trackingUrl: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['CLICKED', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
      default: 'CLICKED',
      index: true,
    },
    conversionId: { type: String, index: true },
    advertiserPayout: { type: Number },
    rewardCoins: { type: Number, required: true, min: 0 },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry' },
    reversalLedgerEntryId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry' },
    ipAddress: { type: String },
    userAgent: { type: String },
    postbackHistory: { type: [offer18PostbackEventSchema], default: [] },
    approvedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'offer18_clicks',
  }
);

offer18ClickSchema.index({ userId: 1, offerId: 1, createdAt: -1 });
offer18ClickSchema.index(
  { offerId: 1, userId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'APPROVED' } }
);

export const Offer18Click = model<IOffer18Click>('Offer18Click', offer18ClickSchema);
