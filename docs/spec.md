> **STACK OVERRIDE:** Ignore the Cloudflare/D1/R2 architecture in Section 3. The fixed stack is: React+Vite+Tailwind web on Firebase Hosting; Expo Android; Node+Express+Mongoose API on Render; MongoDB Atlas; Brevo email. See .agent/rules/antigravity-rules.md.

RaithuPalaDairy — Enhanced Project
Specification
Version 2.0 · Prepared 18 December 2026 · Builds on your original specification


1. What Changed and Why
Your original specification is already detailed on business rules. This version keeps every
rule you wrote and adds what a developer needs to actually build it: a recommended
architecture, a data model, clear handling of ambiguous rules, missing flows, security, and
a phased delivery plan.

Highlights of the enhancements

 1. Always-awake free-tier architecture, because your requirement of no cold starts
    rules out some popular free hosts.
 2. A ledger-based money model so bills, partial payments, advances, and regenerated
    bills always agree.
 3. Rules clarified where the original could be read two ways (milk price timing, advance
    handling, attendance timing, bill eligibility).
 4. Missing flows added: admin bootstrap, forgotten-password recovery, worker
    password rules, rural-network resilience, backups.
 5. Telugu and English language support, suited to your customers and workers.
 6. Permission matrix, acceptance criteria, and a roadmap so you can build and test in
    phases.


2. Product Summary
RaithuPalaDairy is a dairy business management system delivered as a responsive
website and an Android app, sharing one backend, one database, and one set of
accounts. It manages customers, milk deliveries, bills, payments, workers, grazing
attendance, buffaloes, calves, farmers, and farmer milk supply.

Roles: Admin, Customer, Delivery person, Grazing worker, Farmer, Buffalo worker.

Core principles

 • One source of truth: the server. Web and Android are only clients.
 • Every permission is enforced on the server, never only in the interface.


                                                                                          1 / 23
 • History stays accurate: past prices, wages, and bills do not change unless the admin
    deliberately regenerates them.
 • Simple for non-technical users, with large buttons, few steps, and Telugu labels.


3. Recommended Architecture

3.1 The “no sleeping backend” problem
Many free hosts put idle servers to sleep, causing a wait of 30 seconds or more on the
first request. Avoid those for the API. Two approaches avoid it:


 Option                 Idea                    Pros                   Cautions

 A. Serverless on       No server to sleep;     Fast, generous free    SQLite-style
 Cloudflare (Workers    code runs on            tier, scheduled jobs   database (D1); size
 + D1 database + R2     demand at the           built in, one vendor   and request limits
 file storage + Cron    edge                                           apply
 Triggers)

 B. Vercel (Next.js     Website and API in      Familiar stack,        Free databases may
 API routes) +          one project;            strong relational      scale to zero or
 managed Postgres       Postgres for data       features               pause after
 (Neon or Supabase)                                                    inactivity, so test
                                                                       wake time. Cron on
                                                                       the free tier is
                                                                       limited


Recommendation: Option A for the lowest wake-up risk, or Option B if you prefer
Postgres. Whichever you choose, verify current free-plan limits before committing, as
these change often. Add a free uptime pinger (for example a scheduled health check)
only as a safety net, not as the main solution.


3.2 Suggested stack

 Layer                  Suggestion                          Notes

 Website                React (Vite) or Next.js, Tailwind   Responsive, installable as a PWA
                        CSS




                                                                                               2 / 23
 Layer                 Suggestion                         Notes

 Android app           React Native (Expo) reusing        One team, shared types and
                       TypeScript logic, or Flutter       validation with the web

 Backend API           TypeScript, Hono or Express-       Same schemas used by web and
                       style REST, with Zod validation    app

 Database              D1 (SQLite) or Postgres            Use integer money and quantity
                                                          (see 5.1)

 File storage          Cloudflare R2, Supabase            For grazing photos; compress
                       Storage, or Cloudinary             before upload

 Email                 Resend or Brevo free tier          Check daily and monthly limits

 PDF                   Server-side generation (pdf-lib    Needs Unicode font for ₹ and
                       or a PDF library compatible with   Telugu
                       your host)

 Push notifications    Firebase Cloud Messaging           Optional, in addition to in-app
 (Android)             (free)                             notifications

 Scheduling            Cron triggers                      Attendance close-out, email
                                                          retries



