import crypto from 'node:crypto';
import type { Types } from 'mongoose';
import {
  OTP_EXPIRY_MINUTES,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_WINDOW,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_WINDOW_MINUTES,
  type OtpPurpose,
} from '@raithupaladairy/shared';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { OtpCodeModel } from '../models/OtpCode.js';
import type { EmailSenderFn } from './emailClient.js';
import { enqueueEmail, sendEmailQueueJobNow } from './emailQueueService.js';
import { buildOtpEmail } from './emailTemplates.js';

export const OTP_SEND_FAILED_MESSAGE =
  'We could not send the code. Please try again in a few minutes or contact the admin.';

export function generateOtpCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtpCode(params: {
  code: string;
  userId: string;
  purpose: OtpPurpose;
  email: string;
}): string {
  const secret = `${env.JWT_ACCESS_SECRET}:otp:v1`;
  const payload = `${params.userId}:${params.purpose}:${params.email.toLowerCase()}:${params.code}`;
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface IssueOtpResult {
  sent: boolean;
  reason?: 'cooldown' | 'window_limit' | 'send_failed';
  retryAfterSeconds?: number;
  expiresAt?: Date;
  error?: string;
}

/**
 * Generates, hashes, stores, and IMMEDIATELY sends a 6-digit OTP email.
 * Enforces 60s resend cooldown and max 3 sends per 15-minute rolling window,
 * counting ONLY OTPs whose email was actually sent (`sentAt != null`).
 */
export async function issueOtpForUser(params: {
  userId: Types.ObjectId;
  recipientName: string;
  email: string;
  purpose: OtpPurpose;
  now?: Date;
  throwOnRateLimit?: boolean;
  throwOnSendFailure?: boolean;
  sender?: EmailSenderFn;
  dailyLimit?: number;
}): Promise<IssueOtpResult> {
  const now = params.now ?? new Date();
  const normalizedEmail = params.email.trim().toLowerCase();
  const windowStart = new Date(now.getTime() - OTP_WINDOW_MINUTES * 60_000);

  // Count ONLY OTPs that were actually delivered (`sentAt != null`)
  const recentSentOtps = await OtpCodeModel.find({
    userId: params.userId,
    purpose: params.purpose,
    sentAt: { $ne: null, $gte: windowStart },
  })
    .sort({ sentAt: -1 })
    .lean<{ sentAt: Date }[]>()
    .exec();

  if (recentSentOtps.length > 0) {
    const lastSentAt = new Date(recentSentOtps[0]!.sentAt);
    const elapsedSec = Math.floor((now.getTime() - lastSentAt.getTime()) / 1000);
    if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
      const retryAfterSeconds = OTP_RESEND_COOLDOWN_SECONDS - elapsedSec;
      if (params.throwOnRateLimit) {
        throw new HttpError(
          429,
          `Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} before requesting another OTP.`,
          { code: 'OTP_COOLDOWN', retryAfterSeconds },
        );
      }
      return { sent: false, reason: 'cooldown', retryAfterSeconds };
    }
  }

  if (recentSentOtps.length >= OTP_MAX_SENDS_PER_WINDOW) {
    const oldestInWindow = new Date(recentSentOtps[recentSentOtps.length - 1]!.sentAt);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (oldestInWindow.getTime() + OTP_WINDOW_MINUTES * 60_000 - now.getTime()) / 1000,
      ),
    );
    const minutesRemaining = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    if (params.throwOnRateLimit) {
      throw new HttpError(
        429,
        `Maximum OTP requests reached. Please try again in ${minutesRemaining} minute${minutesRemaining === 1 ? '' : 's'}.`,
        { code: 'OTP_RESEND_LIMIT', retryAfterSeconds },
      );
    }
    return { sent: false, reason: 'window_limit', retryAfterSeconds };
  }

  const code = generateOtpCode();
  const codeHash = hashOtpCode({
    code,
    userId: params.userId.toString(),
    purpose: params.purpose,
    email: normalizedEmail,
  });
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60_000);

  const otpDoc = await OtpCodeModel.create({
    userId: params.userId,
    email: normalizedEmail,
    purpose: params.purpose,
    codeHash,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    sentAt: null,
    expiresAt,
    consumedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const tpl = buildOtpEmail({
    recipientName: params.recipientName,
    code,
    purpose: params.purpose,
    expiryMinutes: OTP_EXPIRY_MINUTES,
  });

  // Priority 1 in email_queue, sent immediately below instead of waiting for worker tick
  const job = await enqueueEmail({
    to: normalizedEmail,
    template: 'email_otp',
    subject: tpl.subject,
    priority: 1,
    maxAttempts: 3,
    nextAttemptAt: now,
    payload: {
      recipientName: params.recipientName,
      code,
      purpose: params.purpose,
      expiryMinutes: OTP_EXPIRY_MINUTES,
    },
  });

  const sendResult = await sendEmailQueueJobNow(job._id, {
    now,
    sender: params.sender,
    dailyLimit: params.dailyLimit,
  });

  if (!sendResult.sent) {
    // Invalidate unsent OTP and keep sentAt = null so failed sends NEVER count toward limits
    await OtpCodeModel.updateOne(
      { _id: otpDoc._id },
      { $set: { consumedAt: now, sentAt: null } },
    ).exec();

    if (params.throwOnSendFailure) {
      throw new HttpError(502, OTP_SEND_FAILED_MESSAGE, { code: 'OTP_SEND_FAILED' });
    }
    return { sent: false, reason: 'send_failed', error: sendResult.error };
  }

  // Email delivered — stamp sentAt and invalidate any earlier unconsumed OTPs
  await Promise.all([
    OtpCodeModel.updateOne({ _id: otpDoc._id }, { $set: { sentAt: now } }).exec(),
    OtpCodeModel.updateMany(
      {
        userId: params.userId,
        purpose: params.purpose,
        consumedAt: null,
        _id: { $ne: otpDoc._id },
      },
      { $set: { consumedAt: now } },
    ).exec(),
  ]);

  return { sent: true, expiresAt };
}

export type VerifyOtpResult =
  | { ok: true; email: string }
  | {
      ok: false;
      code: 'OTP_MISSING' | 'OTP_EXPIRED' | 'OTP_MAX_ATTEMPTS' | 'OTP_INVALID';
      message: string;
    };

/**
 * Verifies a 6-digit OTP against the latest unconsumed OTP record for the user & purpose.
 * When `consume` is true, marks the OTP as consumed on match so it cannot be reused.
 */
export async function verifyOtpForUser(params: {
  userId: Types.ObjectId;
  purpose: OtpPurpose;
  code: string;
  email?: string;
  consume: boolean;
  now?: Date;
}): Promise<VerifyOtpResult> {
  const now = params.now ?? new Date();
  const record = await OtpCodeModel.findOne({
    userId: params.userId,
    purpose: params.purpose,
    sentAt: { $ne: null },
    consumedAt: null,
  })
    .sort({ sentAt: -1 })
    .exec();

  if (!record) {
    return {
      ok: false,
      code: 'OTP_MISSING',
      message: 'No active OTP found. Please request a new code.',
    };
  }

  if (record.expiresAt <= now) {
    record.consumedAt = now;
    await record.save();
    return {
      ok: false,
      code: 'OTP_EXPIRED',
      message: 'This OTP has expired. Please request a new code.',
    };
  }

  if (record.attempts >= record.maxAttempts) {
    record.consumedAt = now;
    await record.save();
    return {
      ok: false,
      code: 'OTP_MAX_ATTEMPTS',
      message: 'Too many invalid attempts. Please request a new OTP.',
    };
  }

  if (params.email && record.email !== params.email.trim().toLowerCase()) {
    record.attempts += 1;
    if (record.attempts >= record.maxAttempts) record.consumedAt = now;
    await record.save();
    return {
      ok: false,
      code: record.attempts >= record.maxAttempts ? 'OTP_MAX_ATTEMPTS' : 'OTP_INVALID',
      message:
        record.attempts >= record.maxAttempts
          ? 'Too many invalid attempts. Please request a new OTP.'
          : 'Invalid OTP code. Please try again.',
    };
  }

  const candidateHash = hashOtpCode({
    code: params.code,
    userId: params.userId.toString(),
    purpose: params.purpose,
    email: record.email,
  });

  if (!timingSafeHexEqual(candidateHash, record.codeHash)) {
    record.attempts += 1;
    const exhausted = record.attempts >= record.maxAttempts;
    if (exhausted) {
      record.consumedAt = now;
    }
    await record.save();
    return {
      ok: false,
      code: exhausted ? 'OTP_MAX_ATTEMPTS' : 'OTP_INVALID',
      message: exhausted
        ? 'Too many invalid attempts. Please request a new OTP.'
        : 'Invalid OTP code. Please try again.',
    };
  }

  if (params.consume) {
    record.consumedAt = now;
    await record.save();
  }

  return { ok: true, email: record.email };
}
