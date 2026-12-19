# RaithuPalaDairy — Setup & Deployment Guide

Step-by-step setup for **local development**, **MongoDB Atlas**, **Render**, and **Firebase Hosting**.

> **Security rule:** Never commit `.env` files or real credentials. Only `.env.example` templates are committed.

---

## 1. Local Development

```bash
# Install workspace dependencies from repo root
npm install

# Build shared packages first (ui-tokens + shared)
npm run build:tokens
npm run build:shared

# Copy env templates (do NOT commit .env files)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# Run API (http://localhost:4000) and Web (http://localhost:5173) in separate terminals
npm run dev -w apps/api
npm run dev -w apps/web
```

Verify `http://localhost:4000/health` returns JSON. If `MONGODB_URI` is left blank in Phase 0, the API still starts cleanly and reports `"database": { "status": "unconfigured" }`.

---

## 2. MongoDB Atlas (Free M0 Cluster)

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com/) and create a project named `RaithuPalaDairy`.
2. Create a new **M0 Free** cluster (recommended region closest to Render & Andhra Pradesh users, e.g., **Mumbai `ap-south-1`**).
   - *Note:* Atlas M0 clusters are replica sets, so Mongoose multi-document transactions (used in Phase 2+) work out of the box.
3. Under **Security → Database Access**, create a database user with a strong generated password and **Read and write to any database** (or scoped to `raithupaladairy`).
4. Under **Security → Network Access**, add your current IP for local dev, and add `0.0.0.0/0` (or Render's outbound static IPs on paid plans) so Render's free tier can connect.
5. Under **Deployment → Database → Connect → Drivers**, copy the `mongodb+srv://...` connection string, replace `<password>`, and append the database name:
   ```text
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/raithupaladairy?retryWrites=true&w=majority
   ```
6. Put that URI in `apps/api/.env` (local) and in Render environment variables (`MONGODB_URI`).

---

## 3. Render (API — Free Web Service)

1. Push the repository to GitHub and sign in at [dashboard.render.com](https://dashboard.render.com/).
2. Click **New → Web Service** and connect the `raithupaladairy` repository.
3. Configure the service:
   - **Name:** `raithupaladairy-api`
   - **Region:** Singapore (closest Render region to India)
   - **Branch:** `main`
   - **Root Directory:** *(leave blank — repo root, because of npm workspaces)*
   - **Runtime:** Node (`>=20`)
   - **Build Command:**
     ```bash
     npm ci && npm run build:tokens && npm run build:shared && npm run build:api
     ```
   - **Start Command:**
     ```bash
     npm run start -w apps/api
     ```
   - **Instance Type:** Free
   - **Health Check Path:** `/health`
4. Add the environment variables from Section 5 below under **Environment**.
5. Deploy and verify `https://<your-service>.onrender.com/health` returns `{ "status": "ok", ... "database": { "status": "connected" } }`.

> **Free-tier note:** Render free Web Services spin down after idle periods (~15 min), causing a cold start on the next request. In Phase 7, configure an external uptime pinger on `/health` as a safety net (per `docs/spec.md` §3.1) and document limits.

---

## 4. Firebase Hosting (Web — Free Spark Plan)

1. Create a project in [console.firebase.google.com](https://console.firebase.google.com/) named `raithupaladairy`.
2. Install the Firebase CLI and authenticate locally:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
3. Build the web app with the **production Render API URL**:
   ```bash
   # Set VITE_API_BASE_URL in apps/web/.env.production (gitignored) or inline:
   VITE_API_BASE_URL=https://<your-service>.onrender.com npm run build:web
   ```
4. Initialize Hosting at the repo root (`firebase init hosting`):
   - Select your `raithupaladairy` project.
   - **Public directory:** `apps/web/dist`
   - **Configure as a single-page app (rewrite all URLs to `/index.html`):** `Yes`
   - **Set up automatic builds with GitHub:** optional (configured in Phase 7).
   - **Do NOT overwrite `apps/web/dist/index.html`.**
5. Deploy:
   ```bash
   firebase deploy --only hosting
   ```
6. Copy the deployed Firebase Hosting URL (`https://<project-id>.web.app`) and add it to **`CORS_ORIGINS`** on Render!

---

## 5. Cross-Site Auth Cookies, Proxy & Security Notes (Phase 1)

Because the web app (**Firebase Hosting**, e.g. `https://<project>.web.app`) and the API (**Render**, e.g. `https://<service>.onrender.com`) are hosted on **different sites**, production auth behaves differently from `localhost`:

1. **Refresh cookie attributes:**
   - In `development` / `test`: `HttpOnly; SameSite=Lax; Path=/auth` (HTTP localhost).
   - In `production`: `HttpOnly; SameSite=None; Secure; Path=/auth`.
   - Credentialed CORS (`credentials: true`) is strictly restricted to exact origins listed in `CORS_ORIGINS`.
2. **Body `refreshToken` fallback & trade-offs:**
   - `/auth/refresh` and `/auth/logout` read the `rpd_refresh` cookie first, and fall back to `req.body.refreshToken`.
   - `/auth/login` and `/auth/register` also return `refreshToken` in the JSON response (required for Expo Android secure storage and browsers such as Safari/ITP or Brave that block third-party cookies even with `SameSite=None`).
   - **Trade-off:** An `HttpOnly` cookie cannot be read by JavaScript (stronger XSS protection), whereas a body refresh token stored by a web client (in `localStorage`/`sessionStorage`) is exposed if an XSS bug ever occurs. On web, our React app currently keeps only the short-lived `accessToken` in memory and relies on the `HttpOnly` cookie; if you need guaranteed support on strict third-party-cookie-blocking browsers on web, put both apps under the same registrable domain (e.g. `app.yourdomain.com` + `api.yourdomain.com` → same-site `SameSite=Lax`) or opt into the body fallback knowing the XSS trade-off.
3. **Reverse proxy (`trust proxy`):**
   - In `production`, Express enables `app.set('trust proxy', 1)` so `req.ip` reflects the real client IP forwarded by Render's single proxy hop. Both rate limiting (`express-rate-limit`) and `(phone + IP)` account lockout depend on this.
4. **Account lockout keyed on `(phone + IP)`:**
   - Failed logins are tracked in the `login_lockouts` collection keyed on `(phone, ip)`, so an attacker cannot lock out an admin account from another network.
   - Last-resort admin recovery remains:
     ```bash
     SEED_ADMIN_NAME="..." SEED_ADMIN_PHONE="..." SEED_ADMIN_PASSWORD="..." npm run seed:admin -w apps/api -- --reset-password
     ```
5. **Test database safety guard:**
   - API tests refuse to run unless `TEST_MONGODB_URI` uses `mongodb://` (never `mongodb+srv://` / Atlas), points to `localhost`/`127.0.0.1`/`::1`, and uses a database name ending with `_test`.

---

## 6. Brevo Transactional Email Setup (Phase 3)

1. Create a free account at [brevo.com](https://www.brevo.com/).
2. **Verify a sender:** Go to **Senders, Domains & Dedicated IPs → Senders → Add a sender**. Enter the sender name (`RaithuPalaDairy`) and your sender email address (for example `no-reply@yourdomain.com` or your business Gmail address), then click the verification link Brevo emails you.
   - *Tip:* If you own a domain, verify the domain with DKIM/DMARC records for much better inbox delivery.
3. **Create an API key:** Go to **SMTP & API → API Keys → Generate a new API key**. Name it `raithupaladairy-api`, copy the key once (it is shown only once), and store it in `BREVO_API_KEY` on Render (and optionally in local `apps/api/.env`). Never commit the key.
4. **Configure environment variables:**
   - `BREVO_API_KEY`: your Brevo v3 API key (leave empty in local `development` to log emails to the console instead of sending; OTP codes are printed only when `NODE_ENV=development`).
   - `EMAIL_FROM_NAME`: `RaithuPalaDairy`
   - `EMAIL_FROM_ADDRESS`: the exact sender email verified in step 2 (required in `production` when `BREVO_API_KEY` is set).
   - `EMAIL_DAILY_LIMIT`: default `280` (leaves a buffer below Brevo's free-plan limit).
5. **Free plan limits:** Brevo's free plan allows **300 emails/day** (with no monthly credit rollover; unused daily quota resets daily, and Brevo may apply a small footer/rate limit). Our in-process queue caps sends at `EMAIL_DAILY_LIMIT` (default `280`) and automatically carries overflow emails (for example from month-end bulk bill generation) to the next IST day (`00:00:05 IST`).

---

## 7. Environment Variables Reference

### `apps/api` (Local `.env` & Render Environment)

| Variable | Required | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` locally, `production` on Render |
| `PORT` | Yes | `4000` locally (Render injects `PORT` automatically) |
| `MONGODB_URI` | Yes (Phase 1+) | Atlas `mongodb+srv://...` URI (local: `mongodb://127.0.0.1:27017/raithupaladairy?replicaSet=rs0`). |
| `CORS_ORIGINS` | Yes | Comma-separated origins, e.g. `http://localhost:5173` locally; `https://<project-id>.web.app,https://<project-id>.firebaseapp.com` on Render |
| `JWT_ACCESS_SECRET` | Yes | Random secret `>= 32` chars in production. Different from refresh secret. |
| `JWT_REFRESH_SECRET` | Yes | Random secret `>= 32` chars in production. Different from access secret. |
| `JWT_ACCESS_TTL` | Optional | Default `15m` |
| `JWT_REFRESH_TTL` | Optional | Default `7d` |
| `BCRYPT_ROUNDS` | Optional | Default `12` |
| `RATE_LIMIT_LOGIN_MAX` | Optional | Default `20` prod / `100` dev per window |
| `RATE_LIMIT_REGISTER_MAX` | Optional | Default `10` prod / `50` dev per window |
| `RATE_LIMIT_REFRESH_MAX` | Optional | Default `60` prod / `200` dev per window |
| `RATE_LIMIT_OVERALL_MAX` | Optional | Default `100` prod / `500` dev per window |
| `RATE_LIMIT_OTP_MAX` | Optional | Default `10` prod / `50` dev per window |
| `RATE_LIMIT_FORGOT_MAX` | Optional | Default `10` prod / `50` dev per window |
| `RATE_LIMIT_WINDOW_MS` | Optional | Default `900000` (15 min) |
| `LOCKOUT_MAX_ATTEMPTS` | Optional | Default `5` per `(phone + IP)` |
| `LOCKOUT_MINUTES` | Optional | Default `15` |
| `BREVO_API_KEY` | Prod email | Leave empty in local dev for console fallback |
| `EMAIL_FROM_NAME` | Optional | Default `RaithuPalaDairy` |
| `EMAIL_FROM_ADDRESS` | Prod email | Must be verified in Brevo when `BREVO_API_KEY` is set |
| `EMAIL_DAILY_LIMIT` | Optional | Default `280` (buffer under Brevo free 300/day cap) |
| `EMAIL_WORKER_INTERVAL_MS` | Optional | Default `15000` |
| `SEED_ADMIN_NAME` | Seed script | Full name of the first admin |
| `SEED_ADMIN_PHONE` | Seed script | 10-digit Indian phone (normalized to `+91XXXXXXXXXX`) |
| `SEED_ADMIN_PASSWORD` | Seed script | Strong password (min 8 chars) |
| `SEED_ADMIN_EMAIL` | Optional | Optional admin email |

**Planned for later phases (do NOT add yet):**
- Phase 4: Photo storage keys (Cloudinary **or** Firebase Storage — decision pending before Phase 4)

### `apps/web` (Local `.env` & Build Environment)

| Variable | Required | Example / Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | `http://localhost:4000` locally; `https://<your-service>.onrender.com` for production build |

---

## 8. Phase 5 Migration (Buffaloes & Calves)

When upgrading an existing database that already contains Phase 4A `buffaloes` documents:

1. **Test on your local database first**, and run it on production only after verifying locally.
2. **Always run a dry run first** to inspect what would change without writing to the database:
   ```bash
   npm run migrate:phase5 -w apps/api -- --dry-run
   ```
3. **Run the real migration** once the dry-run summary looks right:
   ```bash
   npm run migrate:phase5 -w apps/api
   ```
4. **Safe to run twice (idempotent):** the script only backfills missing Phase 5 fields (never overwriting existing values), adds one initial `buffalo_status_history` entry only for buffaloes that have none, and ensures indexes on `buffaloes`, `buffalo_production`, `calves`, and `buffalo_status_history`. Re-running it reports `0` changes.


# for disable firebase hosting
# firebase hosting:disable --site raithupaladairy1

# enable firebase hosting
# firebase hosting:enable --site raithupaladairy1