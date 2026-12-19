import mongoose, { type Document, type Model, type Types } from 'mongoose';
import {
  EMAIL_QUEUE_STATUSES,
  EMAIL_TEMPLATES,
  type EmailQueueStatus,
  type EmailTemplate,
} from '@raithupaladairy/shared';

export interface IEmailQueue {
  to: string;
  template: EmailTemplate;
  subject: string;
  payload: Record<string, unknown>;
  status: EmailQueueStatus;
  priority: number;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  sentAt: Date | null;
  sentDateIst: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailQueueDocument = IEmailQueue & Document<Types.ObjectId>;

const emailQueueSchema = new mongoose.Schema<IEmailQueue>(
  {
    to: { type: String, required: true, lowercase: true, trim: true },
    template: { type: String, enum: EMAIL_TEMPLATES, required: true },
    subject: { type: String, required: true, trim: true, maxlength: 250 },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: EMAIL_QUEUE_STATUSES, default: 'pending' },
    priority: { type: Number, default: 2, min: 1, max: 10 },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1, max: 10 },
    nextAttemptAt: { type: Date, required: true, default: () => new Date() },
    lastError: { type: String, default: null, maxlength: 1000 },
    sentAt: { type: Date, default: null },
    sentDateIst: { type: String, default: null },
  },
  {
    collection: 'email_queue',
    timestamps: true,
  },
);

const FINISHED_EMAIL_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

emailQueueSchema.index({ status: 1, nextAttemptAt: 1, priority: 1, createdAt: 1 });
emailQueueSchema.index({ status: 1, sentDateIst: 1 });
emailQueueSchema.index(
  { updatedAt: 1 },
  {
    expireAfterSeconds: FINISHED_EMAIL_TTL_SECONDS,
    partialFilterExpression: { status: { $in: ['sent', 'failed'] } },
  },
);

export const EmailQueueModel: Model<IEmailQueue> =
  mongoose.models.EmailQueue ||
  mongoose.model<IEmailQueue>('EmailQueue', emailQueueSchema);
