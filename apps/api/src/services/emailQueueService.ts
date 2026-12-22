import mongoose, { type Types } from 'mongoose';
import {
  getIstDate,
  type EmailQueueFailedItemDTO,
  type EmailQueueSummaryDTO,
  type EmailTemplate,
  type PaymentMethod,
} from '@raithupaladairy/shared';
import { env } from '../config/env.js';
import { BillModel } from '../models/Bill.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { EmailQueueModel, type IEmailQueue } from '../models/EmailQueue.js';
import { UserModel } from '../models/User.js';
import { hydrateBillDTO, type BillLean } from './billingService.js';
import {
  redactEmailSecrets,
  sendTransactionalEmail,
  type EmailAttachment,
  type EmailSenderFn,
  type OutgoingEmail,
} from './emailClient.js';
import {
  buildBillPdfEmail,
  buildNewRegistrationEmail,
  buildOtpEmail,
  buildPaymentReceiptEmail,
} from './emailTemplates.js';
import { buildBillPdfFilename, generateBillPdfBuffer } from './pdfService.js';

export type EmailQueueLean = IEmailQueue & { _id: Types.ObjectId };

// Backoff delays in ms: 30s, 2m, 10m, 30m, 1h
const BACKOFF_MS = [
  30_000,
  2 * 60_000,
  10 * 60_000,
  30 * 60_000,
  60 * 60_000,
];

const STALE_PROCESSING_MS = 5 * 60_000;

export function getRetryDelayMs(attemptNumber: number): number {
  const idx = Math.max(0, Math.min(attemptNumber - 1, BACKOFF_MS.length - 1));
  return BACKOFF_MS[idx]!;
}

/**
 * Returns the UTC Date representing 00:00:05 IST on the day after `now`'s IST date.
 * IST is a fixed UTC+05:30 offset with no daylight saving time.
 */
export function getNextIstMidnightUtc(now: Date = new Date()): Date {
  const istDate = getIstDate(now); // YYYY-MM-DD
  const [y, m, d] = istDate.split('-').map(Number);
  // 00:00:05 IST on (date + 1) === 18:30:05 UTC on `date`
  return new Date(Date.UTC(y!, m! - 1, d!, 18, 30, 5));
}

export async function getSentTodayCount(dateIst: string = getIstDate()): Promise<number> {
  return EmailQueueModel.countDocuments({
    status: 'sent',
    sentDateIst: dateIst,
  }).exec();
}

export async function getRemainingDailyQuota(
  now: Date = new Date(),
  dailyLimit: number = env.EMAIL_DAILY_LIMIT,
): Promise<number> {
  const sentToday = await getSentTodayCount(getIstDate(now));
  return Math.max(0, dailyLimit - sentToday);
}

export async function enqueueEmail(params: {
  to: string;
  template: EmailTemplate;
  subject: string;
  payload: Record<string, unknown>;
  priority?: number;
  maxAttempts?: number;
  nextAttemptAt?: Date;
}): Promise<EmailQueueLean> {
  const doc = await EmailQueueModel.create({
    to: params.to.trim().toLowerCase(),
    template: params.template,
    subject: params.subject,
    payload: params.payload,
    status: 'pending',
    priority: params.priority ?? 2,
    attempts: 0,
    maxAttempts: params.maxAttempts ?? 5,
    nextAttemptAt: params.nextAttemptAt ?? new Date(),
    lastError: null,
    sentAt: null,
    sentDateIst: null,
  });
  return doc.toObject() as EmailQueueLean;
}

export async function enqueueNewRegistrationEmails(params: {
  customerName: string;
  customerPhone: string;
}): Promise<number> {
  const admins = await UserModel.find({
    role: 'admin',
    isActive: true,
    emailVerified: true,
    email: { $type: 'string' },
  })
    .select('email')
    .lean<{ email: string }[]>()
    .exec();

  if (admins.length === 0) return 0;
  const tpl = buildNewRegistrationEmail(params);
  await Promise.all(
    admins.map((admin) =>
      enqueueEmail({
        to: admin.email,
        template: 'new_registration',
        subject: tpl.subject,
        priority: 2,
        payload: {
          customerName: params.customerName,
          customerPhone: params.customerPhone,
        },
      }),
    ),
  );
  return admins.length;
}

