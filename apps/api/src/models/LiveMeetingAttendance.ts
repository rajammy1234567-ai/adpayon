import { Schema, model, Document, Types } from 'mongoose';

export interface ILiveMeetingAttendance extends Document {
  _id: Types.ObjectId;
  meetingId: Types.ObjectId;
  userId: Types.ObjectId;
  attendanceCodeUsed: string;
  checkedInAt: Date;
  rewardPointsGranted: number;
  ledgerEntryId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const liveMeetingAttendanceSchema = new Schema<ILiveMeetingAttendance>(
  {
    meetingId: { type: Schema.Types.ObjectId, ref: 'LiveMeeting', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    attendanceCodeUsed: { type: String, required: true, trim: true, uppercase: true, maxlength: 32 },
    checkedInAt: { type: Date, required: true, default: Date.now },
    rewardPointsGranted: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'rewardPointsGranted must be an integer' },
    },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry', default: null },
  },
  { timestamps: true, collection: 'live_meeting_attendances' }
);

liveMeetingAttendanceSchema.index({ meetingId: 1, userId: 1 }, { unique: true });

export const LiveMeetingAttendance = model<ILiveMeetingAttendance>(
  'LiveMeetingAttendance',
  liveMeetingAttendanceSchema
);
