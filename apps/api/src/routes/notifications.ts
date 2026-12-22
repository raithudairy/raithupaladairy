import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  notificationsQuerySchema,
  objectIdSchema,
  registerPushTokenSchema,
  unregisterPushTokenSchema,
  type NotificationsListResponse,
  type NotificationsQuery,
  type RegisterPushTokenInput,
  type UnregisterPushTokenInput,
  type UnreadCountResponse,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { NotificationModel } from '../models/Notification.js';
import { PushTokenModel } from '../models/PushToken.js';
import {
  clearFailedEmails,
  deleteFailedEmail,
  getEmailQueueSummary,
  retryFailedEmail,
} from '../services/emailQueueService.js';
import {
  toNotificationDTO,
  type NotificationLean,
} from '../services/notificationService.js';

export const notificationsRouter = Router();

function parseObjectId(raw: unknown, label = 'ID'): Types.ObjectId {
  if (typeof raw !== 'string' || !objectIdSchema.safeParse(raw).success) {
    throw new HttpError(400, `Invalid ${label}`, { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

// GET /notifications?unreadOnly=true|false&limit=30 — own notifications only
notificationsRouter.get(
  '/notifications',
  requireAuth,
  validateQuery(notificationsQuerySchema),
  async (req, res, next) => {
    try {
      const { unreadOnly, limit } = req.query as unknown as NotificationsQuery;
      const filter: Record<string, unknown> = { userId: req.user!._id };
      if (unreadOnly) filter.isRead = false;

      const [docs, unreadCount] = await Promise.all([
        NotificationModel.find(filter)
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean<NotificationLean[]>()
          .exec(),
        NotificationModel.countDocuments({
          userId: req.user!._id,
          isRead: false,
        }).exec(),
      ]);

      const response: NotificationsListResponse = {
        items: docs.map(toNotificationDTO),
        unreadCount,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /notifications/unread-count — own unread count only
notificationsRouter.get(
  '/notifications/unread-count',
  requireAuth,
  async (req, res, next) => {
    try {
      const unreadCount = await NotificationModel.countDocuments({
        userId: req.user!._id,
        isRead: false,
      }).exec();
      const response: UnreadCountResponse = { unreadCount };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /notifications/:id/read — own notification only
notificationsRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'notification ID');
      const updated = await NotificationModel.findOneAndUpdate(
        { _id: id, userId: req.user!._id },
        { $set: { isRead: true } },
        { returnDocument: 'after' },
      )
        .lean<NotificationLean>()
        .exec();

      if (!updated) {
        throw new HttpError(404, 'Notification not found', { code: 'NOT_FOUND' });
      }

      const unreadCount = await NotificationModel.countDocuments({
        userId: req.user!._id,
        isRead: false,
      }).exec();

      res.status(200).json({ notification: toNotificationDTO(updated), unreadCount });
    } catch (err) {
      next(err);
    }
  },
);

// POST /notifications/read-all — marks all own notifications read
notificationsRouter.post('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    const result = await NotificationModel.updateMany(
      { userId: req.user!._id, isRead: false },
      { $set: { isRead: true } },
    ).exec();

    res.status(200).json({ ok: true, updatedCount: result.modifiedCount, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
});

// POST /notifications/push-token — register/reassign current device's Expo push token
notificationsRouter.post(
  '/notifications/push-token',
  requireAuth,
  validateBody(registerPushTokenSchema),
  async (req, res, next) => {
    try {
      const { token, platform } = req.body as RegisterPushTokenInput;
      await PushTokenModel.findOneAndUpdate(
        { expoPushToken: token },
        { $set: { userId: req.user!._id, platform } },
        { upsert: true, returnDocument: 'after' },
      ).exec();
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /notifications/push-token — remove device push token on logout
notificationsRouter.delete(
  '/notifications/push-token',
  requireAuth,
  validateBody(unregisterPushTokenSchema),
  async (req, res, next) => {
    try {
      const { token } = req.body as UnregisterPushTokenInput;
      await PushTokenModel.deleteOne({
        expoPushToken: token,
        userId: req.user!._id,
      }).exec();
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/email-queue/summary — Admin only
notificationsRouter.get(
  '/admin/email-queue/summary',
  requireAuth,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      const summary = await getEmailQueueSummary();
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/email-queue/:id/retry — Admin only
notificationsRouter.post(
  '/admin/email-queue/:id/retry',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'email queue ID');
      const requeued = await retryFailedEmail(id);
      if (!requeued) {
        throw new HttpError(404, 'Failed email job not found', { code: 'NOT_FOUND' });
      }
      const summary = await getEmailQueueSummary();
      res.status(200).json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/email-queue/failed — Admin only; clears all permanently failed rows
notificationsRouter.delete(
  '/admin/email-queue/failed',
  requireAuth,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      const deletedCount = await clearFailedEmails();
      const summary = await getEmailQueueSummary();
      res.status(200).json({ ok: true, deletedCount, summary });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/email-queue/:id — Admin only; deletes a single failed row
notificationsRouter.delete(
  '/admin/email-queue/:id',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const id = parseObjectId(req.params.id, 'email queue ID');
      const deleted = await deleteFailedEmail(id);
      if (!deleted) {
        throw new HttpError(404, 'Failed email job not found', { code: 'NOT_FOUND' });
      }
      const summary = await getEmailQueueSummary();
      res.status(200).json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  },
);
