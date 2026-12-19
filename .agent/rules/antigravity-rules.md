# RaithuPalaDairy — Project Rules for the Agent

Read this file before every task. Follow it exactly.

## Project
A dairy management system: a React website and a React Native (Expo) Android app sharing one Express + MongoDB backend. Roles: Admin, Customer, Delivery person, Grazing worker, Farmer, Buffalo worker. Full requirements are in `docs/spec.md`. The design references are in `docs/design/` (Stitch HTML exports and the design-system file).

## Fixed stack (never replace)
- Web: React, Vite, TypeScript, Tailwind CSS, PWA. Hosting: Firebase Hosting.
- Android: React Native with Expo and TypeScript.
- Backend: Node.js, TypeScript, Express, Mongoose. Hosting: Render (free plan).
- Database: MongoDB Atlas (free cluster). Use transactions for multi-record writes.
- Email: Brevo transactional API with a retry queue (300 emails per day on the free plan).
- Photos: stored outside Render's disk (Cloudinary or Firebase Storage). Ask me which before the photo phase.
- Monorepo folders: apps/web, apps/android, apps/api, packages/shared, packages/ui-tokens, docs, infra, scripts.

## Design rules
- The Stitch HTML files in `docs/design/` are the single source of truth. Keep their Tailwind classes, structure, icons and layout. Do not restyle or simplify.
- Use only the tokens in `packages/ui-tokens`. No hard-coded colors, sizes or fonts elsewhere.
- Match every screen to its reference. After building, open it in the browser, compare with the reference, and fix differences.
- If a screen has no reference, extend the closest existing components in the same style.

## Business rules (summary; the spec has the details)
- Money is stored as integer paise. Milk is stored as integer millilitres. Times are stored in UTC and shown in IST. Phones are stored as +91XXXXXXXXXX.
- One milk entry per customer, date and session. Same for farmer supply, buffalo production and grazing photo stage (unique indexes).
- Delivery persons and buffalo workers add today's entries only and cannot edit or delete.
- Bills use an append-only customer ledger. Regenerating a bill keeps all payments. Overpayment becomes an advance.
- Grazing attendance is automatic: Present only with all four photos. Wage changes apply from the next day.
- Deactivated users cannot log in and their sessions stop working. Accounts are never deleted.
- Receipts are view-only for customers. Customers cannot change their name or phone.

## Security
- Check role and ownership on the server for every endpoint.
- Validate input with shared Zod schemas.
- Hash passwords with Argon2id or bcrypt. Rate-limit login, registration, OTP and reset.
- Never commit secrets. Use environment variables and keep `.env.example` updated.

## How to work
1. Plan first. Write the plan as an artifact and wait for my approval before large changes.
2. Work in small tasks, one feature at a time. Do not change files outside the task.
3. Write complete code. No placeholders such as "rest of code here".
4. Add tests for money, bill, ledger, attendance and wage logic, and run them.
5. Run the app and test it before saying a task is done. Show the commands you ran and the results.
6. Never run destructive commands (deleting folders, dropping databases, force pushing) without asking.
7. Commit after each finished task with a clear message.
8. At the end of each task, list: what changed, how to test it, and anything left undone.
9. If something is unclear, ask me instead of guessing.
