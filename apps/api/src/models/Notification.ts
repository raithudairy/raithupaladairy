import mongoose, { type Document, type Model, type Types } from 'mongoose';
import { NOTIFICATION_TYPES, type NotificationType } from '@raithupaladairy/shared';

export interface INotification {
  userId: Types.ObjectId;
  type: NotificationType;
  groupKey: string | null;
  groupCount: number;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = INotification & Document<Types.ObjectId>;

const notificationSchema = new mongoose.Schema<INotification>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    groupKey: { type: String, default: null },
    groupCount: { type: Number, default: 1, min: 1 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    link: { type: String, default: null, trim: true, maxlength: 200 },
    isRead: { type: Boolean, default: false },
  },
  {
    collection: 'notifications',
    timestamps: true,
  },
);

const READ_NOTIFICATION_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, groupKey: 1 });
notificationSchema.index(
  { updatedAt: 1 },
  {
    expireAfterSeconds: READ_NOTIFICATION_TTL_SECONDS,
    partialFilterExpression: { isRead: true },
  },
);

export const NotificationModel: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>('Notification', notificationSchema);
