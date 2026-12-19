# RaithuPalaDairy — Operations, Backups & Security Guide

## 1. Uptime Monitor (Render Free Plan)
Render's free Web Service spins down after ~15 minutes of inactivity. Set up a free external monitor to ping the health endpoint:
- **Service options:** UptimeRobot or cron-job.org (free plan).
- **URL:** `https://<your-render-service>.onrender.com/health`
- **Method:** `GET`
- **Interval:** Every 5–10 minutes.
- **Alert rule:** Notify by email if status is not `200` or response JSON lacks `"status": "ok"`.

## 2. Weekly MongoDB Backups (Atlas M0 Free Tier)
Atlas M0 clusters do not include automated cloud snapshots. Use [backup-mongodb.sh](file:///home/praveeen/raithupaladairy/scripts/backup-mongodb.sh) with `mongodump` (MongoDB Database Tools):

```bash
export MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/raithupaladairy"
export BACKUP_DIR="$HOME/rpd-backups"
chmod +x scripts/backup-mongodb.sh
./scripts/backup-mongodb.sh
```

**Weekly cron example (runs every Sunday at 02:00 IST / 20:30 UTC Saturday):**
```cron
30 20 * * 6 MONGODB_URI="<uri>" BACKUP_DIR="$HOME/rpd-backups" /path/to/raithupaladairy/scripts/backup-mongodb.sh >> $HOME/rpd-backup.log 2>&1
```
*(Store backups outside the repository and keep `BACKUP_DIR` permission `700`.)*

**Restore drill (ALWAYS test on a local `_test` database first, never production):**
```bash
mongorestore --uri="mongodb://127.0.0.1:27017/raithupaladairy_restore_test" \
  --archive="$HOME/rpd-backups/raithupaladairy-<timestamp>.archive.gz" --gzip --drop
```

## 3. Admin CSV Exports
Admins can export UTF-8 CSV files (with Excel BOM for `₹` and Telugu support) from **Global** on both Web and Android:
- `GET /admin/exports/customers?format=csv`
- `GET /admin/exports/milk-entries?format=csv&month=YYYY-MM`
- `GET /admin/exports/bills?format=csv&month=YYYY-MM`
- `GET /admin/exports/payments?format=csv&month=YYYY-MM`

All CSV string cells neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`). Password hashes, refresh tokens, and OTP hashes are never exported.

## 4. Security & Dependency Audit Summary
- **Production dependency audit** (`npm audit --omit=dev --audit-level=moderate`):
  - **0 critical, 0 high** vulnerabilities.
  - **3 moderate** transitive advisories from `minimatch 7.0.0 - 11.0.7` under `@expo/fingerprint` inside `expo` (build-time CLI tooling only; not present in API or Web runtime). Do **not** run `npm audit fix --force` (it would downgrade Expo to SDK 52).
- **Verified controls:**
  - `helmet` security headers and `app.set('trust proxy', 1)` in production.
  - Strict `CORS_ORIGINS` allowlist on web; native Android app uses Bearer + body refresh token (no CORS dependency).
  - Separate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` with rotating refresh tokens stored in `expo-secure-store` on Android and `HttpOnly` cookie on web.
  - Rate limiting on login, register, refresh, OTP, and forgot-password routes plus `(phone + IP)` brute-force lockout.
  - Deactivated accounts blocked immediately via `isActive` + `tokenVersion` checks.
  - Android production/preview builds strictly disable cleartext HTTP (`usesCleartextTraffic: false`).
  - Admin-only `requireAuth` + `requireRole('admin')` enforced on `/admin/settings` and `/admin/exports/:resource`.

## 5. Manual Housekeeping Checklist
- Rotate MongoDB Atlas database user password and update `MONGODB_URI` on Render.
- Disable the old Firebase Hosting site if no longer needed.
- Remove any leftover test customer/worker records from production.
- Schedule push notifications (Expo Notifications / FCM) as a future enhancement.