export async function enqueueBillEmailIfVerified(params: {
  billId: Types.ObjectId;
  customerId: Types.ObjectId;
  month: string;
  regenerated: boolean;
  nextAttemptAt?: Date;
}): Promise<boolean> {
  const customer = await UserModel.findById(params.customerId)
    .select('name email emailVerified')
    .lean<{ name: string; email: string | null; emailVerified: boolean }>()
    .exec();

  if (!customer || !customer.emailVerified || !customer.email) {
    return false;
  }

  const label = params.regenerated ? 'Updated milk bill' : 'Your milk bill';
  await enqueueEmail({
    to: customer.email,
    template: 'bill_pdf',
    subject: `${label} for ${params.month} — RaithuPalaDairy`,
    priority: 3,
    nextAttemptAt: params.nextAttemptAt,
    payload: {
      billId: params.billId.toString(),
      customerId: params.customerId.toString(),
      month: params.month,
      regenerated: params.regenerated,
    },
  });
  return true;
}

export async function enqueuePaymentReceiptEmailIfVerified(params: {
  customerId: Types.ObjectId;
  receiptNumber: string;
  billMonth: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  totalPaidForMonthPaise: number;
  remainingBalancePaise: number;
  advancePaise: number;
}): Promise<boolean> {
  const customer = await UserModel.findById(params.customerId)
    .select('name email emailVerified')
    .lean<{ name: string; email: string | null; emailVerified: boolean }>()
    .exec();

  if (!customer || !customer.emailVerified || !customer.email) {
    return false;
  }

  const tpl = buildPaymentReceiptEmail({
    customerName: customer.name,
    receiptNumber: params.receiptNumber,
    billMonth: params.billMonth,
    amountPaise: params.amountPaise,
    paidOn: params.paidOn,
    method: params.method,
    reference: params.reference,
    totalPaidForMonthPaise: params.totalPaidForMonthPaise,
    remainingBalancePaise: params.remainingBalancePaise,
    advancePaise: params.advancePaise,
  });

  await enqueueEmail({
    to: customer.email,
    template: 'payment_receipt',
    subject: tpl.subject,
    priority: 2,
    payload: {
      customerName: customer.name,
      receiptNumber: params.receiptNumber,
      billMonth: params.billMonth,
      amountPaise: params.amountPaise,
      paidOn: params.paidOn,
      method: params.method,
      reference: params.reference,
      totalPaidForMonthPaise: params.totalPaidForMonthPaise,
      remainingBalancePaise: params.remainingBalancePaise,
      advancePaise: params.advancePaise,
    },
  });
  return true;
}

async function renderQueuedEmail(job: EmailQueueLean): Promise<OutgoingEmail> {
  const p = job.payload;

  switch (job.template) {
    case 'new_registration': {
      const tpl = buildNewRegistrationEmail({
        customerName: String(p.customerName ?? 'Customer'),
        customerPhone: String(p.customerPhone ?? ''),
      });
      return { to: job.to, ...tpl };
    }
    case 'email_otp': {
      const tpl = buildOtpEmail({
        recipientName: String(p.recipientName ?? 'User'),
        code: String(p.code ?? ''),
        purpose: p.purpose === 'reset_password' ? 'reset_password' : 'verify_email',
        expiryMinutes: Number(p.expiryMinutes ?? 10),
      });
      return { to: job.to, ...tpl, isOtp: true };
    }
    case 'payment_receipt': {
      const tpl = buildPaymentReceiptEmail({
        customerName: String(p.customerName ?? 'Customer'),
        receiptNumber: String(p.receiptNumber ?? ''),
        billMonth: String(p.billMonth ?? ''),
        amountPaise: Number(p.amountPaise ?? 0),
        paidOn: String(p.paidOn ?? ''),
        method: (p.method as PaymentMethod) ?? 'cash',
        reference: typeof p.reference === 'string' ? p.reference : null,
        totalPaidForMonthPaise: Number(p.totalPaidForMonthPaise ?? 0),
        remainingBalancePaise: Number(p.remainingBalancePaise ?? 0),
        advancePaise: Number(p.advancePaise ?? 0),
      });
      return { to: job.to, ...tpl };
    }
    case 'bill_pdf': {
      const billId = String(p.billId ?? '');
      if (!mongoose.Types.ObjectId.isValid(billId)) {
        throw new Error(`Invalid billId in email_queue payload: ${billId}`);
      }
      const billDoc = await BillModel.findById(billId).lean<BillLean>().exec();
      if (!billDoc) {
        throw new Error(`Bill ${billId} no longer exists`);
      }

      const [customer, entries, bill] = await Promise.all([
        UserModel.findById(billDoc.customerId)
          .select('name phone')
          .lean<{ name: string; phone: string }>()
          .exec(),
        CustomerMilkEntryModel.find({
          customerId: billDoc.customerId,
          month: billDoc.month,
        })
          .sort({ date: 1, session: 1 })
          .select('date session quantityMl')
          .lean<{ date: string; session: 'morning' | 'evening'; quantityMl: number }[]>()
          .exec(),
        hydrateBillDTO(billDoc),
      ]);

      if (!customer) {
        throw new Error(`Customer ${billDoc.customerId.toString()} not found for bill email`);
      }

      const pdfBuffer = await generateBillPdfBuffer({
        customerName: customer.name,
        customerPhone: customer.phone,
        bill,
        entries,
      });
      const { filename } = buildBillPdfFilename(customer.name, bill.month);
      const attachment: EmailAttachment = {
        name: filename,
        contentBase64: pdfBuffer.toString('base64'),
      };

      const tpl = buildBillPdfEmail({
        customerName: customer.name,
        month: bill.month,
        totalMl: bill.totalMl,
        milkChargesPaise: bill.milkChargesPaise,
        previousDuePaise: bill.previousDuePaise,
        advanceAppliedPaise: bill.advanceAppliedPaise,
        finalAmountPaise: bill.finalAmountPaise,
        regenerated: Boolean(p.regenerated),
      });

      return {
        to: job.to,
        ...tpl,
        attachments: [attachment],
      };
    }
  }
}

