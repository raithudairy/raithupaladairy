# RaithuPalaDairy — MongoDB Data Model

Target database: **MongoDB Atlas** (free M0 cluster, Mongoose 8.x, replica set enabled for multi-document transactions).

---

## Storage Conventions & Confirmed Decisions

- **Money:** Integer **paise** (e.g., ₹1,250.50 → `125050`). Never store floats.
- **Milk quantity:** Integer **millilitres** (`¼ L = 250`, `½ L = 500`, `¾ L = 750`, `1 L = 1000`, `1½ L = 1500`).
- **Dates & Times:** Timestamps stored in **UTC** (`Date`). Logical business dates stored as `"YYYY-MM-DD"` strings computed using the **server's IST (`Asia/Kolkata`) clock**. Billing months stored as `"YYYY-MM"`.
- **Phone numbers:** Normalized to E.164 Indian format `+91XXXXXXXXXX` before validation and unique indexing.
- **Sessions (confirmed):** `morning` = `00:00–11:59 IST`, `evening` = `12:00–23:59 IST` (Evening starts at `12:00 IST`).
- **Milk price timing (confirmed):** Updating the current month's price applies to the **whole month**. Past months are immutable.
- **Buffalo worker pay (confirmed):** Fixed **monthly salary** (not daily wage).
- **Photo storage (pending decision before Phase 4):** External object storage (Cloudinary or Firebase Storage); MongoDB stores only the `fileKey`.
- **Audit logging (confirmed):** Admin-only **`financial_audit_logs`** tracks **payment and bill changes only**. Milk entry deletions stay permanently removed with **no deletion trace**.

---

## Collections, Fields & Indexes

### 1. `users`
All accounts across all 6 roles. Accounts are never deleted (only deactivated).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `name` | string | Required, trimmed |
| `phone` | string | Normalized `+91XXXXXXXXXX`, required |
| `email` | string \| null | Optional, lowercased |
| `emailVerified` | boolean | Default `false` |
| `passwordHash` | string | Argon2id or bcrypt hash |
| `role` | enum | `'admin' \| 'customer' \| 'delivery' \| 'grazing' \| 'farmer' \| 'buffalo'` |
| `isActive` | boolean | Default `true` |
| `deactivatedAt` | Date \| null | UTC |
| `deactivatedBy` | ObjectId \| null | Ref `users` |
| `deactivationReason` | string \| null | Optional |
| `mustChangePassword` | boolean | Default `false`; set `true` on admin reset |
| `preferredLanguage` | enum | `'en' \| 'te'`, default `'en'` |
| `tokenVersion` | number | Incremented on deactivate/password reset to kill active sessions immediately |
| `failedLoginCount` | number | Brute-force lockout counter |
| `lockedUntil` | Date \| null | Temporary login lock timestamp |
| `createdBy` | ObjectId \| null | Ref `users` (`null` for self-registered customers/seed) |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ phone: 1 }`
- **Unique (partial):** `{ email: 1 }` where `{ email: { $type: 'string' } }`
- **Query:** `{ role: 1, isActive: 1, name: 1 }`

---

### 2. `refresh_tokens`
Tracks refresh tokens so deactivation, logout, and password resets revoke sessions immediately.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `userId` | ObjectId | Ref `users` |
| `tokenHash` | string | SHA-256 hash of refresh token |
| `expiresAt` | Date | TTL expiry |
| `revokedAt` | Date \| null | |
| `createdAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ tokenHash: 1 }`
- **Query:** `{ userId: 1, revokedAt: 1 }`
- **TTL:** `{ expiresAt: 1 }` (`expireAfterSeconds: 0`)

---

### 3. `app_settings`
Single-document global configuration.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Singleton key (`key: 'global'`) |
| `key` | string | Always `'global'` |
| `eveningStartHourIst` | number | Default `12` (`00:00–11:59` morning, `12:00–23:59` evening) |
| `eveningStartMinuteIst` | number | Default `0` |
| `farmerReadingBounds` | object | `{ thermometerMin, thermometerMax, lactometerMin, lactometerMax }` |
| `lastBackupAt` | Date \| null | Shown in Admin Global |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ key: 1 }`

---

