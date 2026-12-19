# RaithuPalaDairy — API Endpoint Inventory

Base URL: `${API_BASE_URL}` (local default: `http://localhost:4000`).  
All responses use JSON (except PDF/CSV/Excel binary downloads). All requests are validated with shared Zod schemas (`packages/shared`), and **every non-public endpoint enforces JWT auth + `isActive` + `tokenVersion` + server-side role & ownership checks**.

**Role abbreviations:** `Public`, `Admin`, `Customer`, `Delivery`, `Grazing`, `Farmer`, `Buffalo` (buffalo worker).

> **Implemented in Phase 0:** Only `GET /health`. All other endpoints below are planned for Phases 1–7.

---

## 0. Health (Phase 0 — Implemented)

| Method | Path | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ status, service, timestamp, uptimeSeconds, environment, database: { status } }`. `database.status` is `unconfigured` when `MONGODB_URI` is empty/unset. |

---

## 1. Auth & Profile (Phase 1; OTP in Phase 3)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Customer self-signup (`name`, `phone`, `password`). Rate limited. Creates admin alert + email. |
| `POST` | `/auth/login` | Public | Single login for all roles. Rate limited + lockout. Blocks deactivated users. |
| `POST` | `/auth/refresh` | Authenticated (refresh cookie/token) | Checks `isActive` and `tokenVersion`. |
| `POST` | `/auth/logout` | Any authenticated | Revokes refresh token. |
| `POST` | `/auth/forgot-password/request` | Public | Sends email OTP for Customer/Admin with verified email only. Rate limited. |
| `POST` | `/auth/forgot-password/confirm` | Public | Verifies OTP and resets password. |
| `GET` | `/me` | Any authenticated | Own profile (no `passwordHash`). |
| `PATCH` | `/me` | Admin, Customer (lang only) | Admin edits name/phone/lang. Customers **cannot** change name or phone (lang only). |
| `POST` | `/me/email/request-otp` | Admin, Customer | Sends 6-digit OTP (10 min expiry). Rejects duplicate email. |
| `POST` | `/me/email/verify-otp` | Admin, Customer | Marks `emailVerified = true`. |
| `POST` | `/me/password` | Admin, Customer (verified email), or forced first-login change | Revokes old sessions except current. |

---

## 2. Admin People & Overview (Phase 1)

| Method | Path | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `GET` | `/admin/overview?month=YYYY-MM` | Admin | Daily milk breakdown, monthly payments/bills/revenue, counts, alerts. |
| `GET` | `/admin/people?role=...&status=active\|deactivated\|all&q=...` | Admin | Searchable paginated list across Customers, Delivery, Grazing, Farmers, Buffalo workers. |
| `POST` | `/admin/people` | Admin | Creates customer, worker, or farmer (with initial grazing wage or buffalo monthly salary). |
| `GET` | `/admin/people/:userId?month=YYYY-MM` | Admin | Full person detail summary & metadata. |
| `PATCH` | `/admin/people/:userId` | Admin | Edit name/phone (phone unique across all accounts; worker type immutable). |
| `POST` | `/admin/people/:userId/deactivate` | Admin | Optional reason; blocks self & last remaining admin; kills active sessions immediately. |
| `POST` | `/admin/people/:userId/reactivate` | Admin | Restores login & pickers. |
| `POST` | `/admin/people/:userId/reset-password` | Admin | Sets new password, revokes sessions, sets `mustChangePassword = true`. |

*(No `DELETE /admin/people/:userId` endpoint — accounts are never deleted.)*

---

## 3. Global Settings & Milk Price (Phase 1; Export in Phase 7)

| Method | Path | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `GET` | `/settings/milk-price?month=YYYY-MM` | Admin, Customer, Delivery | Returns price for requested month (inherits previous if unset). |
| `PUT` | `/settings/milk-price` | Admin | Updates **current month only**; applies to the **whole current month** (confirmed). |
| `GET` | `/admin/settings` | Admin | Returns IST session cut-off (default Evening starts `12:00 IST`) & farmer reading bounds. |
| `PATCH` | `/admin/settings` | Admin | Updates settings. |
| `GET` | `/admin/exports/:resource?format=csv\|xlsx` | Admin | Export customers, milk entries, bills, or payments. |
| `GET` | `/admin/audit-logs?entityType=...&entityId=...` | Admin | Read-only financial audit log for **payment & bill changes only** (confirmed). |

---

## 4. Customer Milk Entries (Phase 2)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `GET` | `/customers` | Admin, Delivery | Delivery receives basic list (active customers only) for entry picker. |
| `GET` | `/customers/:customerId/milk-entries?month=YYYY-MM` | Admin, Delivery, Customer (own) | Customer strictly own records only. |
| `POST` | `/customers/:customerId/milk-entries/bulk` | Admin | Multi-day calendar add inside **one MongoDB transaction**; past dates allowed, future blocked. |
| `POST` | `/delivery/milk-entries` | Delivery | **Today only** (server IST date). Unique `(customerId, date, session)`. Cannot edit/delete. |
| `PATCH` | `/milk-entries/:entryId` | Admin | Admin only. No customer notification. |
| `DELETE` | `/milk-entries/:entryId` | Admin | Permanent hard delete (**no audit/deletion trace** per spec §5.7). |

---

## 5. Bills, PDFs & Customer Payments (Phase 2)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `GET` | `/customers/:customerId/bills?month=YYYY-MM` | Admin, Delivery (read-only), Customer (own) | Customer strictly own bills. |
| `POST` | `/customers/:customerId/bills/generate` | Admin | Generates bill for month (transaction + ledger charge). Idempotent. |
| `POST` | `/customers/:customerId/bills/:month/regenerate` | Admin | Replaces month's charge, preserves all payments, writes `financial_audit_logs`, warns if later bills exist. |
| `GET` | `/admin/bills/preview?month=YYYY-MM` | Admin | Lists eligible active customers & skips existing bills. |
| `POST` | `/admin/bills/generate-bulk` | Admin | Generates bills for all eligible active customers (idempotent). |
| `GET` | `/bills/:billId/pdf` | Admin, Customer (own) | Streams `CustomerName-Month-Year.pdf` with ₹ and Telugu font support. |
| `GET` | `/customers/:customerId/payments?month=YYYY-MM` | Admin, Delivery (read-only), Customer (own) | Lists payments + ledger balance/advance summary. |
| `POST` | `/customers/:customerId/payments` | Admin | Requires bill for `billMonth` to exist. Updates ledger in transaction; logs in `financial_audit_logs`. |
| `PATCH` | `/customer-payments/:paymentId` | Admin | Updates payment + ledger adjustment in transaction; logs in `financial_audit_logs`. |
| `DELETE` | `/customer-payments/:paymentId` | Admin | Removes payment + ledger reversal in transaction; logs in `financial_audit_logs`. |
| `GET` | `/customer-payments/:paymentId/receipt` | Admin (JSON/download), Customer (own, view-only) | Returns receipt JSON/HTML. PDF/download option enabled **only for Admin**. |

---

## 6. Delivery Person Payments (Phase 4)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `GET` | `/workers/:workerId/payments?month=YYYY-MM` | Admin, owning worker | Own payments only for non-admins. |
| `POST` | `/admin/workers/:workerId/payments` | Admin | Creates `worker_payments` + notification + `financial_audit_logs`. |
| `PATCH` | `/admin/worker-payments/:paymentId` | Admin | Updates + `financial_audit_logs`. |
| `DELETE` | `/admin/worker-payments/:paymentId` | Admin | Deletes + `financial_audit_logs`. |

---

## 7. Grazing Worker: Photos, Attendance & Wages (Phase 4)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `GET` | `/grazing/:workerId/days/:date` | Admin, Grazing (own) | Returns 4 stages with short-lived signed URLs + attendance evaluation. |
| `GET` | `/grazing/:workerId/attendance?month=YYYY-MM` | Admin, Grazing (own) | Lazy evaluation per day + monthly salary summary. |
| `POST` | `/grazing/photos` | Grazing (own) | Server IST date/time only. Enforces stage order `1→2→3→4`, blocks past/duplicate uploads. Storage provider decided before Phase 4. |
| `DELETE` | `/admin/grazing/photos/:photoId` | Admin | Deletes wrong photo, reopens that stage, re-evaluates attendance. |
| `POST` | `/admin/grazing/:workerId/wages` | Admin | Sets new `dailyWagePaise` effective **next IST day**. |

---

## 8. Buffalo Worker Salary (Phase 4)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `POST` | `/admin/buffalo-workers/:workerId/salary` | Admin | Sets fixed **monthly salary** (confirmed) effective **next month**. |
| `GET` | `/buffalo-workers/:workerId/summary?month=YYYY-MM` | Admin, Buffalo (own) | Production entry count, monthly salary, paid, remaining. |

---

## 9. Farmers: Supply & Payments (Phase 4)

| Method | Path | Allowed Roles | Ownership & Notes |
| --- | --- | --- | --- |
| `GET` | `/farmers/:farmerId/supply?month=YYYY-MM` | Admin, Farmer (own) | Farmer strictly own records. |
| `POST` | `/admin/farmers/:farmerId/supply` | Admin | Unique `(farmerId, date, session)`. Validates thermometer/lactometer bounds. Notifies farmer. |
| `PATCH` | `/admin/farmer-supply/:supplyId` | Admin | Updates supply entry. |
| `DELETE` | `/admin/farmer-supply/:supplyId` | Admin | Deletes supply entry. |
| `GET` | `/farmers/:farmerId/payments?month=YYYY-MM` | Admin, Farmer (own) | Totals, paid, remaining. |
| `POST` | `/admin/farmers/:farmerId/payments` | Admin | Creates payment + notification + `financial_audit_logs`. |
| `PATCH` | `/admin/farmer-payments/:paymentId` | Admin | Updates + `financial_audit_logs`. |
| `DELETE` | `/admin/farmer-payments/:paymentId` | Admin | Deletes + `financial_audit_logs`. |

---

## 10. Buffaloes, Production & Calves (Phase 5)

| Method | Path | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `GET` | `/buffaloes?state=active\|sold\|deceased` | Admin, Buffalo (`active` only) | Buffalo workers only see active list. |
| `POST` | `/admin/buffaloes` | Admin | Add new buffalo. |
| `GET` | `/admin/buffaloes/:buffaloId?month=YYYY-MM` | Admin | Includes seller claim vs actual average & days since delivery. |
| `PATCH` | `/admin/buffaloes/:buffaloId` | Admin | Edit details/status (writes `buffalo_status_history`). |
| `POST` | `/admin/buffaloes/:buffaloId/state` | Admin | Mark `sold` or `deceased` (optional date + reason). |
| `POST` | `/buffaloes/:buffaloId/production` | Admin, Buffalo (today only) | Unique `(buffaloId, date, session)`. Buffalo workers cannot edit/delete. |
| `PATCH` | `/admin/buffalo-production/:entryId` | Admin | Edit past or today's entry. |
| `DELETE` | `/admin/buffalo-production/:entryId` | Admin | Delete entry. |
| `POST` | `/admin/buffaloes/:buffaloId/calves` | Admin | Add current calf (blocked if one is not grown). |
| `POST` | `/admin/calves/:calfId/mark-grown` | Admin | Moves calf to history. |
| `POST` | `/admin/calves/:calfId/promote` | Admin | Promotes grown **female** calf into `buffaloes` carrying `motherId`, `name`, `dob`. |

---

## 11. Notifications & Email Queue (Phase 3)

| Method | Path | Allowed Roles | Notes |
| --- | --- | --- | --- |
| `GET` | `/notifications?unreadOnly=true\|false` | Any authenticated | Own notifications only. |
| `PATCH` | `/notifications/:id/read` | Any authenticated | Own notification only. |
| `POST` | `/notifications/read-all` | Any authenticated | Marks all own notifications read. |
| `GET` | `/admin/email-queue/summary` | Admin | Counts pending/sent/failed Brevo emails. |
| `POST` | `/admin/email-queue/:id/retry` | Admin | Re-queues a failed email. |