3.3 Folder structure

 raithupaladairy/
 ├── apps/
 │   ├── web/              # Website (React / Next.js)
 │   ├── android/          # Android app (Expo / Flutter)
 │   └── api/              # Backend (REST API, jobs)
 ├── packages/
 │   ├── shared/           # Types, validation schemas, constants, money/litre
 helpers
 │   └── ui-tokens/        # Colours, fonts, spacing shared by web and app
 ├── docs/                 # Specification, API docs, user guides, ER diagram
 ├── infra/                # Deployment config, environment templates, CI
 workflows
 ├── scripts/              # Seed admin, backups, migrations
 └── README.md




                                                                                            3 / 23
4. Roles and Permission Matrix
R = read, C = create, U = update, D = delete, — = no access.


Area                 Admin                        Customer               Delivery   Grazing        Farmer
                                                                                    worker

Own profile          R/U                          R, add email, change   R          R              R
                                                  password (after
                                                  verified email)

Customer list        R/C/U                        —                      R (basic   —              —
                                                                         details)

Customer milk        R/C/U/D, any past date or    R own                  C for      —              —
entries              today                                               today
                                                                         only, R

Customer bills       R, generate, regenerate,     R own, PDF             R (read-   —              —
                     PDF                          download               only)

Customer             R/C/U/D, receipt             R own, receipt view    R (read-   —              —
payments             download                     only                   only)

Milk price           R/U                          —                      —          —              —

Delivery person      R/C/U/D                      —                      R own      —              —
payments

Grazing photos       R, delete wrong photo        —                      —          C own          —
                                                                                    (camera
                                                                                    only), R own

Grazing              R, set wage, record          —                      —          R own          —
attendance and       payments
salary

Farmer supply        R/C/U/D                      —                      —          —              R own
entries

Farmer payments      R/C/U/D                      —                      —          —              R own

Buffaloes, calves,   R/C/U                        —                      —          —              —
production

Workers and          R/C/U,                       —                      —          —              —
farmers              activate/deactivate, reset
                     password

Notifications        R own                        R own                  R own      R own          R own


Server rule: every endpoint checks the caller’s role and, for non-admins, that the record
belongs to them (or, for delivery persons, is a permitted read).



                                                                                                           4 / 23
Buffalo worker (see Section 7A): can read the active buffalo list and add today’s morning
or evening milk production. No access to customers, bills, payments or other workers.


5. Data and Calculation Rules (Clarified)

5.1 Storage conventions
 • Money is stored as whole paise (integer) and displayed in ₹ with Indian digit grouping
    (for example ₹1,25,000.50). This avoids rounding errors.
 • Milk quantity is stored as whole millilitres (¼ L = 250, ½ L = 500, 1½ L = 1500).
    Combining quantities is simple addition.
 • Dates and times are stored in UTC and shown in IST. “Today” and “session” are always
    decided by the server’s IST clock, never the device clock.
 • Phone numbers are normalised (for example, store +91XXXXXXXXXX) before the
    uniqueness check so “98765 43210” and “9876543210” cannot become two accounts.


5.2 Session definition
Define the cut-off once and keep it in configuration, for example Morning = 00:00–11:59
IST and Evening = 12:00–23:59 IST. A delivery person adding a “today” entry may choose
either session, as in your original rules, but the entry date always uses the IST date.


5.3 Milk price (clarification)
Your original text says the admin updates the price after a month ends and it applies to
the current month. Implement it as:

 • A price table with one row per month: month , price_per_litre , set_by , set_at .
 • Changing the price edits the current month’s row. Past months are never touched.
 • A new month with no row inherits the previous month’s price until the admin changes
    it.
 • A bill stores a snapshot of the price used, so later price changes never alter an issued
    bill unless it is regenerated.

Please confirm: should changing the price mid-month apply to the whole month or only
from that day? The recommended and simplest approach is the whole month.




                                                                                           5 / 23
5.4 Ledger model for bills, payments, and advances
Instead of juggling “previous balance” and “advance” fields, keep an append-only
customer ledger of charges and credits:

 • A charge is created per monthly bill (milk charges).
 • A credit is created per payment.
 • Balance = total charges − total credits. Positive = amount due. Negative = advance.
