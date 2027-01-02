import { z } from 'zod';
import { DATE_REGEX, MONTH_REGEX } from './dates.js';
import { MILK_SESSIONS, type MilkSession } from './milk.js';
import { normalizeIndianPhone } from './phone.js';

const requiredError = (message: string) => ({
  error: (iss: { input: unknown }) => (iss.input === undefined ? message : undefined),
});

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
  .string(requiredError('Phone number is required'))
  .trim()
  .min(1, 'Phone number is required')
  .transform((val, ctx) => {
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid 10-digit Indian mobile number',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const nameFieldSchema = z
  .string(requiredError('Name is required'))
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be 100 characters or fewer');

export const passwordFieldSchema = z
  .string(requiredError('Password is required'))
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
    .string(requiredError('Password is required'))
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

export const DELIVERY_SCHEDULES = ['morning', 'evening', 'both'] as const;
export type DeliverySchedule = (typeof DELIVERY_SCHEDULES)[number];
export const DELIVERY_ROUTE_FILTERS = ['morning', 'evening', 'both', 'all'] as const;
export type DeliveryRouteFilter = (typeof DELIVERY_ROUTE_FILTERS)[number];

export const CUSTOMER_TYPES = ['regular', 'bulk'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const customerCodeFieldSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v.length === 0 || /^[A-Z0-9][A-Z0-9\-_]{0,19}$/.test(v), {
    message: 'Customer ID can contain letters, numbers, hyphens, or underscores (max 20 characters)',
  })
  .transform((v) => (v.length === 0 ? null : v));

export const adminCreatePersonSchema = z
  .object({
    role: z.enum(MANAGEABLE_ROLES),
    name: nameFieldSchema,
    phone: phoneFieldSchema,
    password: passwordFieldSchema,
    dailyWagePaise: z.number().int().min(0).max(100_000_00).optional(),
    monthlySalaryPaise: z.number().int().min(0).max(1_000_000_00).optional(),
    deliverySchedule: z.enum(DELIVERY_SCHEDULES).nullable().optional(),
    customerCode: customerCodeFieldSchema.nullable().optional(),
    customerType: z.enum(CUSTOMER_TYPES).optional(),
    customPricePaisePerLitre: z.number().int().min(100).max(50000).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.role === 'grazing' && val.dailyWagePaise === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['dailyWagePaise'],
        message: 'Daily wage is required for grazing workers',
      });
    }
    if (val.role === 'buffalo' && val.monthlySalaryPaise === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['monthlySalaryPaise'],
        message: 'Monthly salary is required for buffalo workers',
      });
    }
    if (
      val.role === 'customer' &&
      val.customerType === 'bulk' &&
      (val.customPricePaisePerLitre === undefined || val.customPricePaisePerLitre === null)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['customPricePaisePerLitre'],
        message: 'Custom price per litre is required for bulk customers',
      });
    }
  });

export type AdminCreatePersonInput = z.infer<typeof adminCreatePersonSchema>;

export const adminUpdatePersonSchema = z
  .object({
    name: nameFieldSchema.optional(),
    phone: phoneFieldSchema.optional(),
    deliverySchedule: z.enum(DELIVERY_SCHEDULES).nullable().optional(),
    customerCode: customerCodeFieldSchema.nullable().optional(),
    customPricePaisePerLitre: z.number().int().min(100).max(50000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.deliverySchedule !== undefined ||
      data.customerCode !== undefined ||
      data.customPricePaisePerLitre !== undefined,
    {
      message: 'Provide name, phone, Customer ID, delivery session, or custom price to update',
    },
  );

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
  customerType: z.enum(CUSTOMER_TYPES).optional(),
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
    .number(requiredError('Price per litre is required'))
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
  deliverySchedule?: DeliverySchedule | null;
  customerCode?: string | null;
  customerType?: CustomerType;
  customPricePaisePerLitre?: number | null;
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
  bulkCustomerCount?: number;
}

export interface BulkCustomersOverviewPeriod {
  totalMl: number;
  totalAmountPaise: number;
  morningMl: number;
  eveningMl: number;
  entryCount: number;
  customerCount: number;
}

export interface BulkCustomersOverviewResponse {
  todayIst: string;
  month: string;
  activeBulkCount: number;
  today: BulkCustomersOverviewPeriod;
  monthSummary: BulkCustomersOverviewPeriod & {
    receivedPaise: number;
    duePaise: number;
  };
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
  .number(requiredError('Quantity is required'))
  .int('Quantity must be stored in integer millilitres')
  .min(50, 'Quantity must be at least 50 ml')
  .max(100_000, 'Quantity must be at most 100 L');

export const monthQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
});

export const farmerSupplyOverviewQuerySchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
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
  clientRequestId: z.string().trim().min(8).max(80).optional(),
  queuedDateIst: z.string().regex(DATE_REGEX, 'queuedDateIst must be YYYY-MM-DD').optional(),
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
    .number(requiredError('Payment amount is required'))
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
    customerCode?: string | null;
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

export interface MilkSizeBreakdown {
  ml250: number;
  ml500: number;
  ml750: number;
  ml1000: number;
  other: number;
}