export interface ImmediateSendResult {
  sent: boolean;
  error?: string;
}

/**
 * Sends a single queued email immediately (used for time-sensitive OTP emails).
 * Checks the daily quota, updates email_queue status/attempts/lastError, and scrubs OTP payloads.
 */
export async function sendEmailQueueJobNow(
  jobId: Types.ObjectId,
  options: {
    sender?: EmailSenderFn;
    now?: Date;
    dailyLimit?: number;
  } = {},
): Promise<ImmediateSendResult> {
  const now = options.now ?? new Date();
  const dailyLimit = options.dailyLimit ?? env.EMAIL_DAILY_LIMIT;
  const sender = options.sender ?? sendTransactionalEmail;
  const todayIst = getIstDate(now);

  const claimed = await EmailQueueModel.findOneAndUpdate(
    { _id: jobId, status: 'pending' },
    { $set: { status: 'processing' } },
    { returnDocument: 'after' },
  )
    .lean<EmailQueueLean>()
    .exec();

  if (!claimed) {
    return { sent: false, error: 'Email job could not be claimed.' };
  }

  const remaining = await getRemainingDailyQuota(now, dailyLimit);
  if (remaining <= 0) {
    const limitError = `Daily email limit reached (${dailyLimit}/day).`;
    console.error(
      `[email-queue] Immediate send blocked job=${claimed._id.toString()} to=${claimed.to} template=${claimed.template}: ${limitError}`,
    );
    await EmailQueueModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: 'failed',
          attempts: claimed.attempts + 1,
          lastError: limitError,
          ...(claimed.template === 'email_otp'
            ? { payload: { purpose: claimed.payload.purpose, redacted: true } }
            : {}),
        },
      },
    ).exec();
    return { sent: false, error: limitError };
  }

  try {
    const outgoing = await renderQueuedEmail(claimed);
    await sender(outgoing);
    await EmailQueueModel.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: 'sent',
          sentAt: now,
          sentDateIst: todayIst,
          lastError: null,
          ...(claimed.template === 'email_otp'
            ? { payload: { purpose: claimed.payload.purpose, redacted: true } }
            : {}),
        },
        $inc: { attempts: 1 },
      },
    ).exec();
    return { sent: true };
  } catch (err) {
    const nextAttempts = claimed.attempts + 1;
    const safeError = redactEmailSecrets(
      err instanceof Error ? err.message : String(err),
    ).slice(0, 950);

    console.error(
      `[email-queue] Immediate send failed job=${claimed._id.toString()} to=${claimed.to} template=${claimed.template} attempt=${nextAttempts}/${claimed.maxAttempts}: ${safeError}`,
    );

    if (claimed.template === 'email_otp' || nextAttempts >= claimed.maxAttempts) {
      await EmailQueueModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'failed',
            attempts: nextAttempts,
            lastError: safeError,
            ...(claimed.template === 'email_otp'
              ? { payload: { purpose: claimed.payload.purpose, redacted: true } }
              : {}),
          },
        },
      ).exec();
    } else {
      const delayMs = getRetryDelayMs(nextAttempts);
      await EmailQueueModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'pending',
            attempts: nextAttempts,
            nextAttemptAt: new Date(now.getTime() + delayMs),
            lastError: safeError,
          },
        },
      ).exec();
    }

    return { sent: false, error: safeError };
  }
}

