import { Router } from 'express';
import {
  changePasswordSchema,
  updateMeSchema,
  type ChangePasswordInput,
  type UpdateMeInput,
} from '@raithupaladairy/shared';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody } from '../middleware/validate.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { hashPassword, verifyPassword } from '../utils/auth.js';
import { toPublicUser, type UserLean } from '../utils/dto.js';
import { issueSession } from './auth.js';

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get('/me', (req, res) => {
  res.status(200).json({ user: toPublicUser(req.user!) });
});

meRouter.patch('/me', validateBody(updateMeSchema), async (req, res, next) => {
  try {
    const actor = req.user!;
    const body = req.body as UpdateMeInput;

    // Business rule: non-admins (especially customers) CANNOT change their name or phone.
    if (actor.role !== 'admin' && (body.name !== undefined || body.phone !== undefined)) {
      throw new HttpError(403, 'Only an admin can change name or phone number', {
        code: 'FORBIDDEN',
      });
    }

    const updates: Partial<{
      name: string;
      phone: string;
      preferredLanguage: 'en' | 'te';
      updatedBy: typeof actor._id;
    }> = { updatedBy: actor._id };

    if (body.preferredLanguage !== undefined) {
      updates.preferredLanguage = body.preferredLanguage;
    }

    if (actor.role === 'admin') {
      if (body.name !== undefined) updates.name = body.name;
      if (body.phone !== undefined && body.phone !== actor.phone) {
        const dup = await UserModel.findOne({
          phone: body.phone,
          _id: { $ne: actor._id },
        })
          .lean()
          .exec();
        if (dup) {
          throw new HttpError(409, 'This phone number is already registered', {
            code: 'PHONE_EXISTS',
          });
        }
        updates.phone = body.phone;
      }
    }

    const updated = await UserModel.findByIdAndUpdate(
      actor._id,
      { $set: updates },
      { new: true },
    )
      .lean<UserLean>()
      .exec();

    if (!updated) {
      throw new HttpError(404, 'User not found');
    }

    res.status(200).json({ user: toPublicUser(updated) });
  } catch (err) {
    next(err);
  }
});

meRouter.post('/me/password', validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const actor = req.user!;
    const { currentPassword, newPassword } = req.body as ChangePasswordInput;

    // Phase 1: allowed for admin, OR forced first-login password change after admin reset.
    // Customer voluntary password change requires verified email OTP (Phase 3).
    if (actor.role !== 'admin' && !actor.mustChangePassword) {
      throw new HttpError(
        403,
        'Password change requires a verified email (coming in Phase 3) or an admin reset',
        { code: 'EMAIL_VERIFICATION_REQUIRED' },
      );
    }

    if (!actor.mustChangePassword) {
      if (!currentPassword) {
        throw new HttpError(400, 'Current password is required', {
          code: 'CURRENT_PASSWORD_REQUIRED',
        });
      }
      const matches = await verifyPassword(currentPassword, actor.passwordHash);
      if (!matches) {
        throw new HttpError(401, 'Current password is incorrect', {
          code: 'INVALID_CREDENTIALS',
        });
      }
    }

    const newHash = await hashPassword(newPassword);
    const now = new Date();

    const updated = await UserModel.findByIdAndUpdate(
      actor._id,
      {
        $set: {
          passwordHash: newHash,
          mustChangePassword: false,
          updatedBy: actor._id,
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    )
      .lean<UserLean>()
      .exec();

    if (!updated) {
      throw new HttpError(404, 'User not found');
    }

    // Revoke all previous refresh tokens and issue a fresh session
    await RefreshTokenModel.updateMany(
      { userId: actor._id, revokedAt: null },
      { $set: { revokedAt: now } },
    ).exec();

    const session = await issueSession(res, updated);
    res.status(200).json(session);
  } catch (err) {
    next(err);
  }
});
