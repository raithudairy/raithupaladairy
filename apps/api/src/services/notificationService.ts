import type { Types } from 'mongoose';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  formatSessionLabel,
  type MilkSession,
  type NotificationDTO,
  type NotificationType,
} from '@raithupaladairy/shared';
import { NotificationModel, type INotification } from '../models/Notification.js';
import { UserModel } from '../models/User.js';
import { sendPushToUsers } from './pushService.js';

export type NotificationLean = INotification & { _id: Types.ObjectId };

export function toNotificationDTO(doc: NotificationLean): NotificationDTO {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    type: doc.type,
    groupKey: doc.groupKey ?? null,
    message: doc.message,
    link: doc.link ?? null,
    isRead: doc.isRead,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export async function createNotification(params: {
  userId: Types.ObjectId;
  type: NotificationType;
  message: string;
  link?: string | null;
  groupKey?: string | null;
}): Promise<NotificationLean> {
  const doc = await NotificationModel.create({
    userId: params.userId,
    type: params.type,
    message: params.message,
    link: params.link ?? null,
    groupKey: params.groupKey ?? null,
    groupCount: 1,
    isRead: false,
  });

  // Fire-and-forget Android push notification (banner + sound via Expo/FCM)
  void sendPushToUsers({
    userIds: [params.userId],
    type: params.type,
    message: params.message,
    link: params.link ?? null,
  });

  return doc.toObject() as NotificationLean;
}

export async function notifyAdminsNewCustomer(params: {
  customerId: Types.ObjectId;
  customerName: string;
  customerPhone: string;
}): Promise<number> {
  const admins = await UserModel.find({ role: 'admin', isActive: true })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>()
    .exec();

  if (admins.length === 0) return 0;

  const message = `New customer registered: ${params.customerName} (${params.customerPhone}).`;
  const link = `/admin/people/customers/${params.customerId.toString()}`;

  await NotificationModel.insertMany(
    admins.map((admin) => ({
      userId: admin._id,
      type: 'new_customer' as NotificationType,
      groupKey: null,
      groupCount: 1,
      message,
      link,
      isRead: false,
    })),
  );

  void sendPushToUsers({
    userIds: admins.map((a) => a._id),
    type: 'new_customer',
    message,
    link,
  });

  return admins.length;
}

/**
 * Creates a customer milk_entry notification AND a grouped admin notification
 * ("N entries added by <Worker> today") to avoid flooding the admin bell.
 */
export async function notifyDeliveryMilkEntry(params: {
  customerId: Types.ObjectId;
  deliveryWorkerId: Types.ObjectId;
  deliveryWorkerName: string;
  date: string;
  session: MilkSession;
  quantityMl: number;
}): Promise<void> {
  const sessionLabel = formatSessionLabel(params.session);
  const qtyLabel = formatLitres(params.quantityMl);
  const dateLabel = formatBusinessDate(params.date);

  const admins = await UserModel.find({ role: 'admin', isActive: true })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>()
    .exec();

  const groupKey = `delivery:${params.deliveryWorkerId.toString()}:${params.date}`;

  await Promise.all([
    createNotification({
      userId: params.customerId,
      type: 'milk_entry',
      message: `${sessionLabel} milk recorded: ${qtyLabel} on ${dateLabel}.`,
      link: '/customer/milk',
    }),
    ...admins.map(async (admin) => {
      const existing = await NotificationModel.findOne({
        userId: admin._id,
        groupKey,
      }).exec();

      if (existing) {
        const nextCount = (existing.groupCount ?? 1) + 1;
        existing.groupCount = nextCount;
        existing.message = `${nextCount} milk entries added by ${params.deliveryWorkerName} on ${dateLabel}.`;
        existing.isRead = false;
        existing.createdAt = new Date();
        await existing.save();

        void sendPushToUsers({
          userIds: [admin._id],
          type: 'milk_entry',
          message: existing.message,
          link: '/admin/overview',
        });
      } else {
        await createNotification({
          userId: admin._id,
          type: 'milk_entry',
          groupKey,
          message: `1 milk entry added by ${params.deliveryWorkerName} on ${dateLabel}.`,
          link: `/admin/overview`,
        });
      }
    }),
  ]);
}

/**
 * Creates a single concise notification for the customer after an admin bulk milk add.
 */
export async function notifyAdminBulkMilkEntry(params: {
  customerId: Types.ObjectId;
  session: MilkSession;
  quantityMl: number;
  dates: string[];
}): Promise<void> {
  if (params.dates.length === 0) return;
  const sessionLabel = formatSessionLabel(params.session);
  const qtyLabel = formatLitres(params.quantityMl);
  const message =
    params.dates.length === 1
      ? `${sessionLabel} milk recorded: ${qtyLabel} on ${formatBusinessDate(params.dates[0]!)}.`
      : `${sessionLabel} milk recorded: ${qtyLabel} for ${params.dates.length} dates.`;

  await createNotification({
    userId: params.customerId,
    type: 'milk_entry',
    message,
    link: '/customer/milk',
  });
}

export async function notifyBillGenerated(params: {
  customerId: Types.ObjectId;
  month: string;
  finalAmountPaise: number;
}): Promise<void> {
  const monthLabel = formatMonthLabel(params.month, true);
  await createNotification({
    userId: params.customerId,
    type: 'bill_generated',
    message: `Your milk bill for ${monthLabel} is ready: ${formatInr(params.finalAmountPaise)}.`,
    link: '/customer/bills',
  });
}

export async function notifyPaymentRecorded(params: {
  customerId: Types.ObjectId;
  billMonth: string;
  amountPaise: number;
  receiptNumber: string;
}): Promise<void> {
  const monthLabel = formatMonthLabel(params.billMonth, true);
  await createNotification({
    userId: params.customerId,
    type: 'payment_recorded',
    message: `Payment of ${formatInr(params.amountPaise)} received for ${monthLabel} (Receipt ${params.receiptNumber}).`,
    link: '/customer/bills',
  });
}

export async function notifyFarmerSupplyRecorded(params: {
  farmerId: Types.ObjectId;
  date: string;
  session: MilkSession;
  quantityMl: number;
  amountPaise: number;
}): Promise<void> {
  const sessionLabel = formatSessionLabel(params.session);
  const qtyLabel = formatLitres(params.quantityMl);
  const dateLabel = formatBusinessDate(params.date);
  await createNotification({
    userId: params.farmerId,
    type: 'farmer_supply_recorded',
    message: `${sessionLabel} supply recorded: ${qtyLabel} (${formatInr(params.amountPaise)}) on ${dateLabel}.`,
    link: '/farmer',
  });
}

export async function notifyFarmerBulkSupplyRecorded(params: {
  farmerId: Types.ObjectId;
  dates: string[];
  session: MilkSession;
  quantityMl: number;
  amountPaisePerDay: number;
}): Promise<void> {
  if (params.dates.length === 0) return;
  const sessionLabel = formatSessionLabel(params.session);
  const qtyLabel = formatLitres(params.quantityMl);
  const message =
    params.dates.length === 1
      ? `${sessionLabel} supply recorded: ${qtyLabel} (${formatInr(params.amountPaisePerDay)}) on ${formatBusinessDate(params.dates[0]!)}.`
      : `${sessionLabel} supply recorded: ${qtyLabel} (${formatInr(params.amountPaisePerDay)}/day) for ${params.dates.length} dates.`;
  await createNotification({
    userId: params.farmerId,
    type: 'farmer_supply_recorded',
    message,
    link: '/farmer',
  });
}

export async function notifyFarmerPaymentRecorded(params: {
  farmerId: Types.ObjectId;
  month: string;
  amountPaise: number;
}): Promise<void> {
  const monthLabel = formatMonthLabel(params.month, true);
  await createNotification({
    userId: params.farmerId,
    type: 'farmer_payment_recorded',
    message: `Payment of ${formatInr(params.amountPaise)} recorded for ${monthLabel}.`,
    link: '/farmer',
  });
}

export async function notifyWorkerPaymentRecorded(params: {
  workerId: Types.ObjectId;
  workerRole: 'delivery' | 'grazing' | 'buffalo';
  month: string;
  amountPaise: number;
}): Promise<void> {
  const monthLabel = formatMonthLabel(params.month, true);
  const link =
    params.workerRole === 'delivery'
      ? '/delivery'
      : params.workerRole === 'buffalo'
        ? '/buffalo'
        : '/grazing';
  await createNotification({
    userId: params.workerId,
    type: 'worker_payment_recorded',
    message: `Payment of ${formatInr(params.amountPaise)} recorded for ${monthLabel}.`,
    link,
  });
}