### 4. `milk_prices`
One row per billing month. Changing the current month's row applies to the whole current month. New months inherit the previous month's price until changed.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `month` | string | `"YYYY-MM"` |
| `pricePaisePerLitre` | number | Integer paise per litre (`> 0`) |
| `setBy` | ObjectId | Ref `users` |
| `setAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ month: 1 }`

---

### 5. `customer_milk_entries`
No deletion trace (permanent hard delete per spec §5.7).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `customerId` | ObjectId | Ref `users` |
| `date` | string | IST date `"YYYY-MM-DD"` |
| `month` | string | Derived `"YYYY-MM"` for fast monthly aggregation |
| `session` | enum | `'morning' \| 'evening'` |
| `quantityMl` | number | Integer millilitres (`> 0`) |
| `createdBy` | ObjectId | Ref `users` |
| `createdAt` | Date | UTC |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ customerId: 1, date: 1, session: 1 }`
- **Query:** `{ customerId: 1, month: 1, date: 1 }`
- **Query:** `{ date: 1, session: 1 }` (Admin Overview daily summary)
- **Query:** `{ createdBy: 1, month: 1 }` (Delivery person detail history)

---

### 6. `bills`
Monthly bills snapshot the price used. Regenerating updates the bill charge inside a transaction while preserving all payments.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `customerId` | ObjectId | Ref `users` |
| `month` | string | `"YYYY-MM"` |
| `priceSnapshotPaise` | number | Integer paise per litre used |
| `totalMl` | number | Integer millilitres |
| `milkChargesPaise` | number | `Math.round((totalMl * priceSnapshotPaise) / 1000)` |
| `previousDuePaise` | number | Carried positive balance from earlier months |
| `advanceAppliedPaise` | number | Carried advance (stored as positive deduction amount) |
| `finalAmountPaise` | number | `milkChargesPaise + previousDuePaise - advanceAppliedPaise` |
| `generatedBy` | ObjectId | Ref `users` |
| `generatedAt` | Date | UTC |
| `regeneratedBy` | ObjectId \| null | Ref `users` |
| `regeneratedAt` | Date \| null | UTC |

**Indexes:**
- **Unique:** `{ customerId: 1, month: 1 }`
- **Query:** `{ month: 1 }`

---

### 7. `customer_payments`
Payments recorded against a customer's monthly bill (partial payments allowed; overpayment becomes advance automatically via ledger).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `receiptNumber` | string | Human-readable unique receipt ID |
| `customerId` | ObjectId | Ref `users` |
| `billMonth` | string | `"YYYY-MM"` (bill must exist before payment) |
| `amountPaise` | number | Integer paise (`> 0`) |
| `paidOn` | string | IST date `"YYYY-MM-DD"` |
| `method` | enum | `'cash' \| 'upi' \| 'bank' \| 'other'` |
| `reference` | string \| null | Optional txn/UTR reference |
| `recordedBy` | ObjectId | Ref `users` |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ receiptNumber: 1 }`
- **Query:** `{ customerId: 1, billMonth: 1, paidOn: 1 }`
- **Query:** `{ paidOn: 1 }`

---

### 8. `customer_ledger`
Append-only ledger of charges and credits. Balance = `sum(charge) - sum(credit)` (positive = due, negative = advance). When a bill is regenerated or a payment is edited/deleted, write an adjusting/reversal entry inside a transaction so history remains mathematically exact.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `customerId` | ObjectId | Ref `users` |
| `type` | enum | `'charge' \| 'credit'` |
| `amountPaise` | number | Positive integer paise (direction set by `type`) |
| `refType` | enum | `'bill' \| 'bill_adjustment' \| 'payment' \| 'payment_adjustment' \| 'payment_reversal'` |
| `refId` | ObjectId | Ref `bills` or `customer_payments` |
| `month` | string | `"YYYY-MM"` |
| `note` | string \| null | Short explanation for adjustments |
| `createdBy` | ObjectId | Ref `users` |
| `createdAt` | Date | UTC |

**Indexes:**
- **Query:** `{ customerId: 1, month: 1, createdAt: 1 }`
- **Query:** `{ refType: 1, refId: 1 }`

---

