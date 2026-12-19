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

## 5. Environment Variables Reference

### `apps/api` (Local `.env` & Render Environment)

| Variable | Required in Phase 0 | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` locally, `production` on Render |
| `PORT` | Yes | `4000` locally (Render injects `PORT` automatically) |
| `MONGODB_URI` | Optional | Atlas `mongodb+srv://...` URI. Leave empty to report `"unconfigured"` in `/health`. |
| `CORS_ORIGINS` | Yes | Comma-separated origins, e.g. `http://localhost:5173` locally; `https://<project-id>.web.app,https://<project-id>.firebaseapp.com` on Render |

**Planned for later phases (do NOT add yet):**
- Phase 1: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PHONE`, `SEED_ADMIN_PASSWORD`
- Phase 3: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`
- Phase 4: Photo storage keys (Cloudinary **or** Firebase Storage — decision pending before Phase 4)

### `apps/web` (Local `.env` & Build Environment)

| Variable | Required | Example / Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | `http://localhost:4000` locally; `https://<your-service>.onrender.com` for production build |
