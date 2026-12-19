import mongoose, { type Model, type Types } from 'mongoose';
import { PUSH_PLATFORMS, type PushPlatform } from '@raithupaladairy/shared';

export interface IPushToken {
  userId: Types.ObjectId;
  expoPushToken: string;
  platform: PushPlatform;
  updatedAt: Date;
  createdAt: Date;
}

const pushTokenSchema = new mongoose.Schema<IPushToken>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expoPushToken: { type: String, required: true, trim: true },
    platform: { type: String, enum: PUSH_PLATFORMS, default: 'android' },
  },
  {
    collection: 'push_tokens',
    timestamps: true,
  },
);

pushTokenSchema.index({ expoPushToken: 1 }, { unique: true });
pushTokenSchema.index({ userId: 1 });

export const PushTokenModel: Model<IPushToken> =
  mongoose.models.PushToken || mongoose.model<IPushToken>('PushToken', pushTokenSchema);