Bill calculation (matches your formula):

 Milk charges   = Total litres × Price per litre
 Previous due   = Unpaid balance carried from earlier months (if positive)
 Advance applied= Advance carried from earlier months (if negative balance)
 Final amount   = Milk charges + Previous due − Advance applied


Rules:

 • Overpayment automatically becomes an advance, which reduces the next bill and
    carries forward until used.
 • A late payment reduces the current outstanding balance, so it appears on the next
    generated bill.
 • Regenerating a bill replaces only that month’s charge. All recorded payments stay
    and are re-applied. If the new bill is lower than what was already paid, the difference
    becomes an advance.
 • A regenerated bill for an earlier month can change later months. To keep it safe, show
    the admin a warning: “Later bills may be affected. Regenerate them too?”
 • Payment status per month: Unpaid (nothing received), Partially paid, Paid (balance ≤
    0).


5.5 Bill eligibility (clarification)
For “Generate Bills for all eligible customers”, define eligible as: active customers who
have at least one milk entry in the month, or a non-zero carried balance or advance.
Show a preview (count and list) before confirming. Generation is idempotent: running it
twice does not create duplicates, and existing bills are skipped unless regenerated.


5.6 Duplicate protection
Database unique constraints, not only interface checks:




                                                                                              6 / 23
 • Customer milk entry: unique (customer, date, session).
 • Farmer supply entry: unique (farmer, date, session).
 • Buffalo production: unique (buffalo, date, session).
 • Grazing photo: unique (worker, date, stage).
 • Phone number: unique across all users.

5.7 Deletion and history (as you specified)
 • Deleted milk entries are permanently removed with no trace, as requested.
 • Existing entries show added by / edited by and the time.
 • Suggestion (optional): payments and bills are financial records. Consider keeping a
    lightweight, admin-only change log for payments, because disputes usually involve
    money. You can skip this to follow your rule exactly.


6. Website Pages and Authentication

6.1 Landing page
Business introduction, a short “how it works”, contact details, and Register and Login
buttons. Add a language toggle (English / తెలుగు).


6.2 Registration
Name, phone, and password. Automatic Customer role, no admin approval, no phone OTP.
Email is optional and added later.

Additions:

 • Password: minimum 8 characters, with a strength hint.
 • Rate limit registrations per IP to reduce fake accounts, since there is no OTP.
    Optionally add a free bot check such as Cloudflare Turnstile.
 • Admin receives a dashboard notification and an email.

6.3 Login and sessions
 • Phone and password, one login page for all roles, redirecting to the role’s dashboard.
 • Deactivated users are blocked at login and existing sessions stop working at the next
    request.




                                                                                            7 / 23
 • Short-lived access tokens with refresh tokens. The Android app stores the token in
    secure storage.
 • Brute-force protection: limit repeated failed logins per phone and per IP, with a
    temporary lock.
 • Passwords hashed with a modern algorithm (Argon2id or bcrypt).

6.4 First admin and recovery (missing in the original)
 • The first admin is created by a seed script using environment variables, not through
    public registration.
 • Support at least one additional admin account for safety.
 • Admin password recovery: via verified admin email OTP, or via the seed script as a last
    resort.


6.5 Forgotten passwords

 Role                                Recovery

 Customer with verified email        Email OTP reset (recommended addition, saves
                                     admin time)

 Customer without verified email     Admin sets a new password

 Worker, delivery, grazing, farmer   Admin resets only

 Admin                               Verified email OTP, otherwise seed script


When an admin sets a password, show it once and require the user to change it on first
login where practical.


6.6 Email verification for customers
Add email, receive a 6-digit OTP (valid 10 minutes, limited attempts, limited resends),
confirm, then password change is unlocked, as in your rules. Also block an email already
used by another account.




                                                                                           8 / 23
7. Admin Dashboard
The admin dashboard has five sections: Overview, People, Buffalo, Global and Profile,
plus a notification bell at the top. Everything about a person (customer, farmer or worker)
is done from People, on that person’s own page, for a month the admin selects.


