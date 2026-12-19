import { z } from 'zod';
import { DATE_REGEX, MONTH_REGEX } from './dates.js';
import { MILK_SESSIONS, type MilkSession } from './milk.js';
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

// --- Phase 2: Customer Milk Entries, Bills, Payments, Ledger, Receipts, Overview ---

export const PAYMENT_METHODS = ['cash', 'upi', 'bank', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['unpaid', 'partially_paid', 'paid'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const AUDIT_ENTITY_TYPES = [
  'bill',
  'customer_payment',
  'worker_payment',
  'farmer_payment',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export const AUDIT_ACTIONS = ['create', 'update', 'regenerate', 'delete'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const quantityMlFieldSchema = z
  .number({ required_error: 'Quantity is required' })
  .int('Quantity must be stored in integer millilitres')
  .min(50, 'Quantity must be at least 50 ml')
  .max(100_000, 'Quantity must be at most 100 L');

export const monthQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
});

export const bulkMilkEntriesSchema = z.object({
  session: z.enum(MILK_SESSIONS),
  quantityMl: quantityMlFieldSchema,
  dates: z
    .array(z.string().regex(DATE_REGEX, 'Each date must be YYYY-MM-DD'))
    .min(1, 'Select at least one date')
    .max(62, 'Cannot add more than 62 days at once'),
});
export type BulkMilkEntriesInput = z.infer<typeof bulkMilkEntriesSchema>;

export const deliveryMilkEntrySchema = z.object({
  customerId: objectIdSchema,
  session: z.enum(MILK_SESSIONS),
  quantityMl: quantityMlFieldSchema,
});
export type DeliveryMilkEntryInput = z.infer<typeof deliveryMilkEntrySchema>;

export const updateMilkEntrySchema = z
  .object({
    session: z.enum(MILK_SESSIONS).optional(),
    quantityMl: quantityMlFieldSchema.optional(),
  })
  .refine((data) => data.session !== undefined || data.quantityMl !== undefined, {
    message: 'Provide session or quantityMl to update',
  });
export type UpdateMilkEntryInput = z.infer<typeof updateMilkEntrySchema>;

export const generateBillSchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM'),
});
export type GenerateBillInput = z.infer<typeof generateBillSchema>;

export const createPaymentSchema = z.object({
  billMonth: z.string().regex(MONTH_REGEX, 'Bill month must be YYYY-MM'),
  amountPaise: z
    .number({ required_error: 'Payment amount is required' })
    .int('Amount must be stored in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD'),
  method: z.enum(PAYMENT_METHODS),
  reference: z
    .string()
    .trim()
    .max(120, 'Reference must be 120 characters or fewer')
    .optional(),
});
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