export interface AdminOverviewResponse {
  todayIst: string;
  month: string;
  todayMilk: {
    totalMl: number;
    morningMl: number;
    eveningMl: number;
    entryCount: number;
    morningEntryCount: number;
    eveningEntryCount: number;
    morningBySize: MilkSizeBreakdown;
    eveningBySize: MilkSizeBreakdown;
    bySize: MilkSizeBreakdown;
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
  shopSales?: {
    todayMl: number;
    todayAmountPaise: number;
    todayCount: number;
    monthMl: number;
    monthAmountPaise: number;
    monthCashPaise: number;
    monthUpiPaise: number;
    monthCount: number;
  };
  productSales?: {
    todayAmountPaise: number;
    todayCount: number;
    monthAmountPaise: number;
    monthCashPaise: number;
    monthUpiPaise: number;
    monthCount: number;
  };
  expenses?: {
    todayAmountPaise: number;
    todayCount: number;
    monthAmountPaise: number;
    monthCount: number;
    byCategory: Record<ExpenseCategory, number>;
  };
  profitSummary?: {
    customerPaymentsPaise: number;
    customerCashPaise: number;
    customerUpiPaise: number;
    shopSalesPaise: number;
    shopCashPaise: number;
    shopUpiPaise: number;
    productSalesPaise?: number;
    productCashPaise?: number;
    productUpiPaise?: number;
    totalIncomePaise: number;
    farmerSupplyPayablePaise: number;
    farmerPaymentsPaise: number;
    workerPaymentsPaise: number;
    businessExpensesPaise: number;
    houseExpensesPaise: number;
    totalOutflowPaise: number;
    netProfitPaise: number;
    netCashPaise: number;
    netUpiPaise: number;
  };
  dailyMilkBalance?: {
    buffaloProductionMl: number;
    farmerSupplyMl: number;
    totalInMl: number;
    customerDeliveryMl: number;
    shopSalesMl: number;
    totalOutMl: number;
    differenceMl: number;
  };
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
      customerCode?: string | null;
      balancePaise: number;
      latestBill?: {
        billId: string;
        month: string;
        totalMl: number;
        priceSnapshotPaise: number;
        milkChargesPaise: number;
        previousDuePaise: number;
        advanceAppliedPaise: number;
        finalAmountPaise: number;
        paidForMonthPaise: number;
        remainingForMonthPaise: number;
      } | null;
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
  .string(requiredError('Email address is required'))
  .trim()
  .min(1, 'Email address is required')
  .max(254, 'Email address is too long')
  .toLowerCase()
  .pipe(z.email('Enter a valid email address'));

export const otpCodeSchema = z
  .string(requiredError('OTP code is required'))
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
  status: EmailQueueStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface EmailQueueSummaryDTO {
  pendingCount: number;
  processingCount: number;
  retryingCount: number;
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

// --- Phase 4A: Farmers, Delivery Person & Buffalo Worker ---

export const WORKER_PAYMENT_KINDS = ['delivery', 'grazing_salary', 'buffalo_salary'] as const;
export type WorkerPaymentKind = (typeof WORKER_PAYMENT_KINDS)[number];

export const BUFFALO_STATUSES = ['dry', 'milk_giving', 'pregnant'] as const;
export type BuffaloStatus = (typeof BUFFALO_STATUSES)[number];

export const BUFFALO_STATES = ['active', 'sold', 'deceased'] as const;
export type BuffaloState = (typeof BUFFALO_STATES)[number];

export const DEFAULT_FARMER_READING_BOUNDS = {
  thermometerMin: 30,
  thermometerMax: 45,
  lactometerMin: 15,
  lactometerMax: 40,
} as const;

export interface FarmerReadingBounds {
  thermometerMin: number;
  thermometerMax: number;
  lactometerMin: number;
  lactometerMax: number;
}

export const farmerReadingBoundsSchema = z
  .object({
    thermometerMin: z.number().min(0).max(60),
    thermometerMax: z.number().min(0).max(60),
    lactometerMin: z.number().min(0).max(100),
    lactometerMax: z.number().min(0).max(100),
  })
  .refine((b) => b.thermometerMin < b.thermometerMax, {
    message: 'thermometerMin must be less than thermometerMax',
  })
  .refine((b) => b.lactometerMin < b.lactometerMax, {
    message: 'lactometerMin must be less than lactometerMax',
  });

export const createFarmerSupplySchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD'),
  session: z.enum(MILK_SESSIONS),
  quantityMl: quantityMlFieldSchema,
  thermometer: z.number(requiredError('Thermometer reading is required')),
  lactometer: z.number(requiredError('Lactometer reading is required')),
  pricePaisePerLitre: z
    .number(requiredError('Price per litre is required'))
    .int('Price must be stored in integer paise')
    .min(100, 'Price must be at least ₹1 per litre')
    .max(50_000, 'Price must be at most ₹500 per litre'),
});
export type CreateFarmerSupplyInput = z.infer<typeof createFarmerSupplySchema>;

export const bulkFarmerSupplySchema = z.object({
  dates: z
    .array(z.string().regex(DATE_REGEX, 'Each date must be YYYY-MM-DD'))
    .min(1, 'Select at least one day')
    .max(31, 'Select at most 31 days at once'),
  session: z.enum(MILK_SESSIONS),
  quantityMl: quantityMlFieldSchema,
  thermometer: z.number(requiredError('Thermometer reading is required')),
  lactometer: z.number(requiredError('Lactometer reading is required')),
  pricePaisePerLitre: z
    .number(requiredError('Price per litre is required'))
    .int('Price must be stored in integer paise')
    .min(100, 'Price must be at least ₹1 per litre')
    .max(50_000, 'Price must be at most ₹500 per litre'),
});
export type BulkFarmerSupplyInput = z.infer<typeof bulkFarmerSupplySchema>;

export const updateFarmerSupplySchema = z
  .object({
    date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
    session: z.enum(MILK_SESSIONS).optional(),
    quantityMl: quantityMlFieldSchema.optional(),
    thermometer: z.number().optional(),
    lactometer: z.number().optional(),
    pricePaisePerLitre: z
      .number()
      .int('Price must be stored in integer paise')
      .min(100, 'Price must be at least ₹1 per litre')
      .max(50_000, 'Price must be at most ₹500 per litre')
      .optional(),
  })
  .refine(
    (d) =>
      d.date !== undefined ||
      d.session !== undefined ||
      d.quantityMl !== undefined ||
      d.thermometer !== undefined ||
      d.lactometer !== undefined ||
      d.pricePaisePerLitre !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateFarmerSupplyInput = z.infer<typeof updateFarmerSupplySchema>;

export const createFarmerPaymentSchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM'),
  amountPaise: z
    .number(requiredError('Payment amount is required'))
    .int('Amount must be stored in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD'),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
});
export type CreateFarmerPaymentInput = z.infer<typeof createFarmerPaymentSchema>;