7.1 Overview
 • Milk Entries card: total milk for the day, expandable to counts by quantity (¼, ½, ¾, 1 L
    and others) and by session.
 • Payments card: received this month and still to be received.
 • Bills card: paid and pending counts.
 • Revenue: total received from customers in the current month.
 • Counts: customers, workers and active buffaloes (sold or deceased are excluded).
 • Needs attention: customers with a high balance, and grazing workers marked absent
    today.
 • A month selector on the cards. Generating bills lives in Global (7.4).

7.2 People
People has five tabs: Customers, Delivery, Grazing, Farmers and Buffalo. Each tab shows
a searchable list with an Add button. Selecting a person opens that person’s page.

List and account actions (same for every tab)


 Action              How it works

 Add                 Workers, farmers and buffalo workers: admin only,
                     from the tab’s Add button. Customers register
                     themselves, and the admin can also add a
                     customer. Form: name, phone, password, plus daily
                     wage (grazing) or monthly salary (buffalo worker)

 Search and filter   Search by name or phone. Filter by Active,
                     Deactivated or All. Default is Active

 Edit                Admin changes name and phone. Phone must stay
                     unique across all accounts. A worker’s department
                     cannot change after creation




                                                                                          9 / 23
 Action            How it works

 Deactivate        Confirmation with optional reason. Login stops at
                   once, open sessions end, and the person is hidden
                   from pickers and bulk bill generation. All history
                   stays visible. Warns if money is owed

 Reactivate        Restores login and pickers. Nothing is lost

 Reset password    Admin types a new password or generates one,
                   shown once. All sessions are signed out and a
                   change is requested at next login

 Delete            Not offered. Accounts are only deactivated, so
                   history keeps its owner



Person page: the common layout

 1. Header: name, phone, Active or Deactivated chip, and a menu with Edit, Reset
    password, Deactivate or Reactivate.
 2. Month selector: defaults to the current month, with previous and next arrows and a
    picker for any earlier month.
 3. Summary cards for the selected month (varies by type, see below).
 4. Records table for that month, with an Action column (edit, delete) where the admin
    may change records.
 5. Action buttons at the top of the records, so the admin can add the day’s record or a
    payment without leaving the page.

Customer page


 Part             Content

 Summary cards    Milk consumed (L), bill amount, paid, balance or
                  advance, payment status chip (Unpaid, Partially
                  paid, Paid)

 Records          Day-wise milk entries (date, session, quantity,
                  amount) with Edit and Delete. The month’s bill.
                  Payments list with a receipt download on each




                                                                                           10 / 23
 Part             Content

 Buttons          Add Milk, Generate Bill (becomes Regenerate Bill
                  once a bill exists), Add Payment, Download Bill,
                  Download Receipt


 • Add Milk: choose session, build the quantity from buttons (¼, ½, ¾, 1, 2 L add
   together, so 1 L + ½ L = 1½ L), then pick one or more days on a calendar. Days that
   already have an entry for that session are shown as taken, and future days are
   disabled. Submit saves every selected day in one transaction. Cancel discards.
 • Generate Bill: uses the selected month, the price for that month and any carried
   balance or advance. Regenerating keeps all recorded payments.
 • Add Payment: amount, date, method and reference. It is available only after that
   month’s bill exists; before that the button explains “Generate the bill first”. Several
   partial payments are allowed, and an overpayment becomes an advance. Each
   payment can be edited or deleted. A receipt is emailed if the customer has an email.

Farmer page


 Part             Content

 Summary cards    Milk supplied this month (L), amount earned,
                  amount paid, remaining

 Records          Daily supply table: date, session, quantity,
                  thermometer, lactometer, price per litre, amount,
                  with Edit and Delete. Payments list

 Buttons          Add Milk Supply, Add Payment


 • Add Milk Supply: date (today or past), session, quantity, thermometer reading,
   lactometer reading and price per litre for that entry. One entry per session per day.
   The amount is quantity × price. The farmer is notified.
 • Add Payment: amount, date, method, reference. Partial payments are allowed. The
   page updates paid and remaining at once.




                                                                                             11 / 23