### 9. `financial_audit_logs` *(Admin-only — confirmed addition)*
Tracks creates, edits, regenerations, and deletions for **customer bills, customer payments, worker payments, and farmer payments ONLY**. Never records `customer_milk_entries` deletions or edits.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `entityType` | enum | `'bill' \| 'customer_payment' \| 'worker_payment' \| 'farmer_payment'` |
| `entityId` | ObjectId | Target document `_id` |
| `action` | enum | `'create' \| 'update' \| 'regenerate' \| 'delete'` |
| `actorId` | ObjectId | Ref `users` (admin who made the change) |
| `before` | object \| null | Snapshot before change (no secrets) |
| `after` | object \| null | Snapshot after change (no secrets) |
| `reason` | string \| null | Optional admin note |
| `createdAt` | Date | UTC |

**Indexes:**
- **Query:** `{ entityType: 1, entityId: 1, createdAt: -1 }`
- **Query:** `{ createdAt: -1 }`

---

### 10. `worker_profiles`
Metadata specific to non-customer, non-admin staff. Department (`workerType`) cannot change after creation.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `userId` | ObjectId | Ref `users` |
| `workerType` | enum | `'delivery' \| 'grazing' \| 'farmer' \| 'buffalo'` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ userId: 1 }`
- **Query:** `{ workerType: 1 }`

---

### 11. `wages` (Grazing worker daily wage history)
Wage changes take effect from the **next IST day**. Monthly salary = sum over `present` days of the latest wage with `effectiveFrom <= date`.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `workerId` | ObjectId | Ref `users` |
| `dailyWagePaise` | number | Integer paise (`>= 0`) |
| `effectiveFrom` | string | IST date `"YYYY-MM-DD"` |
| `setBy` | ObjectId | Ref `users` |
| `setAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ workerId: 1, effectiveFrom: 1 }`
- **Query:** `{ workerId: 1, effectiveFrom: -1 }`

---

### 12. `buffalo_worker_salaries` (Fixed monthly salary history — confirmed)
Salary edits take effect from the **next month** (`"YYYY-MM"`).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `workerId` | ObjectId | Ref `users` |
| `monthlySalaryPaise` | number | Integer paise (`>= 0`) |
| `effectiveFromMonth` | string | `"YYYY-MM"` |
| `setBy` | ObjectId | Ref `users` |
| `setAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ workerId: 1, effectiveFromMonth: 1 }`
- **Query:** `{ workerId: 1, effectiveFromMonth: -1 }`

---

### 13. `grazing_photos`
4 sequential stages per day: `1` (Before starting) → `2` (Before lunch) → `3` (After lunch) → `4` (After returning).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `workerId` | ObjectId | Ref `users` |
| `date` | string | IST date `"YYYY-MM-DD"` |
| `stage` | number | `1 \| 2 \| 3 \| 4` |
| `fileKey` | string | Storage key (Cloudinary or Firebase Storage — decided before Phase 4) |
| `location` | object \| null | Optional `{ lat: number, lng: number }` |
| `uploadedAt` | Date | Server UTC time (never device clock) |

**Indexes:**
- **Unique:** `{ workerId: 1, date: 1, stage: 1 }`
- **Query:** `{ date: 1, workerId: 1 }`

---

### 14. `attendance`
Automatically computed (`present` iff all 4 grazing photos exist for the day; otherwise `absent`). Never manually edited.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `workerId` | ObjectId | Ref `users` |
| `date` | string | IST date `"YYYY-MM-DD"` |
| `month` | string | `"YYYY-MM"` |
| `status` | enum | `'present' \| 'absent'` |
| `evaluatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ workerId: 1, date: 1 }`
- **Query:** `{ workerId: 1, month: 1 }`
- **Query:** `{ date: 1, status: 1 }` (Admin Overview absent alert)

---

### 15. `worker_payments`
Payments for delivery persons, grazing workers, and buffalo workers.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `workerId` | ObjectId | Ref `users` |
| `kind` | enum | `'delivery' \| 'grazing_salary' \| 'buffalo_salary'` |
| `month` | string | `"YYYY-MM"` |
| `amountPaise` | number | Integer paise (`> 0`) |
| `paidOn` | string | IST date `"YYYY-MM-DD"` |
| `method` | enum | `'cash' \| 'upi' \| 'bank' \| 'other'` |
| `reference` | string \| null | Optional |
| `recordedBy` | ObjectId | Ref `users` |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Query:** `{ workerId: 1, month: 1, paidOn: 1 }`

---

### 16. `farmer_supply`
Daily milk supplied by farmers; price can vary per entry.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `farmerId` | ObjectId | Ref `users` |
| `date` | string | IST date `"YYYY-MM-DD"` |
| `month` | string | `"YYYY-MM"` |
| `session` | enum | `'morning' \| 'evening'` |
| `quantityMl` | number | Integer millilitres (`> 0`) |
| `thermometer` | number | Validated against `app_settings.farmerReadingBounds` |
| `lactometer` | number | Validated against `app_settings.farmerReadingBounds` |
| `pricePaisePerLitre` | number | Integer paise (`> 0`) |
| `amountPaise` | number | `Math.round((quantityMl * pricePaisePerLitre) / 1000)` — rounded to the nearest paisa (half up via `Math.round`). Example: `1250 ml × 5750 paise/L ÷ 1000 = 7187.5 → 7188 paise` (₹71.88). |
| `createdBy` | ObjectId | Ref `users` |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ farmerId: 1, date: 1, session: 1 }`
- **Query:** `{ farmerId: 1, month: 1, date: 1 }`

