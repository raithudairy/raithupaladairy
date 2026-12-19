import { z } from 'zod';
import {
  nameFieldSchema,
  passwordFieldSchema,
  phoneFieldSchema,
} from '@raithupaladairy/shared';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel } from '../models/User.js';
import { hashPassword } from '../utils/auth.js';

const seedSchema = z.object({
  name: nameFieldSchema,
  phone: phoneFieldSchema,
  password: passwordFieldSchema,
  email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
});

export interface SeedAdminResult {
  action: 'created' | 'exists' | 'password_reset';
  phone: string;
  userId: string;
}

export async function seedAdminFromEnv(options?: {
  resetPassword?: boolean;
  overrides?: Partial<Record<'name' | 'phone' | 'password' | 'email', string>>;
}): Promise<SeedAdminResult> {
  const raw = {
    name: options?.overrides?.name ?? env.SEED_ADMIN_NAME,
    phone: options?.overrides?.phone ?? env.SEED_ADMIN_PHONE,
    password: options?.overrides?.password ?? env.SEED_ADMIN_PASSWORD,
    email: options?.overrides?.email ?? env.SEED_ADMIN_EMAIL,
  };

  const parsed = seedSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid admin seed env vars: ${JSON.stringify(z.flattenError(parsed.error).fieldErrors)}`,
    );
  }

  const { name, phone, password, email } = parsed.data;
  const existing = await UserModel.findOne({ phone }).exec();

  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error(
        `Phone ${phone} is already registered to a non-admin account (${existing.role}). Aborting.`,
      );
    }

    if (options?.resetPassword) {
      existing.passwordHash = await hashPassword(password);
      existing.isActive = true;
      existing.mustChangePassword = false;
      existing.failedLoginCount = 0;
      existing.lockedUntil = null;
      existing.tokenVersion = (existing.tokenVersion ?? 0) + 1;
      await existing.save();
      await RefreshTokenModel.updateMany(
        { userId: existing._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      ).exec();
      await LoginLockoutModel.deleteMany({ phone }).exec();
      return {
        action: 'password_reset',
        phone,
        userId: existing._id.toString(),
      };
    }

    return {
      action: 'exists',
      phone,
      userId: existing._id.toString(),
    };
  }

  const passwordHash = await hashPassword(password);
  const created = await UserModel.create({
    name,
    phone,
    email: email ?? null,
    emailVerified: false,
    passwordHash,
    role: 'admin',
    isActive: true,
    mustChangePassword: false,
    preferredLanguage: 'en',
    tokenVersion: 0,
  });

  return {
    action: 'created',
    phone,
    userId: created._id.toString(),
  };
}

// Direct CLI execution: npm run seed:admin -w apps/api [-- --reset-password]
const isMainModule =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('/seedAdmin.ts') || process.argv[1].endsWith('/seedAdmin.js'));

if (isMainModule) {
  const resetPassword = process.argv.includes('--reset-password');
  (async () => {
    if (!env.MONGODB_URI) {
      throw new Error('MONGODB_URI must be set before running seed:admin');
    }
    await connectDatabase();
    const result = await seedAdminFromEnv({ resetPassword });
    console.info(`[seed:admin] ${result.action} admin ${result.phone} (id: ${result.userId})`);
    await disconnectDatabase();
  })().catch(async (error) => {
    console.error('[seed:admin] Failed:', error instanceof Error ? error.message : error);
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  });
}
