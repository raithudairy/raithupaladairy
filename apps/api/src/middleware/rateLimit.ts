import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from './errorHandler.js';

export interface RateLimitConfig {
  windowMs: number;
  loginMax: number;
  registerMax: number;
  refreshMax: number;
  overallMax: number;
  otpMax?: number;
  forgotMax?: number;
}

type RateLimitedRequest = Request & {
  rateLimit?: {
    resetTime?: Date;
  };
};

function computeRetryAfterSeconds(req: RateLimitedRequest, windowMs: number): number {
  const resetTime = req.rateLimit?.resetTime;
  if (resetTime instanceof Date) {
    return Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000));
  }
  return Math.max(1, Math.ceil(windowMs / 1000));
}

function makeLimiter(options: {
  max: number;
  windowMs: number;
  skipSuccessfulRequests?: boolean;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req: Request, res: Response, next: NextFunction) => {
      const retryAfterSeconds = computeRetryAfterSeconds(
        req as RateLimitedRequest,
        options.windowMs,
      );
      const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new HttpError(
          429,
          `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          { code: 'RATE_LIMITED', retryAfterSeconds },
        ),
      );
    },
  });
}

export function createAuthRateLimiters(config: RateLimitConfig) {
  return {
    // High overall per-IP cap shared across login, register, and refresh to stop abuse
    overall: makeLimiter({
      max: config.overallMax,
      windowMs: config.windowMs,
      skipSuccessfulRequests: false,
    }),
    // Failed login attempts only (successful logins never count)
    login: makeLimiter({
      max: config.loginMax,
      windowMs: config.windowMs,
      skipSuccessfulRequests: true,
    }),
    // Failed registration attempts only (successful registrations never count)
    register: makeLimiter({
      max: config.registerMax,
      windowMs: config.windowMs,
      skipSuccessfulRequests: true,
    }),
    refresh: makeLimiter({
      max: config.refreshMax,
      windowMs: config.windowMs,
      skipSuccessfulRequests: false,
    }),
    otp: makeLimiter({
      max: config.otpMax ?? 20,
      windowMs: config.windowMs,
      skipSuccessfulRequests: false,
    }),
    forgotPassword: makeLimiter({
      max: config.forgotMax ?? 20,
      windowMs: config.windowMs,
      skipSuccessfulRequests: false,
    }),
  };
}
