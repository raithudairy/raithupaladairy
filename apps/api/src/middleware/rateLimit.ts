import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from './errorHandler.js';

export interface RateLimitConfig {
  windowMs: number;
  loginMax: number;
  registerMax: number;
  refreshMax: number;
}

function makeLimiter(max: number, windowMs: number, message: string) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req: Request, _res: Response, next: NextFunction) => {
      next(new HttpError(429, message, { code: 'RATE_LIMITED' }));
    },
  });
}

export function createAuthRateLimiters(config: RateLimitConfig) {
  return {
    login: makeLimiter(
      config.loginMax,
      config.windowMs,
      'Too many login attempts. Please wait a few minutes and try again.',
    ),
    register: makeLimiter(
      config.registerMax,
      config.windowMs,
      'Too many registration attempts. Please try again later.',
    ),
    refresh: makeLimiter(
      config.refreshMax,
      config.windowMs,
      'Too many token refresh requests. Please log in again.',
    ),
  };
}