---

### 17. `farmer_payments`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `farmerId` | ObjectId | Ref `users` |
| `month` | string | `"YYYY-MM"` |
| `amountPaise` | number | Integer paise (`> 0`) |
| `paidOn` | string | IST date `"YYYY-MM-DD"` |
| `method` | enum | `'cash' \| 'upi' \| 'bank' \| 'other'` |
| `reference` | string \| null | Optional |
| `recordedBy` | ObjectId | Ref `users` |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Query:** `{ farmerId: 1, month: 1, paidOn: 1 }`

---

### 18. `buffaloes`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `name` | string | Required |
| `breed` | string | Required |
| `sellerReportedMl` | number | Integer millilitres/day reported at purchase |
| `deliveryDate` | string \| null | IST date `"YYYY-MM-DD"` (days since delivery computed dynamically, never stored) |
| `status` | enum | `'dry' \| 'milk_giving' \| 'pregnant'` |
| `state` | enum | `'active' \| 'sold' \| 'deceased'` |
| `stateDate` | string \| null | Optional IST date |
| `stateReason` | string \| null | Optional reason |
| `motherId` | ObjectId \| null | Ref `buffaloes` (populated when promoted from a grown female calf) |
| `dob` | string \| null | Optional date of birth |
| `createdBy`, `updatedBy` | ObjectId | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Query:** `{ state: 1, status: 1, name: 1 }`
- **Query:** `{ motherId: 1 }`

---

### 19. `buffalo_production`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `buffaloId` | ObjectId | Ref `buffaloes` |
| `date` | string | IST date `"YYYY-MM-DD"` |
| `month` | string | `"YYYY-MM"` |
| `session` | enum | `'morning' \| 'evening'` |
| `quantityMl` | number | Integer millilitres (`> 0`) |
| `createdBy` | ObjectId | Ref `users` |
| `updatedBy` | ObjectId \| null | Ref `users` |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique:** `{ buffaloId: 1, date: 1, session: 1 }`
- **Query:** `{ buffaloId: 1, month: 1, date: 1 }`
- **Query:** `{ createdBy: 1, month: 1 }` (Buffalo worker detail history)

---

### 20. `calves`
One current (`isGrown: false`) calf per active mother buffalo.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `motherId` | ObjectId | Ref `buffaloes` |
| `name` | string | Required |
| `dob` | string | IST date `"YYYY-MM-DD"` |
| `sex` | enum | `'female' \| 'male'` |
| `isGrown` | boolean | Default `false` |
| `grownOn` | string \| null | IST date when marked grown |
| `promotedBuffaloId` | ObjectId \| null | Ref `buffaloes` if promoted |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Unique (partial):** `{ motherId: 1 }` where `{ isGrown: false }` (enforces at most one current calf per mother)
- **Query:** `{ motherId: 1, isGrown: 1 }`

