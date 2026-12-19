import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: optionalNonEmpty,
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173,http://127.0.0.1:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    JWT_ACCESS_SECRET: z.string().min(16).default('dev-insecure-access-secret-change-me'),
    JWT_REFRESH_SECRET: z.string().min(16).default('dev-insecure-refresh-secret-change-me'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('7d'),
    RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_REGISTER_MAX: z.coerce.number().int().min(1).default(5),
    RATE_LIMIT_REFRESH_MAX: z.coerce.number().int().min(1).default(60),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
    LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
    LOCKOUT_MINUTES: z.coerce.number().int().min(1).default(15),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    SEED_ADMIN_NAME: optionalNonEmpty,
    SEED_ADMIN_PHONE: optionalNonEmpty,
    SEED_ADMIN_PASSWORD: optionalNonEmpty,
    SEED_ADMIN_EMAIL: optionalNonEmpty,
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (
        data.JWT_ACCESS_SECRET.length < 32 ||
        data.JWT_ACCESS_SECRET.startsWith('dev-insecure-')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET must be set to a strong secret (>= 32 chars) in production',
        });
      }
      if (
        data.JWT_REFRESH_SECRET.length < 32 ||
        data.JWT_REFRESH_SECRET.startsWith('dev-insecure-')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be set to a strong secret (>= 32 chars) in production',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