export const updateFarmerPaymentSchema = z
  .object({
    month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
    amountPaise: z
      .number()
      .int('Amount must be stored in integer paise')
      .min(1, 'Amount must be greater than zero')
      .max(100_000_000, 'Amount is too large')
      .optional(),
    paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD').optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    reference: z.string().trim().max(120).nullable().optional(),
  })
  .refine(
    (d) =>
      d.month !== undefined ||
      d.amountPaise !== undefined ||
      d.paidOn !== undefined ||
      d.method !== undefined ||
      d.reference !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateFarmerPaymentInput = z.infer<typeof updateFarmerPaymentSchema>;

export const createWorkerPaymentSchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM'),
  amountPaise: z
    .number(requiredError('Payment amount is required'))
    .int('Amount must be stored in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD'),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
});
export type CreateWorkerPaymentInput = z.infer<typeof createWorkerPaymentSchema>;

export const updateWorkerPaymentSchema = z
  .object({
    month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
    amountPaise: z
      .number()
      .int('Amount must be stored in integer paise')
      .min(1, 'Amount must be greater than zero')
      .max(100_000_000, 'Amount is too large')
      .optional(),
    paidOn: z.string().regex(DATE_REGEX, 'Payment date must be YYYY-MM-DD').optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    reference: z.string().trim().max(120).nullable().optional(),
  })
  .refine(
    (d) =>
      d.month !== undefined ||
      d.amountPaise !== undefined ||
      d.paidOn !== undefined ||
      d.method !== undefined ||
      d.reference !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateWorkerPaymentInput = z.infer<typeof updateWorkerPaymentSchema>;

export const setBuffaloWorkerSalarySchema = z.object({
  monthlySalaryPaise: z
    .number(requiredError('Monthly salary is required'))
    .int('Salary must be stored in integer paise')
    .min(0, 'Salary cannot be negative')
    .max(100_000_000, 'Salary is too large'),
});
export type SetBuffaloWorkerSalaryInput = z.infer<typeof setBuffaloWorkerSalarySchema>;

export const createBuffaloProductionSchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
  session: z.enum(MILK_SESSIONS),
  quantityMl: quantityMlFieldSchema,
});
export type CreateBuffaloProductionInput = z.infer<typeof createBuffaloProductionSchema>;

// --- Phase 4A DTOs ---

