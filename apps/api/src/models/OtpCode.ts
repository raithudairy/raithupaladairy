import mongoose, { type Document, type Model, type Types } from 'mongoose';
import {
  OTP_MAX_ATTEMPTS,
  OTP_PURPOSES,
  type OtpPurpose,
} from '@raithupaladairy/shared';

export interface IOtpCode {
  userId: Types.ObjectId;
  email: string;
  purpose: OtpPurpose;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  sentAt: Date | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type OtpCodeDocument = IOtpCode & Document<Types.ObjectId>;

const otpCodeSchema = new mongoose.Schema<IOtpCode>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: { type: String, enum: OTP_PURPOSES, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: OTP_MAX_ATTEMPTS, min: 1 },
    sentAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  {
    collection: 'otp_codes',
    timestamps: true,
  },
);

const OTP_RETENTION_TTL_SECONDS = 24 * 60 * 60; // 1 day

otpCodeSchema.index({ userId: 1, purpose: 1, consumedAt: 1, createdAt: -1 });
otpCodeSchema.index({ userId: 1, purpose: 1, sentAt: -1 });
otpCodeSchema.index(
  { consumedAt: 1 },
  {
    expireAfterSeconds: OTP_RETENTION_TTL_SECONDS,
    partialFilterExpression: { consumedAt: { $type: 'date' } },
  },
);
otpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: OTP_RETENTION_TTL_SECONDS });

export const OtpCodeModel: Model<IOtpCode> =
  mongoose.models.OtpCode || mongoose.model<IOtpCode>('OtpCode', otpCodeSchema);
