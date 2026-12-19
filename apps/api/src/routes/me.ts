import { Router } from 'express';
import {
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
  changePasswordSchema,
  requestEmailOtpSchema,
  updateMeSchema,
  verifyEmailOtpSchema,
  type ChangePasswordInput,
  type OtpRequestResponse,
  type RequestEmailOtpInput,
  type UpdateMeInput,
  type VerifyEmailOtpInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { type RateLimitConfig, createAuthRateLimiters } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { issueOtpForUser, verifyOtpForUser } from '../services/otpService.js';
import { hashPassword, verifyPassword } from '../utils/auth.js';
import { toPublicUser, type UserLean } from '../utils/dto.js';
import { issueSession } from './auth.js';

export function createMeRouter(rateLimitConfig: RateLimitConfig): Router {
  const router = Router();
  const limiters = createAuthRateLimiters(rateLimitConfig);

  router.use('/me', requireAuth);

  router.get('/me', (req, res) => {
    res.status(200).json({ user: toPublicUser(req.user!) });
  });

  router.patch('/me', validateBody(updateMeSchema), async (req, res, next) => {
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
        { returnDocument: 'after' },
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

  // POST /me/email/request-otp — Admin & Customer only. Holds pending email in otp_codes until verified.
  router.post(
    '/me/email/request-otp',
    requireRole('admin', 'customer'),
    limiters.otp,
    validateBody(requestEmailOtpSchema),
    async (req, res, next) => {
      try {
        const actor = req.user!;
        const { email } = req.body as RequestEmailOtpInput;

        // Check uniqueness across all accounts (excluding self)
        const existing = await UserModel.findOne({
          email,
          _id: { $ne: actor._id },
        })
          .select('_id')
          .lean()
          .exec();

        if (existing) {
          throw new HttpError(409, 'This email address is already linked to another account.', {
            code: 'EMAIL_EXISTS',
          });
        }

        if (actor.email === email && actor.emailVerified) {
          throw new HttpError(400, 'This email address is already verified on your account.', {
            code: 'EMAIL_ALREADY_VERIFIED',
          });
        }

        await issueOtpForUser({
          userId: actor._id,
          recipientName: actor.name,
          email,
          purpose: 'verify_email',
          throwOnRateLimit: true,
          throwOnSendFailure: true,
        });

        const payload: OtpRequestResponse = {
          ok: true,
          message: `A 6-digit verification code has been sent to ${email}.`,
          expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
          resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        };
        res.status(200).json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  // POST /me/email/verify-otp — Admin & Customer only. Sets email + emailVerified=true atomically.
  router.post(
    '/me/email/verify-otp',
    requireRole('admin', 'customer'),
    limiters.otp,
    validateBody(verifyEmailOtpSchema),
    async (req, res, next) => {
      try {
        const actor = req.user!;
        const { email, code } = req.body as VerifyEmailOtpInput;

        const verification = await verifyOtpForUser({
          userId: actor._id,
          purpose: 'verify_email',
          code,
          email,
          consume: true,
        });

        if (!verification.ok) {
          throw new HttpError(400, verification.message, { code: verification.code });
        }

        const verifiedEmail = verification.email;

        // Re-check uniqueness right before assigning email (defends against concurrent verification)
        const conflict = await UserModel.findOne({
          email: verifiedEmail,
          _id: { $ne: actor._id },
        })
          .select('_id')
          .lean()
          .exec();

        if (conflict) {
          throw new HttpError(409, 'This email address is already linked to another account.', {
            code: 'EMAIL_EXISTS',
          });
        }

        const updated = await UserModel.findByIdAndUpdate(
          actor._id,
          {
            $set: {
              email: verifiedEmail,
              emailVerified: true,
              updatedBy: actor._id,
            },
          },
          { returnDocument: 'after' },
        )
          .lean<UserLean>()
          .exec();

        if (!updated) {
          throw new HttpError(404, 'User not found');
        }

        res.status(200).json({ ok: true, user: toPublicUser(updated) });
      } catch (err) {
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code: unknown }).code === 11000
        ) {
          next(
            new HttpError(409, 'This email address is already linked to another account.', {
              code: 'EMAIL_EXISTS',
            }),
          );
          return;
        }
        next(err);
      }
    },
  );

  // POST /me/password — Admin, forced first-login change, OR Customer with verified email
  router.post('/me/password', validateBody(changePasswordSchema), async (req, res, next) => {
    try {
      const actor = req.user!;
      const { currentPassword, newPassword } = req.body as ChangePasswordInput;

      const customerVerified =
        actor.role === 'customer' && actor.emailVerified && Boolean(actor.email);

      if (actor.role !== 'admin' && !actor.mustChangePassword && !customerVerified) {
        throw new HttpError(
          403,
          'Verify your email address with OTP before changing your password, or ask the admin to reset it.',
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
        { returnDocument: 'after' },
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

  return router;
}