export interface ProcessQueueResult {
  sent: number;
  failed: number;
  requeued: number;
  deferredByLimit: number;
}

/**
 * Processes due items in `email_queue` respecting `EMAIL_DAILY_LIMIT`.
 * Any remaining due items when the daily cap is hit are deferred to next IST midnight.
 */
export async function processEmailQueueBatch(options: {
  sender?: EmailSenderFn;
  now?: Date;
  maxJobs?: number;
  dailyLimit?: number;
} = {}): Promise<ProcessQueueResult> {
  const now = options.now ?? new Date();
  const maxJobs = options.maxJobs ?? 25;
  const dailyLimit = options.dailyLimit ?? env.EMAIL_DAILY_LIMIT;
  const sender = options.sender ?? sendTransactionalEmail;
  const todayIst = getIstDate(now);

  // Recover jobs stuck in `processing` if a previous instance crashed mid-send
  await EmailQueueModel.updateMany(
    {
      status: 'processing',
      updatedAt: { $lt: new Date(now.getTime() - STALE_PROCESSING_MS) },
    },
    { $set: { status: 'pending', nextAttemptAt: now } },
  ).exec();

  const result: ProcessQueueResult = {
    sent: 0,
    failed: 0,
    requeued: 0,
    deferredByLimit: 0,
  };

  for (let i = 0; i < maxJobs; i++) {
    const remaining = await getRemainingDailyQuota(now, dailyLimit);
    if (remaining <= 0) {
      const nextMidnight = getNextIstMidnightUtc(now);
      const deferred = await EmailQueueModel.updateMany(
        { status: 'pending', nextAttemptAt: { $lte: now } },
        { $set: { nextAttemptAt: nextMidnight } },
      ).exec();
      result.deferredByLimit += deferred.modifiedCount;
      break;
    }

    const claimed = await EmailQueueModel.findOneAndUpdate(
      { status: 'pending', nextAttemptAt: { $lte: now } },
      { $set: { status: 'processing' } },
      {
        returnDocument: 'after',
        sort: { priority: 1, nextAttemptAt: 1, createdAt: 1 },
      },
    )
      .lean<EmailQueueLean>()
      .exec();

    if (!claimed) {
      break;
    }

    try {
      const outgoing = await renderQueuedEmail(claimed);
      await sender(outgoing);
      await EmailQueueModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'sent',
            sentAt: now,
            sentDateIst: todayIst,
            lastError: null,
            // Scrub OTP plaintext from payload once delivered
            ...(claimed.template === 'email_otp'
              ? { payload: { purpose: claimed.payload.purpose, redacted: true } }
              : {}),
          },
          $inc: { attempts: 1 },
        },
      ).exec();
      result.sent += 1;
    } catch (err) {
      const nextAttempts = claimed.attempts + 1;
      const safeError = redactEmailSecrets(
        err instanceof Error ? err.message : String(err),
      ).slice(0, 950);

      if (nextAttempts >= claimed.maxAttempts) {
        console.error(
          `[email-queue] Job failed permanently job=${claimed._id.toString()} to=${claimed.to} template=${claimed.template} attempts=${nextAttempts}/${claimed.maxAttempts}: ${safeError}`,
        );
        await EmailQueueModel.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'failed',
              attempts: nextAttempts,
              lastError: safeError,
              ...(claimed.template === 'email_otp'
                ? { payload: { purpose: claimed.payload.purpose, redacted: true } }
                : {}),
            },
          },
        ).exec();
        result.failed += 1;
      } else {
        const delayMs = getRetryDelayMs(nextAttempts);
        const nextRetryAt = new Date(now.getTime() + delayMs);
        console.error(
          `[email-queue] Job send failed; retrying job=${claimed._id.toString()} to=${claimed.to} template=${claimed.template} attempts=${nextAttempts}/${claimed.maxAttempts} nextRetry=${nextRetryAt.toISOString()}: ${safeError}`,
        );
        await EmailQueueModel.updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'pending',
              attempts: nextAttempts,
              nextAttemptAt: nextRetryAt,
              lastError: safeError,
            },
          },
        ).exec();
        result.requeued += 1;
      }
    }
  }

  return result;
}

