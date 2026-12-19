# RaithuPalaDairy — Screen Inventory

Inventory of all **35 Stitch HTML reference files** in `docs/design/` plus spec features and dialogs that have no reference screen.

> **Status key:** In Phase 0, no feature screens are implemented yet. All reference screens are marked `Not built (ref ready)`.

## Reference Screens (35 Total)

| # | Screen | Role | Reference File | Mobile / Desktop | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Landing Page | Public | `docs/design/landing_page/code.html` | Desktop | Not built (ref ready) |
| 2 | Login | All roles | `docs/design/login/code.html` | Mobile-framed (`min-h-[884px]`) | Not built (ref ready) |
| 3 | Customer Registration | Public (Customer signup) | `docs/design/customer_registration/code.html` | Mobile-framed (`min-h-[884px]`) | Not built (ref ready) |
| 4 | Admin Overview | Admin | `docs/design/admin_overview/code.html` | Desktop | Not built (ref ready) |
| 5 | Admin Overview (Mobile) | Admin | `docs/design/mobile_admin_overview/code.html` | Mobile | Not built (ref ready) |
| 6 | Admin People | Admin | `docs/design/admin_people/code.html` | Desktop | Not built (ref ready) |
| 7 | Admin People (Mobile) | Admin | `docs/design/mobile_admin_people/code.html` | Mobile | Not built (ref ready) |
| 8 | Admin Customer Detail | Admin | `docs/design/admin_customer_detail/code.html` | Desktop | Not built (ref ready) |
| 9 | Admin Delivery Person Detail | Admin | `docs/design/admin_delivery_person_detail/code.html` | Desktop | Not built (ref ready) |
| 10 | Admin Grazing Worker Detail | Admin | `docs/design/admin_grazing_worker_detail/code.html` | Desktop | Not built (ref ready) |
| 11 | Admin Farmer Detail | Admin | `docs/design/admin_farmer_detail/code.html` | Desktop | Not built (ref ready) |
| 12 | Admin Buffalo Worker Detail | Admin | `docs/design/admin_buffalo_worker_detail/code.html` | Desktop | Not built (ref ready) |
| 13 | Admin Buffalo List | Admin | `docs/design/admin_buffalo/code.html` | Desktop | Not built (ref ready) |
| 14 | Admin Buffalo List (Mobile) | Admin | `docs/design/mobile_admin_buffalo/code.html` | Mobile | Not built (ref ready) |
| 15 | Admin Buffalo Detail | Admin | `docs/design/admin_buffalo_detail/code.html` | Desktop | Not built (ref ready) |
| 16 | Admin Global | Admin | `docs/design/admin_global/code.html` | Desktop | Not built (ref ready) |
| 17 | Admin Global (Mobile) | Admin | `docs/design/mobile_admin_global/code.html` | Mobile | Not built (ref ready) |
| 18 | Admin Profile | Admin | `docs/design/admin_profile/code.html` | Desktop | Not built (ref ready) |
| 19 | Admin Profile (Mobile) | Admin | `docs/design/mobile_admin_profile/code.html` | Mobile | Not built (ref ready) |
| 20 | Customer Home | Customer | `docs/design/customer_home/code.html` | Desktop | Not built (ref ready) |
| 21 | Customer Home (Mobile) | Customer | `docs/design/mobile_customer_home/code.html` | Mobile | Not built (ref ready) |
| 22 | Customer Daily Milk | Customer | `docs/design/customer_daily_milk/code.html` | Desktop | Not built (ref ready) |
| 23 | Customer Daily Milk (Mobile) | Customer | `docs/design/mobile_customer_daily_milk/code.html` | Mobile | Not built (ref ready) |
| 24 | Customer Bills & Payments | Customer | `docs/design/customer_bills_payments/code.html` | Desktop | Not built (ref ready) |
| 25 | Customer Bills & Payments (Mobile) | Customer | `docs/design/mobile_customer_bills/code.html` | Mobile | Not built (ref ready) |
| 26 | Customer Profile | Customer | `docs/design/customer_profile/code.html` | Desktop | Not built (ref ready) |
| 27 | Customer Profile (Mobile) | Customer | `docs/design/mobile_customer_profile/code.html` | Mobile | Not built (ref ready) |
| 28 | Delivery Person Dashboard | Delivery person | `docs/design/delivery_person_dashboard/code.html` | Desktop | Not built (ref ready) |
| 29 | Delivery Person App (Mobile) | Delivery person | `docs/design/mobile_delivery_app/code.html` | Mobile | Not built (ref ready) |
| 30 | Grazing Worker Dashboard | Grazing worker | `docs/design/grazing_worker_dashboard/code.html` | Desktop | Not built (ref ready) |
| 31 | Grazing Worker App (Mobile) | Grazing worker | `docs/design/mobile_grazing_app/code.html` | Mobile | Not built (ref ready) |
| 32 | Farmer Supplier Dashboard | Farmer | `docs/design/farmer_supplier_dashboard/code.html` | Desktop | Not built (ref ready) |
| 33 | Farmer App (Mobile) | Farmer | `docs/design/mobile_farmer_app/code.html` | Mobile | Not built (ref ready) |
| 34 | Buffalo Worker Dashboard | Buffalo worker | `docs/design/buffalo_worker_dashboard/code.html` | Desktop | Not built (ref ready) |
| 35 | Buffalo Worker App (Mobile) | Buffalo worker | `docs/design/mobile_buffalo_worker_app/code.html` | Mobile | Not built (ref ready) |

