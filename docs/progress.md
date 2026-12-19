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

## Deferred on purpose
- Phase 4B: GRAZING WORKER (photo storage choice, photo stages, camera capture, automatic attendance, wage history, salary and payments, admin grazing detail page, grazing dashboard). Do NOT build any of it until I ask.
  - Leave the existing grazing role, People tab, data model entries and API list as they are. Do not delete them.
  - Grazing workers can still be created in People, and can log in, but their dashboard stays a simple 'Coming soon' page.
  - Anything that depends on grazing (absence notifications, attendance counts in Overview) shows nothing or zero for now.

## Next
- APK build and device testing (`eas build --platform android --profile preview` from `apps/android`, verify PDF logo on Render)
- Phase 4B: grazing worker (when requested)
- Phase 7: hardening (weekly backups, `/admin/settings` and export endpoints, uptime monitor, security review, bundle size, font trimming)
- Housekeeping: change Atlas password, disable old Firebase site, clean test data, push notifications later

## Deployment status
- API on Render (free plan): live. Production database is separate from the test database.
- Website on Firebase Hosting: https://raithupaladairy.web.app
- EAS Android project: `@raithu/raithupaladairy` (`com.raithupaladairy.app`, `preview` env configured).
- Still to do: redeploy API + web for logos/manifest, rebuild preview APK, uptime monitor, weekly backups, dependency audit, custom domain (optional).