export interface FarmerSupplyDTO {
  id: string;
  farmerId: string;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  thermometer: number;
  lactometer: number;
  pricePaisePerLitre: number;
  amountPaise: number;
  addedBy: AuditActorRef | null;
  editedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface FarmerMonthSummary {
  month: string;
  totalMl: number;
  earnedPaise: number;
  paidPaise: number;
  remainingPaise: number;
}

export interface FarmerSupplyRateBucket {
  pricePaisePerLitre: number;
  quantityMl: number;
  amountPaise: number;
  entryCount: number;
}

export interface FarmerSupplySessionTotals {
  quantityMl: number;
  amountPaise: number;
  entryCount: number;
}

export interface FarmerSupplyPeriodSummary {
  totalMl: number;
  totalAmountPaise: number;
  entryCount: number;
  farmerCount: number;
  morning: FarmerSupplySessionTotals;
  evening: FarmerSupplySessionTotals;
  byRate: FarmerSupplyRateBucket[];
}

export interface FarmerSupplyOverviewResponse {
  todayIst: string;
  date: string;
  month: string;
  day: FarmerSupplyPeriodSummary;
  monthSummary: FarmerSupplyPeriodSummary;
}

export interface FarmerSupplyResponse {
  farmerId: string;
  month: string;
  availableMonths: string[];
  totalMl: number;
  earnedPaise: number;
  readingBounds: FarmerReadingBounds;
  entries: FarmerSupplyDTO[];
}

export interface FarmerPaymentDTO {
  id: string;
  farmerId: string;
  month: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface FarmerPaymentsResponse {
  farmerId: string;
  month: string | null;
  payments: FarmerPaymentDTO[];
  monthSummaries: FarmerMonthSummary[];
  totals: {
    earnedPaise: number;
    paidPaise: number;
    remainingPaise: number;
  };
}

export interface FarmerDetailResponse {
  farmer: PersonSummary;
  month: string;
  availableMonths: string[];
  summary: {
    totalMl: number;
    earnedPaise: number;
    paidPaise: number;
    remainingPaise: number;
  };
  readingBounds: FarmerReadingBounds;
  supply: FarmerSupplyDTO[];
  payments: FarmerPaymentDTO[];
}

export interface WorkerPaymentDTO {
  id: string;
  workerId: string;
  kind: WorkerPaymentKind;
  month: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkerPaymentsResponse {
  workerId: string;
  month: string | null;
  payments: WorkerPaymentDTO[];
  totalPaidPaise: number;
  availableMonths: string[];
}

export interface DeliveryCustomerOverviewDTO {
  id: string;
  name: string;
  phone: string;
  customerCode: string | null;
  deliverySchedule: DeliverySchedule | null;
  todayMorningMl: number | null;
  todayEveningMl: number | null;
  billFinalAmountPaise: number | null;
  paidForMonthPaise: number;
  duePaise: number;
  advancePaise: number;
  paymentStatus: PaymentStatus | null;
}

export const deliveryCustomersOverviewQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
  session: z.enum(DELIVERY_ROUTE_FILTERS).optional(),
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type DeliveryCustomersOverviewQuery = z.infer<typeof deliveryCustomersOverviewQuerySchema>;

export interface DeliveryCustomersOverviewResponse {
  todayIst: string;
  month: string;
  todayDeliveredCount: number;
  todayTotalMl: number;
  sessionDeliveredCount?: number;
  sessionPendingCount?: number;
  sessionCounts?: Record<DeliveryRouteFilter, number>;
  total: number;
  page: number;
  limit: number;
  customers: DeliveryCustomerOverviewDTO[];
}

export interface DeliveryEntryWithCustomerDTO extends MilkEntryDTO {
  customerName: string;
  customerPhone: string;
}

export interface DeliveryPersonDetailResponse {
  worker: PersonSummary;
  month: string;
  availableMonths: string[];
  summary: {
    entriesCount: number;
    totalMl: number;
    paidThisMonthPaise: number;
  };
  entries: DeliveryEntryWithCustomerDTO[];
  payments: WorkerPaymentDTO[];
}

export interface MinimalBuffaloDTO {
  id: string;
  name: string;
  breed: string;
  status: BuffaloStatus;
  state: BuffaloState;
  todayMorningMl: number | null;
  todayEveningMl: number | null;
}

export interface BuffaloProductionDTO {
  id: string;
  buffaloId: string;
  buffaloName: string;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  addedBy: AuditActorRef | null;
  editedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuffaloSalaryHistoryEntry {
  monthlySalaryPaise: number;
  effectiveFromMonth: string;
  setBy: AuditActorRef | null;
  setAt: string;
}

export interface BuffaloWorkerSummaryResponse {
  workerId: string;
  month: string;
  todayIst: string;
  entriesCount: number;
  totalMl: number;
  monthlySalaryPaise: number;
  paidPaise: number;
  remainingPaise: number;
  payments: WorkerPaymentDTO[];
  todayProduction: BuffaloProductionDTO[];
}

export interface BuffaloWorkerDetailResponse {
  worker: PersonSummary;
  month: string;
  availableMonths: string[];
  summary: {
    entriesCount: number;
    totalMl: number;
    monthlySalaryPaise: number;
    paidPaise: number;
    remainingPaise: number;
  };
  salaryHistory: BuffaloSalaryHistoryEntry[];
  entries: BuffaloProductionDTO[];
  payments: WorkerPaymentDTO[];
}

// --- Phase 5: Buffaloes, Production History & Calves ---

export const CALF_SEXES = ['female', 'male'] as const;
export type CalfSex = (typeof CALF_SEXES)[number];

export const BUFFALO_STATE_FILTER_VALUES = ['active', 'sold', 'deceased', 'archived'] as const;
export type BuffaloStateFilter = (typeof BUFFALO_STATE_FILTER_VALUES)[number];

export const buffaloSellerMlFieldSchema = z
  .number(requiredError('Seller-reported milk quantity is required'))
  .int('Milk quantity must be stored in integer millilitres')
  .min(0, 'Milk quantity cannot be negative')
  .max(100_000, 'Milk quantity must be at most 100 L/day');

export const createBuffaloSchema = z.object({
  name: z
    .string(requiredError('Buffalo name is required'))
    .trim()
    .min(1, 'Buffalo name is required')
    .max(100, 'Buffalo name must be 100 characters or fewer'),
  breed: z
    .string(requiredError('Breed is required'))
    .trim()
    .min(1, 'Breed is required')
    .max(100, 'Breed must be 100 characters or fewer'),
  sellerReportedMl: buffaloSellerMlFieldSchema.default(0),
  deliveryDate: z
    .string()
    .regex(DATE_REGEX, 'Delivery date must be YYYY-MM-DD')
    .nullable()
    .optional(),
  dob: z.string().regex(DATE_REGEX, 'Date of birth must be YYYY-MM-DD').nullable().optional(),
  status: z.enum(BUFFALO_STATUSES).default('milk_giving'),
});
export type CreateBuffaloInput = z.infer<typeof createBuffaloSchema>;

export const updateBuffaloSchema = z
  .object({
    name: z.string().trim().min(1, 'Buffalo name is required').max(100).optional(),
    breed: z.string().trim().min(1, 'Breed is required').max(100).optional(),
    sellerReportedMl: buffaloSellerMlFieldSchema.optional(),
    deliveryDate: z
      .string()
      .regex(DATE_REGEX, 'Delivery date must be YYYY-MM-DD')
      .nullable()
      .optional(),
    dob: z.string().regex(DATE_REGEX, 'Date of birth must be YYYY-MM-DD').nullable().optional(),
    status: z.enum(BUFFALO_STATUSES).optional(),
    statusChangedOn: z.string().regex(DATE_REGEX, 'Status change date must be YYYY-MM-DD').optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.breed !== undefined ||
      d.sellerReportedMl !== undefined ||
      d.deliveryDate !== undefined ||
      d.dob !== undefined ||
      d.status !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateBuffaloInput = z.infer<typeof updateBuffaloSchema>;

export const updateBuffaloStateSchema = z.object({
  state: z.enum(['sold', 'deceased']),
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').nullable().optional(),
  reason: z.string().trim().max(300, 'Reason must be 300 characters or fewer').nullable().optional(),
});
export type UpdateBuffaloStateInput = z.infer<typeof updateBuffaloStateSchema>;

export const updateBuffaloProductionSchema = z
  .object({
    date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
    session: z.enum(MILK_SESSIONS).optional(),
    quantityMl: quantityMlFieldSchema.optional(),
  })
  .refine(
    (d) => d.date !== undefined || d.session !== undefined || d.quantityMl !== undefined,
    { message: 'Provide date, session, or quantityMl to update' },
  );
export type UpdateBuffaloProductionInput = z.infer<typeof updateBuffaloProductionSchema>;

export const createCalfSchema = z.object({
  name: z
    .string(requiredError('Calf name is required'))
    .trim()
    .min(1, 'Calf name is required')
    .max(100, 'Calf name must be 100 characters or fewer'),
  dob: z.string(requiredError('Date of birth is required')).regex(DATE_REGEX, 'Date of birth must be YYYY-MM-DD'),
  sex: z.enum(CALF_SEXES),
});
export type CreateCalfInput = z.infer<typeof createCalfSchema>;

export const markCalfGrownSchema = z.object({
  grownOn: z.string().regex(DATE_REGEX, 'Grown date must be YYYY-MM-DD').optional(),
});
export type MarkCalfGrownInput = z.infer<typeof markCalfGrownSchema>;

export const promoteCalfSchema = z.object({
  breed: z.string().trim().min(1, 'Breed is required').max(100).optional(),
  sellerReportedMl: buffaloSellerMlFieldSchema.optional(),
  status: z.enum(BUFFALO_STATUSES).default('dry'),
});
export type PromoteCalfInput = z.infer<typeof promoteCalfSchema>;

// --- Phase 5 DTOs ---

export interface BuffaloListItemDTO extends MinimalBuffaloDTO {
  sellerReportedMl: number;
  deliveryDate: string | null;
  /** Computed dynamically from deliveryDate & IST today; never stored. */
  daysSinceDelivery: number | null;
  dob: string | null;
  motherId: string | null;
  stateDate: string | null;
  stateReason: string | null;
  todayTotalMl: number;
}

export interface BuffaloListResponse {
  todayIst: string;
  state: BuffaloStateFilter;
  buffaloes: BuffaloListItemDTO[];
  counts?: {
    active: number;
    soldOrDeceased: number;
  };
}

export interface BuffaloStatusHistoryDTO {
  id: string;
  buffaloId: string;
  status: BuffaloStatus;
  changedOn: string;
  changedBy: AuditActorRef | null;
  createdAt: string;
}

export interface CalfDTO {
  id: string;
  motherId: string;
  name: string;
  dob: string;
  sex: CalfSex;
  isGrown: boolean;
  grownOn: string | null;
  promotedBuffaloId: string | null;
  promotedBuffaloName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuffaloProductionSessionCellDTO {
  id: string;
  quantityMl: number;
  addedBy: AuditActorRef | null;
  editedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuffaloDailyProductionRowDTO {
  date: string;
  morning: BuffaloProductionSessionCellDTO | null;
  evening: BuffaloProductionSessionCellDTO | null;
  totalMl: number;
}

export interface BuffaloComparisonDTO {
  /** False when seller-reported value is 0 or missing (e.g., promoted calves). */
  applicable: boolean;
  sellerReportedMl: number;
  actualAverageDailyMl: number | null;
  differenceMl: number | null;
  daysWithEntries: number;
  totalRecordedMl: number;
  /** Human-readable basis label, e.g. "Average from 12 days" or "No entries yet". */
  basisLabel: string;
}

export interface BuffaloDetailDTO {
  id: string;
  name: string;
  breed: string;
  sellerReportedMl: number;
  deliveryDate: string | null;
  /** Computed dynamically from deliveryDate & IST today; never stored. */
  daysSinceDelivery: number | null;
  status: BuffaloStatus;
  state: BuffaloState;
  stateDate: string | null;
  stateReason: string | null;
  motherId: string | null;
  motherName: string | null;
  dob: string | null;
  todayMorningMl: number | null;
  todayEveningMl: number | null;
  todayTotalMl: number;
  createdBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuffaloDetailResponse {
  todayIst: string;
  month: string;
  availableMonths: string[];
  buffalo: BuffaloDetailDTO;
  comparison: BuffaloComparisonDTO;
  monthSummary: {
    month: string;
    totalMl: number;
    daysWithEntries: number;
    averageDailyMl: number | null;
  };
  dailyProduction: BuffaloDailyProductionRowDTO[];
  statusHistory: BuffaloStatusHistoryDTO[];
  currentCalf: CalfDTO | null;
  grownCalves: CalfDTO[];
}

// ============================================================================
// Phase 7 — Admin Global Settings & CSV Exports
// ============================================================================

export const EXPORT_RESOURCES = [
  'customers',
  'milk-entries',
  'bills',
  'payments',
  'shop-sales',
  'product-sales',
  'expenses',
] as const;
export type ExportResource = (typeof EXPORT_RESOURCES)[number];

export interface AppSettingsDTO {
  eveningStartHourIst: number;
  eveningStartMinuteIst: number;
  farmerReadingBounds: FarmerReadingBounds;
  lastBackupAt: string | null;
  updatedAt: string | null;
}

export const updateAppSettingsSchema = z
  .object({
    eveningStartHourIst: z.number().int().min(0).max(23).optional(),
    eveningStartMinuteIst: z.number().int().min(0).max(59).optional(),
    farmerReadingBounds: farmerReadingBoundsSchema.optional(),
  })
  .refine(
    (v) =>
      v.eveningStartHourIst !== undefined ||
      v.eveningStartMinuteIst !== undefined ||
      v.farmerReadingBounds !== undefined,
    { message: 'Provide at least one setting to update' },
  );

export type UpdateAppSettingsInput = z.infer<typeof updateAppSettingsSchema>;

// ============================================================================
// Android Push Notifications (Expo Push API + FCM v1)
// ============================================================================

export const PUSH_PLATFORMS = ['android', 'ios'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

export const expoPushTokenFieldSchema = z
  .string()
  .trim()
  .min(10, 'Push token is required')
  .max(255, 'Push token is too long')
  .refine(
    (val) => /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9\-_]+\]$/.test(val),
    'Invalid Expo push token format',
  );

export const registerPushTokenSchema = z.object({
  token: expoPushTokenFieldSchema,
  platform: z.enum(PUSH_PLATFORMS).default('android'),
});

export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;

export const unregisterPushTokenSchema = z.object({
  token: expoPushTokenFieldSchema,
});

export type UnregisterPushTokenInput = z.infer<typeof unregisterPushTokenSchema>;

// ============================================================================
// Admin Shop Milk Sales (Cash & UPI walk-in sales)
// ============================================================================

export const SHOP_PAYMENT_METHODS = ['cash', 'upi'] as const;
export type ShopPaymentMethod = (typeof SHOP_PAYMENT_METHODS)[number];

export const createShopSaleSchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
  session: z.enum(MILK_SESSIONS).optional(),
  quantityMl: quantityMlFieldSchema,
  paymentMethod: z.enum(SHOP_PAYMENT_METHODS),
});
export type CreateShopSaleInput = z.infer<typeof createShopSaleSchema>;

export const updateShopSaleSchema = z
  .object({
    date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
    session: z.enum(MILK_SESSIONS).optional(),
    quantityMl: quantityMlFieldSchema.optional(),
    paymentMethod: z.enum(SHOP_PAYMENT_METHODS).optional(),
  })
  .refine(
    (d) =>
      d.date !== undefined ||
      d.session !== undefined ||
      d.quantityMl !== undefined ||
      d.paymentMethod !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateShopSaleInput = z.infer<typeof updateShopSaleSchema>;

export const shopSalesQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ShopSalesQuery = z.infer<typeof shopSalesQuerySchema>;

export interface ShopSaleDTO {
  id: string;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  pricePaisePerLitre: number;
  amountPaise: number;
  paymentMethod: ShopPaymentMethod;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopSalesPeriodSummary {
  totalMl: number;
  totalAmountPaise: number;
  cashPaise: number;
  upiPaise: number;
  cashMl: number;
  upiMl: number;
  entryCount: number;
}

export interface ShopSalesDaySummary {
  date: string;
  totalMl: number;
  totalAmountPaise: number;
  cashPaise: number;
  upiPaise: number;
  entryCount: number;
}

export interface ShopSalesResponse {
  todayIst: string;
  month: string;
  pricePaisePerLitre: number | null;
  todaySummary: ShopSalesPeriodSummary;
  monthSummary: ShopSalesPeriodSummary;
  byDay?: ShopSalesDaySummary[];
  items: ShopSaleDTO[];
  total: number;
  page: number;
  limit: number;
}

// ============================================================================
// Admin Expenses (House / Farm / Field / Shop)
// ============================================================================

export const EXPENSE_CATEGORIES = ['house', 'farm', 'field', 'shop'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_PAYMENT_METHODS = ['cash', 'upi'] as const;
export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number];

export const createExpenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long'),
  amountPaise: z
    .number(requiredError('Amount is required'))
    .int('Amount must be stored in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(1_000_000_000, 'Amount is too large'),
  description: z.string().trim().max(500, 'Description is too long').optional().nullable(),
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD'),
  paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS),
});
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const updateExpenseSchema = z
  .object({
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long').optional(),
    amountPaise: z
      .number()
      .int('Amount must be stored in integer paise')
      .min(1, 'Amount must be greater than zero')
      .max(1_000_000_000, 'Amount is too large')
      .optional(),
    description: z.string().trim().max(500, 'Description is too long').nullable().optional(),
    date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
    paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).optional(),
  })
  .refine(
    (d) =>
      d.category !== undefined ||
      d.title !== undefined ||
      d.amountPaise !== undefined ||
      d.description !== undefined ||
      d.date !== undefined ||
      d.paymentMethod !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const expensesQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ExpensesQuery = z.infer<typeof expensesQuerySchema>;

export interface ExpenseDTO {
  id: string;
  category: ExpenseCategory;
  title: string;
  amountPaise: number;
  description: string | null;
  date: string;
  month: string;
  paymentMethod: ExpensePaymentMethod;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategorySummary {
  category: ExpenseCategory;
  monthAmountPaise: number;
  monthCashPaise: number;
  monthUpiPaise: number;
  monthCount: number;
  todayAmountPaise: number;
  todayCount: number;
}

export interface ExpensesResponse {
  todayIst: string;
  month: string;
  category: ExpenseCategory | null;
  monthTotalPaise: number;
  monthCashPaise: number;
  monthUpiPaise: number;
  monthCount: number;
  todayTotalPaise: number;
  todayCount: number;
  byCategory: ExpenseCategorySummary[];
  items: ExpenseDTO[];
  total: number;
  page: number;
  limit: number;
}

// ============================================================================
// Admin Shop Products & Product Sales (multi-item + By Qty / By Amount)
// ============================================================================

export const PRODUCT_UNITS = ['kg', 'g', 'litre', 'ml', 'pack', 'piece'] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(80, 'Product name is too long'),
  unit: z.enum(PRODUCT_UNITS),
  pricePaisePerUnit: z
    .number(requiredError('Price is required'))
    .int('Price must be in integer paise')
    .min(1, 'Price must be greater than zero')
    .max(100_000_000, 'Price is too large'),
  trackStock: z.boolean().optional(),
  stockQty: z.number().min(0, 'Stock cannot be negative').max(1_000_000).optional(),
  lowStockThreshold: z.number().min(0, 'Threshold cannot be negative').max(1_000_000).optional(),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(1, 'Product name is required').max(80, 'Product name is too long').optional(),
    unit: z.enum(PRODUCT_UNITS).optional(),
    pricePaisePerUnit: z
      .number()
      .int('Price must be in integer paise')
      .min(1, 'Price must be greater than zero')
      .max(100_000_000, 'Price is too large')
      .optional(),
    isActive: z.boolean().optional(),
    trackStock: z.boolean().optional(),
    stockQty: z.number().min(0, 'Stock cannot be negative').max(1_000_000).optional(),
    lowStockThreshold: z.number().min(0, 'Threshold cannot be negative').max(1_000_000).optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.unit !== undefined ||
      d.pricePaisePerUnit !== undefined ||
      d.isActive !== undefined ||
      d.trackStock !== undefined ||
      d.stockQty !== undefined ||
      d.lowStockThreshold !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productSaleItemInputSchema = z
  .object({
    productId: objectIdSchema,
    quantity: z.number().positive('Quantity must be greater than zero').max(100_000).optional(),
    amountPaise: z.number().int().min(1).max(100_000_000).optional(),
    unitPricePaiseOverride: z.number().int().min(1).max(100_000_000).optional(),
  })
  .refine((d) => d.quantity !== undefined || d.amountPaise !== undefined, {
    message: 'Provide quantity or amount for each item',
  });
export type ProductSaleItemInput = z.infer<typeof productSaleItemInputSchema>;

export const createProductSaleSchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
  paymentMethod: z.enum(SHOP_PAYMENT_METHODS),
  items: z.array(productSaleItemInputSchema).min(1, 'Add at least one product').max(30),
});
export type CreateProductSaleInput = z.infer<typeof createProductSaleSchema>;

export const updateProductSaleSchema = z
  .object({
    date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
    paymentMethod: z.enum(SHOP_PAYMENT_METHODS).optional(),
    items: z.array(productSaleItemInputSchema).min(1, 'Add at least one product').max(30).optional(),
  })
  .refine(
    (d) => d.date !== undefined || d.paymentMethod !== undefined || d.items !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateProductSaleInput = z.infer<typeof updateProductSaleSchema>;

export const productSalesQuerySchema = z.object({
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ProductSalesQuery = z.infer<typeof productSalesQuerySchema>;

export interface ProductDTO {
  id: string;
  name: string;
  unit: ProductUnit;
  pricePaisePerUnit: number;
  isActive: boolean;
  trackStock?: boolean;
  stockQty?: number;
  lowStockThreshold?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSaleItemDTO {
  productId: string;
  productName: string;
  unit: ProductUnit;
  unitPricePaise: number;
  quantity: number;
  amountPaise: number;
}

export interface ProductSaleDTO {
  id: string;
  date: string;
  month: string;
  paymentMethod: ShopPaymentMethod;
  items: ProductSaleItemDTO[];
  totalAmountPaise: number;
  recordedBy: AuditActorRef | null;
  updatedBy: AuditActorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductBreakdownItem {
  productId: string;
  productName: string;
  unit: ProductUnit;
  totalQuantity: number;
  totalAmountPaise: number;
  itemCount: number;
}

export interface ProductSalesPeriodSummary {
  totalAmountPaise: number;
  cashPaise: number;
  upiPaise: number;
  billCount: number;
}

export interface ProductSalesDaySummary {
  date: string;
  totalAmountPaise: number;
  cashPaise: number;
  upiPaise: number;
  billCount: number;
}

export interface ProductSalesResponse {
  todayIst: string;
  month: string;
  todaySummary: ProductSalesPeriodSummary;
  monthSummary: ProductSalesPeriodSummary;
  byDay?: ProductSalesDaySummary[];
  byProduct: ProductBreakdownItem[];
  items: ProductSaleDTO[];
  total: number;
  page: number;
  limit: number;
}

// ============================================================================
// Daily Cash Drawer / Day Book Closing
// ============================================================================

export const dayBookQuerySchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD').optional(),
});
export type DayBookQuery = z.infer<typeof dayBookQuerySchema>;

export const saveDayClosingSchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD'),
  actualCashPaise: z
    .number(requiredError('Actual cash amount is required'))
    .int('Amount must be in integer paise')
    .min(0, 'Amount cannot be negative')
    .max(100_000_000, 'Amount is too large'),
  note: z.string().trim().max(300).nullable().optional(),
});
export type SaveDayClosingInput = z.infer<typeof saveDayClosingSchema>;

export interface DayBookBucket {
  cashPaise: number;
  upiPaise: number;
  otherPaise: number;
  totalPaise: number;
}

export interface DayBookClosingDTO {
  date: string;
  expectedCashPaise: number;
  actualCashPaise: number;
  variancePaise: number;
  note: string | null;
  closedByName: string | null;
  updatedAt: string;
}

export interface DayBookResponse {
  date: string;
  todayIst: string;
  moneyIn: {
    shopMilk: DayBookBucket;
    productSales: DayBookBucket;
    customerPayments: DayBookBucket;
    total: DayBookBucket;
  };
  moneyOut: {
    expensesAll: DayBookBucket;
    expensesHouse: DayBookBucket;
    farmerPayments: DayBookBucket;
    workerPayments: DayBookBucket;
    total: DayBookBucket;
  };
  net: DayBookBucket;
  closing: DayBookClosingDTO | null;
}

// ============================================================================
// Delivery Person Cash Handover / Collections
// ============================================================================

export const DELIVERY_COLLECTION_STATUSES = ['pending', 'settled', 'rejected'] as const;
export type DeliveryCollectionStatus = (typeof DELIVERY_COLLECTION_STATUSES)[number];

export const createDeliveryCollectionSchema = z.object({
  customerId: objectIdSchema,
  amountPaise: z
    .number(requiredError('Amount is required'))
    .int('Amount must be in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  method: z.enum(SHOP_PAYMENT_METHODS),
  paidOn: z.string().regex(DATE_REGEX, 'Date must be YYYY-MM-DD'),
  note: z.string().trim().max(300).nullable().optional(),
});
export type CreateDeliveryCollectionInput = z.infer<typeof createDeliveryCollectionSchema>;

export const settleDeliveryCollectionSchema = z.object({
  action: z.enum(['settle', 'reject']),
  note: z.string().trim().max(300).nullable().optional(),
});
export type SettleDeliveryCollectionInput = z.infer<typeof settleDeliveryCollectionSchema>;

export interface DeliveryCollectionDTO {
  id: string;
  deliveryPersonId: string;
  deliveryPersonName: string;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  amountPaise: number;
  method: ShopPaymentMethod;
  paidOn: string;
  month: string;
  note: string | null;
  status: DeliveryCollectionStatus;
  settledAt: string | null;
  settledByName: string | null;
  customerPaymentId: string | null;
  createdAt: string;
}

export interface DeliveryCollectionsResponse {
  pendingCashPaise: number;
  pendingUpiPaise: number;
  pendingCount: number;
  settledThisMonthPaise: number;
  items: DeliveryCollectionDTO[];
}

// ============================================================================
// 6-Month Profit Trend & Recurring Expense Templates
// ============================================================================

export interface ProfitTrendPoint {
  month: string;
  incomePaise: number;
  outflowPaise: number;
  profitPaise: number;
}

export interface ProfitTrendResponse {
  endMonth: string;
  points: ProfitTrendPoint[];
}

export const createExpenseTemplateSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long'),
  amountPaise: z
    .number(requiredError('Amount is required'))
    .int('Amount must be in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS),
  description: z.string().trim().max(500).nullable().optional(),
});
export type CreateExpenseTemplateInput = z.infer<typeof createExpenseTemplateSchema>;

export interface ExpenseTemplateDTO {
  id: string;
  category: ExpenseCategory;
  title: string;
  amountPaise: number;
  paymentMethod: ExpensePaymentMethod;
  description: string | null;
  createdAt: string;
}

// ============================================================================
// Customer Opening Balance / Old Due
// ============================================================================

export const createOpeningBalanceSchema = z.object({
  amountPaise: z
    .number(requiredError('Amount is required'))
    .int('Amount must be in integer paise')
    .min(1, 'Amount must be greater than zero')
    .max(100_000_000, 'Amount is too large'),
  month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM'),
  note: z.string().trim().max(200).nullable().optional(),
});
export type CreateOpeningBalanceInput = z.infer<typeof createOpeningBalanceSchema>;

export const updateOpeningBalanceSchema = z
  .object({
    amountPaise: z
      .number()
      .int('Amount must be in integer paise')
      .min(1, 'Amount must be greater than zero')
      .max(100_000_000, 'Amount is too large')
      .optional(),
    month: z.string().regex(MONTH_REGEX, 'Month must be YYYY-MM').optional(),
    note: z.string().trim().max(200).nullable().optional(),
  })
  .refine(
    (d) => d.amountPaise !== undefined || d.month !== undefined || d.note !== undefined,
    { message: 'Provide at least one field to update' },
  );
export type UpdateOpeningBalanceInput = z.infer<typeof updateOpeningBalanceSchema>;

export interface OpeningBalanceDTO {
  id: string;
  customerId: string;
  amountPaise: number;
  month: string;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}