---

## Dialogs & Interactive States Inside Larger HTML Files

Audit of the dialogs and states requested for verification across all 35 Stitch HTML files:

| Dialog / State | Exists in Reference HTML? | Where Found / Details |
| --- | --- | --- |
| **Add Worker dialog** | **Yes** | Embedded inside `docs/design/admin_people/code.html` (`id="addWorkerBackdrop"`, triggered by `openAddWorker`). |
| **Add Payment dialog** | **Yes** | Embedded inside `docs/design/admin_customer_detail/code.html` (`id="addPaymentBackdrop"`, titled **"Record Payment"**, triggered by `openAddPayment`). Not embedded in farmer/grazing/delivery/buffalo worker detail pages. |
| **Add Milk Supply dialog** | **Yes** | Embedded inside `docs/design/admin_farmer_detail/code.html` (`id="addSupplyBackdrop"`, titled **"Add Milk Supply"**, triggered by `openAddSupply`). |
| **Add Milk Entry dialog** (bonus note) | **Yes** | Embedded inside `docs/design/admin_customer_detail/code.html` (`id="addMilkBackdrop"`, titled **"Add Milk Entry"**, triggered by `openAddMilk`). |
| **Change Wage dialog** | **No** | Not present in `docs/design/admin_grazing_worker_detail/code.html` or any other HTML file (`admin_grazing_worker_detail` has 0 `<button>` elements). |
| **Edit Salary dialog** | **No** | Not present in `docs/design/admin_buffalo_worker_detail/code.html` or any other HTML file (`admin_buffalo_worker_detail` has 0 `<button>` elements). |
| **Grazing camera capture and photo preview** | **No** | Not present in `docs/design/grazing_worker_dashboard/code.html` or `docs/design/mobile_grazing_app/code.html`. Both render only 4 static uploaded sample images (`images/image_1.png`–`image_4.png`) with `Uploaded` badges — no `<video>`, `getUserMedia`, `<input type="file">`, `capture` attribute, camera preview/retake/confirm flow, or locked/pending stage cards. |

---

## Spec Features Without Reference Screens (Gap List)

1. **Mobile Admin Detail Screens (6 missing):** No mobile references exist for:
   - Admin Customer Detail
   - Admin Delivery Person Detail
   - Admin Grazing Worker Detail
   - Admin Farmer Detail
   - Admin Buffalo Worker Detail
   - Admin Buffalo Detail
2. **Desktop Auth & Mobile Landing Variants:**
   - `login` and `customer_registration` only have mobile-framed layouts (`min-h-[884px]`).
   - `landing_page` only has a desktop layout (`min-h-[1024px]`).
3. **Authentication & Recovery Flows (spec §6.5, §7.2):**
   - Forgotten password / email OTP reset flow screen.
   - Forced password change on first login after an admin password reset.
   - Reset Password modal (admin shows generated/new password once).
4. **People & Account Action Dialogs (spec §7.2):**
   - Edit Person (name / phone) dialog.
   - Deactivate confirmation (with optional reason + warning if money owed) and Reactivate confirmation dialog.
   - Audit line displaying created/edited/deactivated/reset-by metadata on each person page.
5. **Worker & Farmer Detail Dialogs (spec §7.2, §10.3–10.4):**
   - Change Wage dialog (grazing worker — applies from next day).
   - Edit Salary dialog (buffalo worker — applies from next month).
   - Add Payment / Edit Payment / Delete Payment dialogs on Delivery, Grazing, Farmer, and Buffalo Worker detail pages.
   - Delete Photo action on `admin_grazing_worker_detail`.
6. **Grazing Camera Capture & States (spec §10.3):**
   - Live browser camera (`getUserMedia`) and Android native camera-only capture UI, front/rear switch, preview/retake/confirm, optional location consent note.
   - Locked stage, unlocked-empty stage, and uploading/error states.
   - **`Absent` status pill chip** (currently only plain `text-error` text and a legend dot exist in Stitch HTML).
7. **Buffalo & Calf Dialogs (spec §7.3, §11):**
   - Add/Edit Buffalo modal, Edit/Delete daily production modal.
   - Mark calf as grown modal + Promote grown female calf to main Buffalo list modal.
   - Mark Buffalo as Sold or Deceased modal (optional date + reason).
8. **Customer Billing, Receipts & Audit (spec §5.4, §7.4, §9.4):**
   - View-only Receipt modal/screen for customers (download disabled for customers, enabled for admin).
   - Regenerate Bill warning dialog (*"Later bills may be affected. Regenerate them too?"*).
   - Admin-only Financial Audit Log viewer (for payment and bill changes; confirmed addition to Phase 0 spec).
   - Failed email queue count/retry view in Admin Global (spec §9.3).
   - Session cut-off hours editor in Admin Global (spec §7.4).
9. **Offline Queue, Notifications & Compliance (spec §8, §12, §14):**
   - Delivery Person offline queue / `"Pending sync"` indicator & sync error banner.
   - Notifications drawer/popover for non-admin roles (Customer, Delivery, Grazing, Farmer, Buffalo worker).
   - Customer Profile OTP verification & password-change states (currently only depicted on `admin_profile`).
   - Short Privacy Note page (spec §14).
10. **Missing Design-System Sticker Sheets:**
    - `docs/design/raithupaladairy_design_system.md` references `@components/button.html`, `@components/card.html`, `@components/chip.html`, and `@components/input-field.html`, which are not present in `docs/design/`.
