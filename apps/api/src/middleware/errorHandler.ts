import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

export class HttpError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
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

  const body: { error: { statusCode: number; message: string; stack?: string } } = {
    error: {
      statusCode,
      message,
    },
  };

  if (env.NODE_ENV !== 'production' && isServerError && err instanceof Error && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(statusCode).json(body);
}
