import { Schema, model, Document, Types } from 'mongoose';

export type ContentSessionType = 'NEWS' | 'VIDEO';
export type VideoLifecycleState = 'LAUNCHED' | 'IN_BACKGROUND' | 'IN_READING' | 'READY_TO_CLAIM' | 'INVALIDATED';

export interface IContentSession extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  contentType: ContentSessionType;
  contentId: Types.ObjectId;
  attemptId?: string;
  lifecycleState?: VideoLifecycleState;
  backgroundStartedAt?: Date | null;
  eligibleAt?: Date | null;
  invalidatedReason?: string | null;
  startedAt: Date;
  lastHeartbeatAt: Date;
  accumulatedSeconds: number;
  requiredSeconds: number;
  rewardPoints: number;
  lastPlayerTime: number;
  status: 'IN_PROGRESS' | 'COMPLETED';
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const contentSessionSchema = new Schema<IContentSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    contentType: { type: String, enum: ['NEWS', 'VIDEO'], required: true },
    contentId: { type: Schema.Types.ObjectId, required: true, index: true },
    attemptId: { type: String, trim: true },
    lifecycleState: {
      type: String,
      enum: ['LAUNCHED', 'IN_BACKGROUND', 'IN_READING', 'READY_TO_CLAIM', 'INVALIDATED'],
    },
    backgroundStartedAt: { type: Date, default: null },
    eligibleAt: { type: Date, default: null },
    invalidatedReason: { type: String, default: null },
    startedAt: { type: Date, required: true },
    lastHeartbeatAt: { type: Date, required: true },
    accumulatedSeconds: { type: Number, default: 0, min: 0 },
    requiredSeconds: { type: Number, required: true, min: 1 },
    rewardPoints: { type: Number, required: true, min: 0 },
    lastPlayerTime: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['IN_PROGRESS', 'COMPLETED'], default: 'IN_PROGRESS', index: true },
    completedAt: { type: Date },
  },
  { timestamps: true, collection: 'content_sessions' }
);

contentSessionSchema.index({ userId: 1, contentType: 1, contentId: 1 }, { unique: true });

export const ContentSession = model<IContentSession>('ContentSession', contentSessionSchema);