let workerTimer: NodeJS.Timeout | null = null;
let workerTickRunning = false;

export function startEmailWorker(intervalMs: number = env.EMAIL_WORKER_INTERVAL_MS): void {
  if (workerTimer) return;
  if (env.NODE_ENV === 'test') return;

  const tick = async () => {
    if (workerTickRunning) return;
    if (mongoose.connection.readyState !== 1) return;
    workerTickRunning = true;
    try {
      await processEmailQueueBatch({ maxJobs: 10 });
    } catch (err) {
      const safeMsg = redactEmailSecrets(err instanceof Error ? err.message : String(err));
      console.error('[email-worker] Tick failed:', safeMsg);
    } finally {
      workerTickRunning = false;
    }
  };

  workerTimer = setInterval(() => {
    void tick();
  }, intervalMs);
  workerTimer.unref?.();
}

export function stopEmailWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

export async function getEmailQueueSummary(): Promise<EmailQueueSummaryDTO> {
  const todayIst = getIstDate();
  const [
    pendingCount,
    processingCount,
    retryingCount,
    sentTodayCount,
    sentTotalCount,
    failedCount,
    problemDocs,
  ] = await Promise.all([
    EmailQueueModel.countDocuments({ status: 'pending' }).exec(),
    EmailQueueModel.countDocuments({ status: 'processing' }).exec(),
    EmailQueueModel.countDocuments({
      status: 'pending',
      attempts: { $gt: 0 },
      lastError: { $ne: null },
    }).exec(),
    EmailQueueModel.countDocuments({ status: 'sent', sentDateIst: todayIst }).exec(),
    EmailQueueModel.countDocuments({ status: 'sent' }).exec(),
    EmailQueueModel.countDocuments({ status: 'failed' }).exec(),
    EmailQueueModel.find({
      $or: [
        { status: 'failed' },
        { status: 'pending', attempts: { $gt: 0 }, lastError: { $ne: null } },
      ],
    })
      .sort({ status: 1, updatedAt: -1 })
      .limit(30)
      .lean<EmailQueueLean[]>()
      .exec(),
  ]);

  const recentFailed: EmailQueueFailedItemDTO[] = problemDocs.map((doc) => ({
    id: doc._id.toString(),
    to: doc.to,
    template: doc.template,
    subject: doc.subject,
    status: doc.status,
    attempts: doc.attempts,
    maxAttempts: doc.maxAttempts,
    nextAttemptAt:
      doc.status === 'pending' && doc.nextAttemptAt
        ? new Date(doc.nextAttemptAt).toISOString()
        : null,
    lastError: doc.lastError ?? null,
    updatedAt: new Date(doc.updatedAt).toISOString(),
  }));

  return {
    pendingCount,
    processingCount,
    retryingCount,
    sentTodayCount,
    sentTotalCount,
    dailyLimit: env.EMAIL_DAILY_LIMIT,
    remainingTodayCount: Math.max(0, env.EMAIL_DAILY_LIMIT - sentTodayCount),
    failedCount,
    recentFailed,
  };
}

export async function retryFailedEmail(id: Types.ObjectId): Promise<boolean> {
  const updated = await EmailQueueModel.findOneAndUpdate(
    { _id: id, status: 'failed' },
    {
      $set: {
        status: 'pending',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
      },
    },
    { returnDocument: 'after' },
  )
    .lean()
    .exec();
  return Boolean(updated);
}

export async function clearFailedEmails(): Promise<number> {
  const result = await EmailQueueModel.deleteMany({ status: 'failed' }).exec();
  return result.deletedCount ?? 0;
}

export async function deleteFailedEmail(id: Types.ObjectId): Promise<boolean> {
  const result = await EmailQueueModel.deleteOne({ _id: id, status: 'failed' }).exec();
  return (result.deletedCount ?? 0) > 0;
}
