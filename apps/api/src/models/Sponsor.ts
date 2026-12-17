import { Schema, model, Document, Types } from 'mongoose';
import { generateSponsorId, SPONSOR_ID_REGEX } from '../utils/publicIds';

export type SponsorStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

/**
 * Canonical advertiser/sponsor identity record.
 * Multiple campaigns belonging to the same advertiser share one permanent sponsorId.
 * Kept strictly separate from user referral codes and upline sponsorId relationships.
 */
export interface ISponsor extends Document {
  _id: Types.ObjectId;
  sponsorId: string;
  displayName: string;
  status: SponsorStatus;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const sponsorSchema = new Schema<ISponsor>(
  {
    sponsorId: {
      type: String,
      required: [true, 'Sponsor ID is required'],
      immutable: true,
      trim: true,
      uppercase: true,
      default: () => generateSponsorId(),
      validate: {
        validator: (v: string) => SPONSOR_ID_REGEX.test(v),
        message: 'Sponsor ID must match format SPN-XXXXXXXXXXXX',
      },
    },
    displayName: {
      type: String,
      required: [true, 'Sponsor display name is required'],
      trim: true,
      maxlength: [120, 'Sponsor display name cannot exceed 120 characters'],
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED', 'ARCHIVED'],
      default: 'ACTIVE',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Admin creator reference is required'],
    },
  },
  {
    timestamps: true,
    collection: 'sponsors',
  }
);

sponsorSchema.index(
  { sponsorId: 1 },
  {
    unique: true,
    partialFilterExpression: { sponsorId: { $type: 'string' } },
    name: 'uniq_sponsor_public_id',
  }
);
sponsorSchema.index({ status: 1, createdAt: -1 });

export const Sponsor = model<ISponsor>('Sponsor', sponsorSchema);