---

### 21. `buffalo_status_history`
Dated status changes (e.g., became pregnant on a date) for future reports.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `buffaloId` | ObjectId | Ref `buffaloes` |
| `status` | enum | `'dry' \| 'milk_giving' \| 'pregnant'` |
| `changedOn` | string | IST date `"YYYY-MM-DD"` |
| `changedBy` | ObjectId | Ref `users` |
| `createdAt` | Date | UTC |

**Indexes:**
- **Query:** `{ buffaloId: 1, changedOn: -1 }`

---

### 22. `notifications`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `userId` | ObjectId | Ref `users` (recipient) |
| `type` | string | e.g. `new_customer`, `milk_entry`, `grazing_absent`, `bill_generated`, `payment_recorded`, `farmer_supply` |
| `groupKey` | string \| null | Optional grouping key (e.g. `"delivery:<workerId>:<YYYY-MM-DD>"`) |
| `message` | string | Plain-language text |
| `link` | string \| null | Relative app route |
| `isRead` | boolean | Default `false` |
| `createdAt` | Date | UTC |

**Indexes:**
- **Query:** `{ userId: 1, isRead: 1, createdAt: -1 }`
- **Query:** `{ userId: 1, groupKey: 1 }`
- **TTL (read cleanup — 90 days):** `{ updatedAt: 1 }` (`expireAfterSeconds: 7776000`, `partialFilterExpression: { isRead: true }`). Unread notifications are never auto-deleted.

---

### 23. `email_queue`
Brevo transactional email retry queue (free plan: 300 emails/day; default `EMAIL_DAILY_LIMIT=280`, overflow deferred to next IST midnight).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `to` | string | Recipient email |
| `template` | string | e.g. `bill_pdf`, `payment_receipt`, `new_registration`, `email_otp` |
| `subject` | string | Email subject line |
| `payload` | object | Serialized template variables (no passwords; OTP plaintext scrubbed after send) |
| `status` | enum | `'pending' \| 'processing' \| 'sent' \| 'failed'` |
| `priority` | number | `1` = OTP, `2` = registration/receipt, `3` = bill PDF |
| `attempts` | number | Retry counter |
| `maxAttempts` | number | Default `5` |
| `nextAttemptAt` | Date | UTC backoff schedule |
| `lastError` | string \| null | Secret-redacted error text |
| `sentAt` | Date \| null | UTC timestamp when sent |
| `sentDateIst` | string \| null | IST `"YYYY-MM-DD"` used to count daily quota |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Query:** `{ status: 1, nextAttemptAt: 1, priority: 1, createdAt: 1 }`
- **Query:** `{ status: 1, sentDateIst: 1 }`
- **TTL (finished cleanup — 30 days):** `{ updatedAt: 1 }` (`expireAfterSeconds: 2592000`, `partialFilterExpression: { status: { $in: ['sent', 'failed'] } }`). Pending/processing emails are never auto-deleted.

---

### 24. `otp_codes`
6-digit email verification & password-reset OTPs (valid 10 minutes, limited attempts & resends).

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `userId` | ObjectId | Ref `users` |
| `email` | string | Target email (pending email held here until verified) |
| `purpose` | enum | `'verify_email' \| 'reset_password'` |
| `codeHash` | string | HMAC-SHA256 hash of 6-digit code |
| `attempts` | number | Max attempts enforced server-side (`5`) |
| `maxAttempts` | number | Default `5` |
| `expiresAt` | Date | UTC (`+10 min`) |
| `consumedAt` | Date \| null | |
| `createdAt`, `updatedAt` | Date | UTC |

**Indexes:**
- **Query:** `{ userId: 1, purpose: 1, consumedAt: 1, createdAt: -1 }`
- **TTL (used cleanup — 1 day):** `{ consumedAt: 1 }` (`expireAfterSeconds: 86400`, `partialFilterExpression: { consumedAt: { $type: 'date' } }`)
- **TTL (expired cleanup — 1 day):** `{ expiresAt: 1 }` (`expireAfterSeconds: 86400`) — keeps expired records for 1 day so rolling 15-minute resend limits stay accurate.
