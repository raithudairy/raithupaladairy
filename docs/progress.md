# Project progress

## Done
- Phase 0: setup, tokens, docs
- Phase 1: auth, People management, milk price
- Phase 2: milk entries, ledger, bills, payments, receipts, customer dashboard
- Phase 3: notifications, email queue, OTP, forgot password
- Phase 4A: farmers, delivery person, buffalo worker (API and screens)
- Phase 5: buffaloes and calves (API and screens)
- Phase 6: Android app in `apps/android` (Expo SDK 58 + TypeScript, Stages A, B, C1, C2; shared tokens/schemas, `expo-secure-store`, offline queue, PDF download/share, EAS config, `eas-build-post-install` hook)
- Branding assets: app icon, adaptive icon, splash screen, auth logos, web favicon/PWA manifest, and bill PDF header logo
- Performance: trimmed Android Google Fonts (9 weights) and vector icons (`MaterialIcons` only); split web bundle with lazy routes and vendor chunks (entry `72 kB`, no Vite warnings)
- Phase 7 (code): `/admin/settings` and UTF-8 CSV `/admin/exports/:resource` APIs wired into Web & Android Admin Global, `scripts/backup-mongodb.sh`, `docs/operations.md`, production dependency audit (`0` critical / `0` high)
- Android push notifications (Expo + FCM V1): `push_tokens` model, `POST/DELETE /notifications/push-token`, `pushService` (`dairy-alerts` high-priority channel with sound & heads-up banner), `expo-notifications` lifecycle wiring, `GOOGLE_SERVICES_JSON` and FCM V1 key configured on EAS (`raithupaladairy1`)

## Deferred on purpose
- Phase 4B: GRAZING WORKER (photo storage choice, photo stages, camera capture, automatic attendance, wage history, salary and payments, admin grazing detail page, grazing dashboard). Do NOT build any of it until I ask.
  - Leave the existing grazing role, People tab, data model entries and API list as they are. Do not delete them.
  - Grazing workers can still be created in People, and can log in, but their dashboard stays a simple 'Coming soon' page.
  - Anything that depends on grazing (absence notifications, attendance counts in Overview) shows nothing or zero for now.

## Next
- Rebuild and test preview APK (`eas build --platform android --profile preview` from `apps/android`) — verify push banners, icon/splash/auth logos, bill PDF logo, Admin settings & CSV exports
- Redeploy Web (`firebase deploy --only hosting`) and confirm Render deployed latest `main` (`972ad18`)
- Phase 4B: grazing worker (when requested)
- Ops & housekeeping: Render `/health` uptime monitor, weekly backup cron + restore drill, rotate Atlas password, disable old Firebase site if unused, clean test data, delete local downloaded `firebase-adminsdk` JSON after verifying push

## Deployment status
- API on Render (free plan): live. Production database is separate from the test database.
- Website on Firebase Hosting: https://raithupaladairy.web.app
- EAS Android project: `@raithu/raithupaladairy` (`com.raithupaladairy.app`, `preview` env + `GOOGLE_SERVICES_JSON` + FCM V1 key configured).
- Still to do: verify Render deploy, redeploy web Hosting, rebuild/test preview APK, uptime monitor, weekly backups, Atlas password rotation, custom domain (optional).