export const updatePaymentSchema = z
  .object({
    amountPaise: z
      .number()
      .int('Amount must be stored in integer paise')
      .min(1, 'Amount must be greater than zero')
      .max(100_000_000, 'Amount is too large')
      .optional(),
    paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD').optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    reference: z
      .string()
      .trim()
      .max(120, 'Reference must be 120 characters or fewer')
      .nullable()
      .optional(),
  })
  .refine(
    (d) =>
      d.amountPaise !== undefined ||
      d.paidOn !== undefined ||
      d.method !== undefined ||
      d.reference !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdatePaymentInput = z.infer<typeof updatePaymentSchema>;

export const auditLogsQuerySchema = z.object({
  entityType: z.enum(AUDIT_ENTITY_TYPES).optional(),
  entityId: objectIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// --- Phase 2 DTOs ---

export interface BasicCustomerDTO {
  id: string;
  name: string;
  phone: string;
  isActive: boolean;
}

export interface MilkEntryDTO {
  id: string;
  customerId: string;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  amountPaise: number | null;
  addedBy: AuditActorRef | null;
  editedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerMilkEntriesResponse {
  customerId: string;
  month: string;
  pricePaisePerLitre: number | null;
  totalMl: number;
  morningMl: number;
  eveningMl: number;
  estimatedChargesPaise: number | null;
  entries: MilkEntryDTO[];
}

export interface BillDTO {
  id: string;
  customerId: string;
  month: string;
  priceSnapshotPaise: number;
  totalMl: number;
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
  paidForMonthPaise: number;
  remainingForMonthPaise: number;
  paymentStatus: PaymentStatus;
  generatedBy: AuditActorRef | null;
  generatedAt: string;
  regeneratedBy: AuditActorRef | null;
  regeneratedAt: string | null;
}

export interface RegenerateBillResponse {
  bill: BillDTO;
  affectedLaterMonths: string[];
}

export interface BulkBillPreviewItem {
  customerId: string;
  customerName: string;
  phone: string;
  totalMl: number;
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
  alreadyExists: boolean;
}

export interface BulkBillPreviewResponse {
  month: string;
  pricePaisePerLitre: number | null;
  eligibleCount: number;
  skippedCount: number;
  items: BulkBillPreviewItem[];
}

export interface BulkBillGenerateResponse {
  month: string;
  createdCount: number;
  skippedCount: number;
  bills: BillDTO[];
}

export interface CustomerPaymentDTO {
  id: string;
  receiptNumber: string;
  customerId: string;
  billMonth: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerBalanceSummary {
  totalChargesPaise: number;
  totalCreditsPaise: number;
  /** Positive = due, Negative = advance */
  balancePaise: number;
  duePaise: number;
  advancePaise: number;
}

export interface CustomerPaymentsResponse {
  customerId: string;
  month: string | null;
  payments: CustomerPaymentDTO[];
  monthPaidPaise: number;
  billFinalAmountPaise: number | null;
  paymentStatus: PaymentStatus | null;
  ledger: LedgerBalanceSummary;
}

export interface ReceiptDTO {
  receiptNumber: string;
  paymentId: string;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  amountPaise: number;
  billMonth: string;
  customer: {
    id: string;
    name: string;
    phone: string;
  };
  billFinalAmountPaise: number;
  totalPaidForMonthPaise: number;
  totalPaidSoFarPaise: number;
  remainingBalancePaise: number;
  advancePaise: number;
  canDownload: boolean;
  recordedAt: string;
}

export interface FinancialAuditLogDTO {
  id: string;
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  actor: AuditActorRef | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminOverviewResponse {
  todayIst: string;
  month: string;
  todayMilk: {
    totalMl: number;
    morningMl: number;
    eveningMl: number;
    entryCount: number;
    bySize: {
      ml250: number;
      ml500: number;
      ml750: number;
      ml1000: number;
      other: number;
    };
  };
  payments: {
    receivedThisMonthPaise: number;
    stillToReceivePaise: number;
  };
  bills: {
    paidCount: number;
    partiallyPaidCount: number;
    unpaidCount: number;
    totalCount: number;
  };
  revenueThisMonthPaise: number;
  counts: {
    customers: number;
    workers: number;
    activeBuffaloes: number;
  };
  needsAttention: {
    highBalanceCustomers: {
      customerId: string;
      name: string;
      phone: string;
      balancePaise: number;
    }[];
  };
}

// --- Phase 3: Notifications, Email Queue & OTP ---

export const NOTIFICATION_TYPES = [
  'new_customer',
  'milk_entry',
  'grazing_absent',
  'bill_generated',
  'payment_recorded',
  'worker_payment_recorded',
  'farmer_supply_recorded',
  'farmer_payment_recorded',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const EMAIL_TEMPLATES = [
  'new_registration',
  'bill_pdf',
  'payment_receipt',
  'email_otp',
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export const EMAIL_QUEUE_STATUSES = ['pending', 'processing', 'sent', 'failed'] as const;
export type EmailQueueStatus = (typeof EMAIL_QUEUE_STATUSES)[number];

export const OTP_PURPOSES = ['verify_email', 'reset_password'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const OTP_LENGTH = 6;
export const OTP_EXPIRY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_SENDS_PER_WINDOW = 3;
export const OTP_WINDOW_MINUTES = 15;

export const emailFieldSchema = z
  .string({ required_error: 'Email address is required' })
  .trim()
  .min(1, 'Email address is required')
  .max(254, 'Email address is too long')
  .toLowerCase()
  .email('Enter a valid email address');

export const otpCodeSchema = z
  .string({ required_error: 'OTP code is required' })
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit OTP code');

export const requestEmailOtpSchema = z.object({
  email: emailFieldSchema,
});
export type RequestEmailOtpInput = z.infer<typeof requestEmailOtpSchema>;

export const verifyEmailOtpSchema = z.object({
  email: emailFieldSchema.optional(),
  code: otpCodeSchema,
});
export type VerifyEmailOtpInput = z.infer<typeof verifyEmailOtpSchema>;

export const forgotPasswordRequestSchema = z.object({
  phone: phoneFieldSchema,
});
export type ForgotPasswordRequestInput = z.infer<typeof forgotPasswordRequestSchema>;

export const forgotPasswordVerifySchema = z.object({
  phone: phoneFieldSchema,
  code: otpCodeSchema,
});
export type ForgotPasswordVerifyInput = z.infer<typeof forgotPasswordVerifySchema>;

export const forgotPasswordConfirmSchema = z.object({
  phone: phoneFieldSchema,
  code: otpCodeSchema,
  newPassword: passwordFieldSchema,
});
export type ForgotPasswordConfirmInput = z.infer<typeof forgotPasswordConfirmSchema>;

export const notificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;

export interface NotificationDTO {
  id: string;
  userId: string;
  type: NotificationType;
  groupKey: string | null;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsListResponse {
  items: NotificationDTO[];
  unreadCount: number;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface EmailQueueFailedItemDTO {
  id: string;
  to: string;
  template: EmailTemplate;
  subject: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  updatedAt: string;
}

export interface EmailQueueSummaryDTO {
  pendingCount: number;
  processingCount: number;
  sentTodayCount: number;
  sentTotalCount: number;
  dailyLimit: number;
  remainingTodayCount: number;
  failedCount: number;
  recentFailed: EmailQueueFailedItemDTO[];
}

export interface OtpRequestResponse {
  ok: true;
  message: string;
  expiresInSeconds?: number;
  resendCooldownSeconds?: number;
}
