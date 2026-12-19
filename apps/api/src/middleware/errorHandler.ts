import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';
import { env } from '../config/env.js';

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly code?: string;
  public readonly retryAfterSeconds?: number;
  public readonly fieldErrors?: Record<string, string[] | undefined>;

  constructor(
    statusCode: number,
    message: string,
    options?: {
      code?: string;
      retryAfterSeconds?: number;
      fieldErrors?: Record<string, string[] | undefined>;
    },
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = options?.code;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.fieldErrors = options?.fieldErrors;
    this.name = 'HttpError';
  }
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    const fieldErrors = z.flattenError(err).fieldErrors as Record<string, string[] | undefined>;
    const firstIssue = err.issues[0]?.message ?? 'Validation error';
    res.status(400).json({
      error: {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: firstIssue,
        fieldErrors,
      },
    });
    return;
  }

  // Handle MongoDB duplicate key errors cleanly (e.g., phone race condition)
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 11000
  ) {
    const keyPattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern;
    const isPhone = keyPattern && 'phone' in keyPattern;
    res.status(409).json({
      error: {
        statusCode: 409,
        code: isPhone ? 'PHONE_EXISTS' : 'DUPLICATE_KEY',
        message: isPhone
          ? 'This phone number is already registered'
          : 'A record with this unique value already exists',
      },
    });
    return;
  }

  const statusCode =
    err instanceof HttpError
      ? err.statusCode
      : typeof err === 'object' &&
          err !== null &&
          'status' in err &&
          typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;

  const isServerError = statusCode >= 500;
  const message =
    err instanceof Error
      ? isServerError && env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err.message
      : 'Internal server error';

  if (isServerError) {
    console.error('[api] Unhandled error:', err instanceof Error ? err.message : err);
  }

  if (err instanceof HttpError && err.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
  }

  const body: {
    error: {
      statusCode: number;
      code?: string;
      message: string;
      retryAfterSeconds?: number;
      fieldErrors?: Record<string, string[] | undefined>;
      stack?: string;
    };
  } = {
    error: {
      statusCode,
      ...(err instanceof HttpError && err.code ? { code: err.code } : {}),
      message,
      ...(err instanceof HttpError && err.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: err.retryAfterSeconds }
        : {}),
      ...(err instanceof HttpError && err.fieldErrors
        ? { fieldErrors: err.fieldErrors }
        : {}),
    },
  };

  if (env.NODE_ENV !== 'production' && isServerError && err instanceof Error && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(statusCode).json(body);
}