Grazing worker page


 Part             Content

 Summary cards    Present days, current daily wage, salary earned,
                  paid, remaining

 Records          Month calendar of Present and Absent days.
                  Selecting a day shows its four photos. Payments
                  list

 Buttons          Add Payment, Change Wage (applies from the
                  next day, earlier days keep their wage), Delete
                  Photo (to let the worker resubmit a wrong one)


Attendance is set by the photo stages and cannot be edited by the admin.

Delivery person page


 Part             Content

 Summary cards    Entries added this month, amount received this
                  month

 Records          Milk entries the person added (date, customer,
                  session, quantity). Payments list

 Buttons          Add Payment (amount, date, method), with Edit
                  and Delete on each payment



Buffalo worker page


 Part             Content

 Summary cards    Production entries added, monthly salary, paid,
                  remaining

 Records          Production entries the person added (date, buffalo,
                  session, quantity). Payments list

 Buttons          Add Payment, Edit Salary (applies from next
                  month)




                                                                           12 / 23
Payments for workers and farmers

Every payment records amount, date, method and, optionally, a reference. The admin can
edit or delete a wrong payment. The worker or farmer gets a dashboard notification when
a payment is recorded.

People rules

 • A phone number is unique across customers and all workers.
 • Only the admin resets worker and farmer passwords.
 • The admin cannot deactivate their own account or the last remaining admin.
 • Every create, edit, deactivate, reactivate and password reset shows who did it and
    when on the person’s page.
 • A buffalo worker can only view the active buffalo list and add today’s production. The
    admin can still edit and delete any production entry.

  Open question: is the buffalo worker paid a fixed monthly salary, or a daily wage with
  attendance? The fixed monthly salary is assumed above.


7.3 Buffalo
 • Active list: name, breed, status (Dry, Milk-giving, Pregnant), delivery date, days since
    delivery, seller’s reported milk against actual average.
 • Add or edit a buffalo: name, breed, seller-reported initial milk, delivery date, status.
 • Daily production: morning and evening quantities per buffalo, for today or past dates.
    The daily total is calculated. Monthly history per buffalo.
 • Calves: one current calf, with name, date of birth and sex. Mark it grown to move it
    into the mother’s history, then add a new calf. A grown female can be added to the
    main list with name, date of birth and mother carried over.
 • Sold or deceased: optional date and reason. The buffalo moves to a separate history
    view and leaves the active count.


7.4 Global
Global holds actions and settings that apply to the whole business, not to one person.

 • Generate Bills: choose a month, review the preview of eligible customers (active
    customers with entries or a carried balance or advance), then confirm. It skips
    existing bills and never creates duplicates. Deactivated customers are excluded.




                                                                                              13 / 23
 • Milk price: the one customer milk price. Changing it affects the current month only,
   and past months keep their price.
 • Session timings: the morning and evening cut-off hours, in IST.
 • Notifications: the full list with unread filter and mark all as read.
 • Export and backup: download customers, entries, bills and payments as CSV or Excel,
   and see the last backup time.

  Assumption: Global was not defined in your request. I used it for bulk bill generation,
  milk price, session timings, notifications and exports. Tell me if you want something
  different there.


7.5 Profile
 • The admin’s name and phone, with email add and OTP verification.
 • Password change.
 • Language (English or Telugu).
 • Sign out.


8. Customer Milk Entries — Delivery Person Flow
 • Search and select a customer, choose session, choose quantity, submit. The date is
   fixed to today by the server.
 • A duplicate shows a friendly message: “Morning milk is already recorded for this
   customer today.”
 • Rural network resilience (recommended): if the connection drops, queue the entry
   on the phone and sync later. The server still applies the duplicate rule and rejects any
   entry whose date is no longer today. Show “Pending sync” clearly.
 • The admin is notified for each delivery entry. To avoid a flood, group these on the
   admin side (for example “12 entries added by Ravi today”) while keeping individual
   entries visible.




                                                                                            14 / 23
9. Bills and PDFs

9.1 Bill content
As in your specification: customer details, month, day-wise sessions, quantities, price per
litre, amounts, total litres, milk charges, previous balance, advance deduction, final
amount.


9.2 PDF
 • Header: RaithuPalaDairy name and your two-sentence business overview.
 • Customer name, phone, billing month, itemised table, totals.
 • File name: CustomerName-December-2026.pdf (remove characters not allowed in file
    names).
 • Use a font that supports ₹ and Telugu names.
 • Both admin and customer can download.

