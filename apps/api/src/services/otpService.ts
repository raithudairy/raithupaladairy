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
import { enqueueEmail } from './emailQueueService.js';
import { buildOtpEmail } from './emailTemplates.js';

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
  reason?: 'cooldown' | 'window_limit';
  retryAfterSeconds?: number;
  expiresAt?: Date;
}

/**
 * Generates, hashes, stores, and queues a 6-digit OTP email.
 * Enforces 60s resend cooldown and max 3 sends per 15-minute rolling window.
 */
export async function issueOtpForUser(params: {
  userId: Types.ObjectId;
  recipientName: string;
  email: string;
  purpose: OtpPurpose;
  now?: Date;
  throwOnRateLimit?: boolean;
}): Promise<IssueOtpResult> {
  const now = params.now ?? new Date();
  const normalizedEmail = params.email.trim().toLowerCase();
  const windowStart = new Date(now.getTime() - OTP_WINDOW_MINUTES * 60_000);

  const recentOtps = await OtpCodeModel.find({
    userId: params.userId,
    purpose: params.purpose,
    createdAt: { $gte: windowStart },
  })
    .sort({ createdAt: -1 })
    .lean<{ createdAt: Date }[]>()
    .exec();

  if (recentOtps.length > 0) {
    const lastCreated = new Date(recentOtps[0]!.createdAt);
    const elapsedSec = Math.floor((now.getTime() - lastCreated.getTime()) / 1000);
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

  if (recentOtps.length >= OTP_MAX_SENDS_PER_WINDOW) {
    const oldestInWindow = new Date(recentOtps[recentOtps.length - 1]!.createdAt);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (oldestInWindow.getTime() + OTP_WINDOW_MINUTES * 60_000 - now.getTime()) / 1000,
      ),
    );
    if (params.throwOnRateLimit) {
      throw new HttpError(
        429,
        'Maximum OTP requests reached. Please try again later.',
        { code: 'OTP_RESEND_LIMIT', retryAfterSeconds },
      );
    }
    return { sent: false, reason: 'window_limit', retryAfterSeconds };
  }

  // Invalidate any previously unconsumed OTPs for the same user & purpose
  await OtpCodeModel.updateMany(
    { userId: params.userId, purpose: params.purpose, consumedAt: null },
    { $set: { consumedAt: now } },
  ).exec();

  const code = generateOtpCode();
  const codeHash = hashOtpCode({
    code,
    userId: params.userId.toString(),
    purpose: params.purpose,
    email: normalizedEmail,
  });
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60_000);

  await OtpCodeModel.create({
    userId: params.userId,
    email: normalizedEmail,
    purpose: params.purpose,
    codeHash,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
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

  // Priority 1 so time-sensitive OTPs always jump ahead of bulk bill emails
  await enqueueEmail({
    to: normalizedEmail,
    template: 'email_otp',
    subject: tpl.subject,
    priority: 1,
    maxAttempts: 3,
    payload: {
      recipientName: params.recipientName,
      code,
      purpose: params.purpose,
      expiryMinutes: OTP_EXPIRY_MINUTES,
    },
  });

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
    consumedAt: null,
  })
    .sort({ createdAt: -1 })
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
