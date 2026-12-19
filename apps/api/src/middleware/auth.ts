import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@raithupaladairy/shared';
import { UserModel } from '../models/User.js';
import { verifyAccessToken } from '../utils/auth.js';
import type { UserLean } from '../utils/dto.js';
import { HttpError } from './errorHandler.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserLean;
    }
  }
}

/**
 * Verifies Bearer JWT access token AND re-checks the user in MongoDB on every request:
 * - User must exist
 * - User must be active (deactivated sessions stop immediately)
 * - tokenVersion must match (logout/reset/deactivate invalidates older tokens)
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new HttpError(401, 'Authentication required', { code: 'UNAUTHENTICATED' }));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(new HttpError(401, 'Authentication required', { code: 'UNAUTHENTICATED' }));
      return;
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      next(new HttpError(401, 'Invalid or expired access token', { code: 'TOKEN_INVALID' }));
      return;
    }

    const user = await UserModel.findById(payload.sub).lean<UserLean>().exec();
    if (!user) {
      next(new HttpError(401, 'Account not found', { code: 'UNAUTHENTICATED' }));
      return;
    }

    if (!user.isActive) {
      next(
        new HttpError(401, 'Your account is deactivated. Contact the admin.', {
          code: 'ACCOUNT_DEACTIVATED',
        }),
      );
      return;
    }

    if (user.tokenVersion !== payload.tokenVersion) {
      next(new HttpError(401, 'Session expired. Please log in again.', { code: 'SESSION_REVOKED' }));
      return;
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, 'Authentication required', { code: 'UNAUTHENTICATED' }));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new HttpError(403, 'You do not have permission to perform this action', { code: 'FORBIDDEN' }));
      return;
    }
    next();
  };
}
