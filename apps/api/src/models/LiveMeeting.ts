import mongoose, { Document, Schema, Types } from 'mongoose';

export type MeetingPlatform = 'GOOGLE_MEET' | 'ZOOM';
export type MeetingStatus = 'DRAFT' | 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED';
export type MeetingAudienceType = 'ALL_USERS' | 'SELECTED_USERS';

export interface ILiveMeeting extends Document {
  title: string;
  description: string;
  platform: MeetingPlatform;
  meetingUrl: string;
  scheduledAt: Date;
  durationMinutes: number;
  status: MeetingStatus;
  audienceType: MeetingAudienceType;
  targetUserIds: Types.ObjectId[];
  isPublished: boolean;
  publishedAt?: Date | null;
  cancelledAt?: Date | null;
  completedAt?: Date | null;
  cancellationReason?: string;
  lastAnnouncedAt?: Date | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  providerMetadata: {
    providerMode: 'MANUAL_LINK' | 'API_PROVIDER';
    externalMeetingId?: string;
    externalHostId?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const LiveMeetingSchema = new Schema<ILiveMeeting>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    platform: {
      type: String,
      enum: ['GOOGLE_MEET', 'ZOOM'],
      required: true,
    },
    meetingUrl: { type: String, required: true, trim: true, maxlength: 512 },
    scheduledAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, required: true, min: 5, max: 480, default: 60 },
    status: {
      type: String,
      enum: ['DRAFT', 'SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED'],
      default: 'DRAFT',
      index: true,
    },
    audienceType: {
      type: String,
      enum: ['ALL_USERS', 'SELECTED_USERS'],
      default: 'ALL_USERS',
    },
    targetUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isPublished: { type: Boolean, default: false, index: true },
    publishedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, maxlength: 300, default: '' },
    lastAnnouncedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    providerMetadata: {
      providerMode: {
        type: String,
        enum: ['MANUAL_LINK', 'API_PROVIDER'],
        default: 'MANUAL_LINK',
      },
      externalMeetingId: { type: String, trim: true },
      externalHostId: { type: String, trim: true },
    },
  },
  {
    timestamps: true,
  }
);

LiveMeetingSchema.index({ isPublished: 1, scheduledAt: -1 });
LiveMeetingSchema.index({ audienceType: 1, targetUserIds: 1 });

export const LiveMeeting = mongoose.model<ILiveMeeting>('LiveMeeting', LiveMeetingSchema);