9.3 Emails
Bill emailed on generation and regeneration if the customer has an email. Receipt emailed
when a payment is recorded. Failed emails go to a retry queue (a few attempts), and the
admin can see a “failed email” count. Remember free email limits: if a month-end bulk run
could exceed the daily limit, send in batches across hours.


9.4 Receipt
Shows total paid until now, remaining balance, and advance if any. Admin downloads from
the customer’s payment section. The customer may view it on screen only. Include a clear
receipt number and date.


10. Workers

10.1 Management
Departments: Delivery, Grazing, Farmers, Buffalo. Admin adds (name, phone, type,
password), edits, deactivates, reactivates, and resets passwords. A worker’s type should
not change after creation, to protect history. If someone changes jobs, create a new
account instead.




                                                                                         15 / 23
10.2 Delivery person
Sees all customers, adds today’s entries, views bills, balances, and payment status read-
only. Admin records the money the delivery person received (amount, date, method),
editable by admin. The delivery person views these month by month.


10.3 Grazing worker
Stages: Before starting → Before lunch → After lunch → After returning. Each unlocks
after the previous, resets daily.

Capture

 • In the Android app use the native camera only (no gallery picker).
 • On the web use the browser camera ( getUserMedia ) with front/rear switch and a
    preview before submitting.
 • The server records the upload time, not the phone. Reject uploads for a stage that is
    locked, already filled, or from a past day.
 • Compress images on-device to save free storage (for example to about 150–300 KB
    each).
 • Optionally store the location when the worker allows it, shown only to the admin. Be
    honest in the interface that this is a deterrent, not proof.

Correction: the admin deletes the wrong photo, the stage reopens for that day, and later
photos remain.

Attendance is calculated automatically: Present = all four stages, Absent = otherwise.
Evaluate it with a scheduled job just after midnight IST (for the previous day) and also
lazily when someone views a day, so results are correct even if the job is delayed. The
admin gets a notification for each absence. It cannot be edited manually, as you specified.

  Open question: if a photo is deleted for correction after a day closed as Absent and
  the worker then resubmits it, the day should be re-evaluated to Present.
  Recommended: yes, re-evaluate automatically.

Salary

 • Wage history table: worker, daily_wage, effective_from . A new wage takes effect
    from the next day.
 • Monthly salary = sum over present days of the wage effective on that day.
 • Partial payments (amount, date, method), editable by admin. Show total, paid,
    remaining.


                                                                                            16 / 23
Storage planning: about 4 photos per day × 30 days ≈ 120 photos per worker per month.
Decide a retention rule, for example keep 12 months and then delete old photos, so free
storage is not exhausted.


10.4 Farmer
 • Admin adds supply entries per session: quantity, thermometer, lactometer, price per
   litre (can vary per entry). One entry per session per day, either session optional.
 • Amount per entry = quantity × price. Monthly amount = sum of entries.
 • Admin records partial payments. Farmer sees supply history, total, received, and
   remaining, for all months.
 • Validate readings: thermometer and lactometer must be numbers in a sensible range
   (set limits in configuration), and quantity must be above zero.


11. Buffalo Management
 • Record: name, breed, seller-reported initial milk quantity, delivery date, status (Dry,
   Milk-giving, Pregnant; one at a time), current calf, grown-calf history.
 • Days since delivery is calculated, never stored.
 • Production: morning and evening per buffalo per date; daily total automatic; past
   dates allowed, future blocked; monthly history per buffalo.
 • Seller claim vs reality: show the average actual daily production beside the seller’s
   reported amount, with the difference, so you can see how accurate the seller was.
 • Calves: one current calf. Marking it grown moves it to history and allows a new
   current calf. A grown female can be promoted into the main Buffaloes list, carrying
   over name, date of birth, and mother link.
 • Sold or deceased: optional date and reason. The buffalo leaves the active list, moves
   to a history view, keeps all records, and is excluded from the active count.
 • Status history (suggested): keep dated status changes (for example became
   pregnant on a date) to support future reports.




                                                                                             17 / 23
