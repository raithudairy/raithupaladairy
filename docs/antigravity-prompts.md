# RaithuPalaDairy — Prompts for Antigravity

Paste one prompt at a time, in order. Review the agent's plan before it writes code. Start a new conversation for each phase.

---

## Prompt 0: Set up the project

```text
Read .agent/rules (or antigravity-rules.md), docs/spec.md and the files in docs/design/.
Task: Phase 0 only. Do not build features yet.
1. Create the monorepo structure: apps/web, apps/android, apps/api, packages/shared, packages/ui-tokens, docs, infra, scripts.
2. Read the Stitch HTML files and the design-system file. Extract the design tokens (colors, fonts, spacing, radius, shadows, button, chip, card, table, input styles, status colors) into packages/ui-tokens as tokens.json and src/tokens.ts, plus design-tokens.md. Copy values exactly from the Tailwind configs.
3. Create a screen inventory table in docs/screen-inventory.md: screen, role, reference file, mobile or desktop, status. List any feature in the spec that has no reference screen.
4. In apps/api create an Express + TypeScript + Mongoose server with a /health endpoint, environment loading, CORS, error handling and a .env.example. Do not add features yet.
5. In apps/web create a Vite + React + TypeScript + Tailwind app that loads the design tokens and shows a health-check page calling the API.
6. Write the MongoDB collections with fields and unique indexes in docs/data-model.md, and the API list with allowed roles in docs/api.md.
7. Write docs/setup.md with step-by-step instructions for MongoDB Atlas, Render, and Firebase Hosting, and the environment variables for each.
First show me a plan as an artifact. Wait for my approval.
```

## Prompt 1: Accounts and People

```text
Phase 1. Build in apps/api and apps/web:
- Customer registration (name, phone, password), single login for all roles, JWT access and refresh tokens, role-based route guards, deactivation blocking login and sessions.
- Seed script for the first admin.
- Admin People section: tabs Customers, Delivery, Grazing, Farmers, Buffalo; search; Active/Deactivated/All filter; add, edit, deactivate, reactivate, reset password; no deletion.
- Milk price (one price per month, current month only).
- Screens must match the reference HTML files for Landing, Registration, Login, Admin People (desktop and mobile).
Plan first, then build. Write tests for auth and permissions. Open the app in the browser and compare each screen with its reference.
```

## Prompt 2: Milk, bills, payments

```text
Phase 2. Build:
- Admin Add Milk (quantity builder, multi-day calendar, taken days disabled, one transaction), edit and delete entries.
- Customer ledger, bill generation (single and all eligible customers), regenerate keeping payments, bill PDF named CustomerName-Month-Year.pdf.
- Payments (partial, edit, delete, advance), receipts (admin download, customer view only).
- Customer dashboard: Overview, Milk, Bills, Payments, Profile.
- Admin customer detail page with month selector and buttons Add Milk, Generate Bill, Add Payment.
Write unit tests for bill, ledger, advance and regeneration logic first, run them, then build the screens. Compare each screen with its reference HTML.
```

## Prompt 3: Notifications, email, OTP

```text
Phase 3. Build the notifications collection and bell for every role, the Brevo email queue with retries and daily-limit batching, bill and receipt emails with PDF attachments, new-registration admin alert, email OTP verification and customer password change after verification.
```

## Prompt 4: Workers and farmers

```text
Phase 4. Build the Delivery dashboard (today-only entries, offline queue on mobile), Grazing worker flow (four photo stages, camera capture, attendance, wage history, salary), Farmer supply entries and payments, Buffalo worker entries and salary, and the matching admin detail pages. Ask me which photo storage to use before starting.
```

## Prompt 5: Buffaloes

```text
Phase 5. Build the Buffalo section: active list, sold or deceased history, production entries, seller-reported versus actual average, calves and grown-calf history, promotion of a grown female calf to the main list.
```

## Prompt 6: Android app

```text
Phase 6. Build the Expo Android app for all roles using the shared API, tokens and schemas. Match the mobile reference screens. Add camera-only capture for the grazing worker, offline queue for the delivery person, and Telugu translations.
```

## Prompt 7: Deploy and harden

```text
Phase 7. Prepare deployment: Render service settings or render.yaml, Firebase Hosting config, environment variables, a weekly mongodump backup script and GitHub Actions workflow, a keep-awake /health pinger guide, a security review of every endpoint's role checks, and a deployment checklist.
```

---

## Helper prompts

**Fix a bug**

```text
Bug: [describe what you did and what happened]. Error text: [paste]. Find the cause, explain it in two lines, fix it, add a test, and run the tests.
```

**Check a screen against the reference**

```text
Open [screen] in the browser. Compare it with docs/design/[reference file]. List every difference in layout, spacing, colors, typography and icons, then fix them.
```

**Stay inside the rules**

```text
Re-read .agent/rules and docs/spec.md. Check the last change against them and list anything that breaks a rule.
```
