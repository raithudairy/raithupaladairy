import { z } from 'zod';
import { MONTH_REGEX } from './dates.js';
import { normalizeIndianPhone } from './phone.js';

export const USER_ROLES = [
  'admin',
  'customer',
  'delivery',
  'grazing',
  'farmer',
  'buffalo',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const MANAGEABLE_ROLES = [
  'customer',
  'delivery',
  'grazing',
  'farmer',
  'buffalo',
] as const;

export type ManageableRole = (typeof MANAGEABLE_ROLES)[number];

export const WORKER_TYPES = ['delivery', 'grazing', 'farmer', 'buffalo'] as const;
export type WorkerType = (typeof WORKER_TYPES)[number];

export const LANGUAGES = ['en', 'te'] as const;
export type PreferredLanguage = (typeof LANGUAGES)[number];

export const PEOPLE_STATUS_FILTERS = ['active', 'deactivated', 'all'] as const;
export type PeopleStatusFilter = (typeof PEOPLE_STATUS_FILTERS)[number];

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

/**
 * Returns the UTF-8 byte length of a string (pure JS so it works identically in Node, browsers, and Expo).
 */
export function getUtf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1; // skip low surrogate
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export const phoneFieldSchema = z
  .string({ required_error: 'Phone number is required' })
  .trim()
  .min(1, 'Phone number is required')
  .transform((val, ctx) => {
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid 10-digit Indian mobile number',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const nameFieldSchema = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be 100 characters or fewer');

export const passwordFieldSchema = z
  .string({ required_error: 'Password is required' })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine(
    (val) => getUtf8ByteLength(val) <= PASSWORD_MAX_BYTES,
    `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  );

export const registerSchema = z.object({
  name: nameFieldSchema,
  phone: phoneFieldSchema,
  password: passwordFieldSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  phone: phoneFieldSchema,
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .refine(
      (val) => getUtf8ByteLength(val) <= PASSWORD_MAX_BYTES,
      `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
    ),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const updateMeSchema = z
  .object({
    name: nameFieldSchema.optional(),
    phone: phoneFieldSchema.optional(),
    preferredLanguage: z.enum(LANGUAGES).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.preferredLanguage !== undefined,
    { message: 'Provide at least one field to update' },
  );

export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').optional(),
  newPassword: passwordFieldSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const adminCreatePersonSchema = z
  .object({
    role: z.enum(MANAGEABLE_ROLES),
    name: nameFieldSchema,
    phone: phoneFieldSchema,
    password: passwordFieldSchema,
    dailyWagePaise: z.number().int().min(0).max(100_000_00).optional(),
    monthlySalaryPaise: z.number().int().min(0).max(1_000_000_00).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.role === 'grazing' && val.dailyWagePaise === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dailyWagePaise'],
        message: 'Daily wage is required for grazing workers',
      });
    }
    if (val.role === 'buffalo' && val.monthlySalaryPaise === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['monthlySalaryPaise'],
        message: 'Monthly salary is required for buffalo workers',
      });
    }
  });

export type AdminCreatePersonInput = z.infer<typeof adminCreatePersonSchema>;

export const adminUpdatePersonSchema = z
  .object({
    name: nameFieldSchema.optional(),
    phone: phoneFieldSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.phone !== undefined, {
    message: 'Provide name or phone to update',
  });

export type AdminUpdatePersonInput = z.infer<typeof adminUpdatePersonSchema>;

export const adminDeactivateSchema = z.object({
  reason: z.string().trim().max(300, 'Reason must be 300 characters or fewer').optional(),
});

export type AdminDeactivateInput = z.infer<typeof adminDeactivateSchema>;

export const adminResetPasswordSchema = z
  .object({
    password: passwordFieldSchema.optional(),
    generate: z.boolean().optional(),
  })
  .refine((data) => data.generate === true || data.password !== undefined, {
    message: 'Provide a new password or set generate=true',
  });

export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;

export const adminPeopleQuerySchema = z.object({
  role: z.enum(MANAGEABLE_ROLES).default('customer'),
  status: z.enum(PEOPLE_STATUS_FILTERS).default('active'),
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminPeopleQuery = z.infer<typeof adminPeopleQuerySchema>;

export const milkPriceQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
});

export const updateMilkPriceSchema = z.object({
  pricePaisePerLitre: z
    .number({ required_error: 'Price per litre is required' })
    .int('Price must be stored in integer paise')
    .min(100, 'Price must be at least ₹1 per litre')
    .max(50000, 'Price must be at most ₹500 per litre'),
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
});

export type UpdateMilkPriceInput = z.infer<typeof updateMilkPriceSchema>;

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

// --- Public DTOs ---

export interface PublicUser {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  preferredLanguage: PreferredLanguage;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditActorRef {
  id: string;
  name: string;
}

export interface PersonSummary extends PublicUser {
  dailyWagePaise?: number | null;
  monthlySalaryPaise?: number | null;
  createdBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  deactivatedBy: AuditActorRef | null;
}

export interface AdminPeopleListResponse {
  items: PersonSummary[];
  total: number;
  page: number;
  limit: number;
  counts: Record<ManageableRole, number>;
}

export interface MilkPriceHistoryEntry {
  month: string;
  pricePaisePerLitre: number;
  setAt: string;
  setBy: AuditActorRef | null;
}

export interface MilkPriceResponse {
  month: string;
  currentIstMonth: string;
  pricePaisePerLitre: number | null;
  isInherited: boolean;
  effectiveMonth: string | null;
  setAt: string | null;
  history?: MilkPriceHistoryEntry[];
}

export interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  user: PublicUser;
}

export interface ResetPasswordResponse {
  user: PersonSummary;
  temporaryPassword?: string;
}