12. Notifications

 Event                       Admin              Customer                  Worker /
                                                                          Farmer

 New customer registers      Dashboard +        —                         —
                             email

 Delivery person adds milk   Dashboard          Dashboard (milk           —
 entry                                          recorded)

 Grazing worker marked       Dashboard          —                         —
 absent

 Bill generated              —                  Dashboard (+ email if     —
                                                available)

 Bill regenerated            —                  Email if available        —

 Payment recorded for        —                  Dashboard + receipt       —
 customer                                       email

 Payment recorded for        —                  —                         Dashboard
 worker

 Farmer milk supply          —                  —                         Farmer
 recorded                                                                 dashboard


No customer notification when an entry is edited or deleted, as you specified. Add unread
counts, mark-as-read, and optional Android push notifications.


13. Design Guidelines
 • Palette (natural dairy feel): milk white #FAF8F3 , cream #F1E9D6 , pasture green
    #4F7942 , deep leaf #2F4F2F , earthy brown #8B5E3C , and a warm accent #E0A030 .
   Use red only for errors and unpaid status.
 • Typography: a clear sans-serif with Telugu support (for example Noto Sans Telugu).
 • Animation: short (150–250 ms) transitions for cards, dialogs, and page changes;
   respect the system’s “reduce motion” setting.
 • Usability: large tap targets, a bottom navigation bar on mobile and a sidebar on
   desktop, plus empty states (“No entries yet”) and loading skeletons.




                                                                                        18 / 23
 • Accessibility: sufficient contrast, labels on every input, and keyboard-friendly
   dialogs.
 • Language: English and Telugu, with all text stored in translation files from day one.


14. Security and Privacy
 • Server-side role and ownership checks on every request.
 • Input validation on the server with the same shared schemas as the client.
 • HTTPS only, secure and HTTP-only cookies for web, and secure storage on Android.
 • Rate limiting on login, registration, OTP, and password reset.
 • Photos in private storage, served through short-lived signed links, viewable only by
   the admin and the owning worker.
 • Customer data (names, phones, balances) visible only to permitted roles. Keep
   personal data out of logs.
 • Dependency updates and secrets kept in environment variables, never in the
   repository.
 • A short privacy note explaining what data is stored.


15. Reliability, Backups, and Free-Plan Limits
 • Backups: a scheduled export (for example weekly) of the database to a separate
   storage location, and a tested restore procedure. Free plans usually have little or no
   backup, so this is essential for financial data.
 • Data export: admin can export customers, entries, bills, and payments as CSV or
   Excel.
 • Limits to track: database size, row reads/writes per day, storage for photos,
   bandwidth, emails per day, and function execution time. Put these in a short “limits”
   page in docs/ , with a plan for what to do when approaching them.
 • Performance: index by (customer, date, session) and (customer, month); paginate
   long lists; cache rarely changing data such as the price.
 • Monitoring: free error tracking and an uptime check, with an alert to the admin’s
   email.
 • Time zone: run all scheduled jobs against IST.




                                                                                            19 / 23
16. Suggested Database Tables

 Table                   Key fields

 users                   id, name, phone (unique), email (nullable, verified
                         flag), password_hash, role, is_active, created_at

 milk_prices             month, price_paise, set_by, set_at

 customer_milk_entries   id, customer_id, date, session, quantity_ml,
                         created_by, created_at, updated_by, updated_at;
                         unique(customer, date, session)

 bills                   id, customer_id, month, price_snapshot, total_ml,
                         milk_charges, previous_due, advance_applied,
                         final_amount, generated_at, regenerated_at

 customer_payments       id, customer_id, bill_month, amount, paid_on,
                         method, reference, recorded_by

 customer_ledger         id, customer_id, type (charge/credit), amount,
                         ref_id, month

 worker_profiles         user_id, worker_type

 wages                   worker_id, daily_wage, effective_from

 grazing_photos          id, worker_id, date, stage (1–4), file_key,
                         uploaded_at; unique(worker, date, stage)

 attendance              worker_id, date, status, evaluated_at

 worker_payments         id, worker_id, amount, paid_on, method,
                         recorded_by, kind (salary/delivery)

 farmer_supply           id, farmer_id, date, session, quantity_ml,
                         thermometer, lactometer, price_paise, amount;
                         unique(farmer, date, session)

 farmer_payments         id, farmer_id, amount, paid_on, method,
                         recorded_by

 buffaloes               id, name, breed, seller_reported_ml, delivery_date,
                         status, state (active/sold/deceased), state_date,
                         state_reason, mother_id




                                                                               20 / 23
