import { Router, type Response } from 'express';
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
} from '@raithupaladairy/shared';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';
import { type RateLimitConfig, createAuthRateLimiters } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import {
  REFRESH_COOKIE_NAME,
  hashPassword,
  hashRefreshToken,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../utils/auth.js';
import { toPublicUser, type UserLean } from '../utils/dto.js';

function getRefreshCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    // Web (Firebase Hosting) and API (Render) are cross-site in production, so SameSite=None; Secure is required.
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    secure: isProd,
    path: '/auth',
  };
}

export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...getRefreshCookieOptions(),
    expires: expiresAt,
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
}

function getClientIp(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export async function issueSession(
  res: Response,
  user: UserLean,
): Promise<AuthResponse> {
  const accessToken = signAccessToken({
    userId: user._id.toString(),
    role: user.role,
    tokenVersion: user.tokenVersion,
  });
  const { token: refreshToken, expiresAt } = signRefreshToken({
    userId: user._id.toString(),
    tokenVersion: user.tokenVersion,
  });

  await RefreshTokenModel.create({
    userId: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
    revokedAt: null,
  });

  setRefreshCookie(res, refreshToken, expiresAt);

  return {
    accessToken,
    refreshToken,
    user: toPublicUser(user),
  };
}

export function createAuthRouter(rateLimitConfig: RateLimitConfig): Router {
  const router = Router();
  const limiters = createAuthRateLimiters(rateLimitConfig);

  // Public customer self-registration (always role: 'customer')
  router.post(
    '/register',
    limiters.overall,
    limiters.register,
    validateBody(registerSchema),
    async (req, res, next) => {
      try {
        const { name, phone, password } = req.body as RegisterInput;

        const existing = await UserModel.findOne({ phone }).lean().exec();
        if (existing) {
          throw new HttpError(409, 'This phone number is already registered', {
            code: 'PHONE_EXISTS',
          });
        }

        const passwordHash = await hashPassword(password);
        const created = await UserModel.create({
          name,
          phone,
          passwordHash,
          role: 'customer',
          isActive: true,
          mustChangePassword: false,
          preferredLanguage: 'en',
          tokenVersion: 0,
        });

        const payload = await issueSession(res, created.toObject() as UserLean);
        res.status(201).json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  // Single login for all 6 roles
  router.post(
    '/login',
    limiters.overall,
    limiters.login,
    validateBody(loginSchema),
    async (req, res, next) => {
      try {
        const { phone, password } = req.body as LoginInput;
        const ip = getClientIp(req);
        const now = new Date();
        const lockWindowMs = env.LOCKOUT_MINUTES * 60 * 1000;

        // Lockout is keyed on (phone + IP) so an attacker cannot lock out an admin from another IP
        const lockout = await LoginLockoutModel.findOne({ phone, ip }).exec();
        if (lockout?.lockedUntil && lockout.lockedUntil > now) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((lockout.lockedUntil.getTime() - now.getTime()) / 1000),
          );
          const minutesLeft = Math.max(1, Math.ceil(retryAfterSeconds / 60));
          throw new HttpError(
            429,
            `Too many attempts. Try again in ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'}.`,
            { code: 'ACCOUNT_LOCKED', retryAfterSeconds },
          );
        }

        const user = await UserModel.findOne({ phone }).exec();
        if (!user) {
          throw new HttpError(401, 'Incorrect phone number or password.', {
            code: 'INVALID_CREDENTIALS',
          });
        }

        const ok = await verifyPassword(password, user.passwordHash);
        if (!ok) {
          const nextCount =
            lockout && (!lockout.lockedUntil || lockout.lockedUntil <= now)
              ? lockout.failedCount + 1
              : 1;
          const shouldLock = nextCount >= env.LOCKOUT_MAX_ATTEMPTS;
          const lockedUntil = shouldLock ? new Date(now.getTime() + lockWindowMs) : null;
          const expiresAt = new Date(now.getTime() + Math.max(lockWindowMs, 60 * 60 * 1000));

          await LoginLockoutModel.findOneAndUpdate(
            { phone, ip },
            {
              $set: {
                failedCount: shouldLock ? 0 : nextCount,
                lockedUntil,
                expiresAt,
              },
            },
            { upsert: true },
          ).exec();

          throw new HttpError(401, 'Incorrect phone number or password.', {
            code: 'INVALID_CREDENTIALS',
          });
        }

        // Password matched — reset failure count for this (phone + IP) pair before checking active status
        // so deactivated message is only disclosed to someone who knows the password.
        if (lockout) {
          await LoginLockoutModel.deleteOne({ _id: lockout._id }).exec();
        }

        if (!user.isActive) {
          throw new HttpError(403, 'Your account is deactivated. Contact the admin.', {
            code: 'ACCOUNT_DEACTIVATED',
          });
        }

        const payload = await issueSession(res, user.toObject() as UserLean);
        res.status(200).json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  // Rotate refresh token (reads HttpOnly cookie first, falls back to JSON body for mobile)
  router.post(
    '/refresh',
    limiters.overall,
    limiters.refresh,
    validateBody(refreshTokenSchema),
    async (req, res, next) => {
      try {
        const cookieToken =
          typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
            ? (req.cookies[REFRESH_COOKIE_NAME] as string)
            : undefined;
        const bodyToken = (req.body as { refreshToken?: string })?.refreshToken;
        const rawToken = cookieToken ?? bodyToken;

        if (!rawToken) {
          clearRefreshCookie(res);
          throw new HttpError(401, 'Refresh token required', { code: 'TOKEN_MISSING' });
        }

        let payload;
        try {
          payload = verifyRefreshToken(rawToken);
        } catch {
          clearRefreshCookie(res);
          throw new HttpError(401, 'Invalid or expired refresh token', { code: 'TOKEN_INVALID' });
        }

        const tokenHash = hashRefreshToken(rawToken);
        const now = new Date();
        const stored = await RefreshTokenModel.findOne({ tokenHash }).exec();
        if (!stored || stored.revokedAt || stored.expiresAt <= now) {
          clearRefreshCookie(res);
          throw new HttpError(401, 'Refresh token has been revoked or expired', {
            code: 'TOKEN_REVOKED',
          });
        }

        const user = await UserModel.findById(payload.sub).lean<UserLean>().exec();
        if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
          stored.revokedAt = now;
          await stored.save();
          clearRefreshCookie(res);
          throw new HttpError(
            401,
            !user?.isActive
              ? 'Your account is deactivated. Contact the admin.'
              : 'Session expired. Please log in again.',
            { code: !user?.isActive ? 'ACCOUNT_DEACTIVATED' : 'SESSION_REVOKED' },
          );
        }

        // Rotate: revoke old refresh token and issue a fresh pair
        stored.revokedAt = now;
        await stored.save();

        const nextSession = await issueSession(res, user);
        res.status(200).json(nextSession);
      } catch (err) {
        next(err);
      }
    },
  );

  // Logout: revoke refresh token and clear cookie
  router.post('/logout', async (req, res, next) => {
    try {
      const cookieToken =
        typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
          ? (req.cookies[REFRESH_COOKIE_NAME] as string)
          : undefined;
      const bodyToken =
        typeof req.body?.refreshToken === 'string' ? (req.body.refreshToken as string) : undefined;
      const rawToken = cookieToken ?? bodyToken;

      if (rawToken) {
        const tokenHash = hashRefreshToken(rawToken);
        await RefreshTokenModel.updateOne(
          { tokenHash, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        ).exec();
      }

      clearRefreshCookie(res);
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