Table                      Key fields

 buffalo_production        id, buffalo_id, date, session, quantity_ml;
                           unique(buffalo, date, session)

 calves                    id, mother_id, name, dob, sex, is_grown, grown_on

 notifications             id, user_id, type, message, link, is_read, created_at

 email_queue               id, to, template, payload, status, attempts

 otp_codes                 id, user_id, purpose, code_hash, expires_at,
                           attempts




17. Phased Roadmap

Phase                  Scope                                 Result

0 — Setup              Repository, folder structure,         Empty app deployed, no cold-
                       hosting choice and limit check,       start confirmed
                       seed admin, CI

1 — Accounts           Registration, login, roles,           Everyone can sign in
                       customer management, admin
                       profile and milk price

2 — Milk and billing   Admin and delivery entries,           Core revenue loop works
                       calendar, bills, PDF, payments,
                       advance, receipts, customer
                       dashboard

3 — Notifications      In-app notifications, bill and        Communication complete
and email              receipt emails, OTP email
                       verification

4 — Workers            Delivery payments, grazing            Workforce complete
                       photos, attendance, wages,
                       salary, farmer supply and
                       payments

5 — Buffaloes          Buffaloes, production, calves,        Herd tracking
                       history




                                                                                            21 / 23
 Phase                  Scope                               Result

 6 — Android and        Android app, offline queue for      Release candidate
 polish                 delivery, push notifications,
                        Telugu, animations, accessibility

 7 — Hardening          Backups, load test with realistic   Go live
                        data, security review, user
                        training


Tip: build and test Phase 2 thoroughly with real sample months, because every money rule
depends on it.


18. Acceptance Criteria (Examples)
 1. Registering with an existing phone number (in any format) is rejected.
 2. A deactivated customer cannot log in, and a session already open stops working.
 3. A delivery person cannot add an entry for yesterday even by calling the API directly.
 4. Two simultaneous requests for the same customer, date, and session create only one
    entry.
 5. Adding 1 L + ½ L on five selected days creates five entries of 1500 ml each, or none if
    any conflicts.
 6. Deleting an entry updates the monthly total immediately and leaves no history of it.
 7. Generating bills twice for the same month creates no duplicates.
 8. Regenerating a bill keeps all recorded payments and adjusts the balance or advance
    correctly.
 9. A payment of ₹2,000 against a ₹1,500 balance leaves ₹500 advance, shown as a
    separate deduction on the next bill.
10. Changing the milk price next month does not change any earlier bill.
11. A worker’s wage change takes effect only from the following day, and earlier days
    keep the old wage.
12. A grazing worker cannot upload stage 3 before stage 2, and cannot upload from the
    gallery in the app.
13. A customer can view but not download a receipt, and can download a bill PDF named
    Name-Month-Year.pdf .
14. A farmer cannot see another farmer’s data under any request.




                                                                                              22 / 23
15. The API responds on the first request after a long idle period without a long wait.


19. Questions to Settle Before Building
 1. Hosting: Option A or B? (Section 3.1)
 2. Does a mid-month price change apply to the whole month or from that day? (Section
    5.3)
 3. Which exact hours define morning and evening? (Section 5.2)
 4. How many months of grazing photos should be kept? (Section 10.3)
 5. Should payments keep an admin-only change log despite the no-history rule for milk
    entries? (Section 5.7)
 6. Should the app support Telugu from the first release? (Section 13)
 7. Is more than one admin needed? (Section 6.4)
 8. Should the grazing capture optionally store location? (Section 10.3)


20. Final Note on Limits
A website cannot guarantee that a camera feed or photo is genuine on every device. The
app’s native camera, server-side timestamps, and optional location reduce misuse, and the
admin review process remains the final check. Availability and speed depend on the
services you choose, network conditions, and free-plan limits, so test with realistic data
before launch.




                                                                                          23 / 23
