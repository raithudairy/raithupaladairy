# Project progress

## Done
- Phase 0: setup, tokens, docs
- Phase 1: auth, People management, milk price
- Phase 2: milk entries, ledger, bills, payments, receipts, customer dashboard
- Phase 3: notifications, email queue, OTP, forgot password
- Phase 4A: farmers, delivery person, buffalo worker (API and screens)

## Deferred on purpose
- Phase 4B: GRAZING WORKER (photo stages, camera capture, photo storage, automatic attendance, wage history, salary and payments, admin grazing detail page, grazing dashboard). Do NOT build any of it until I ask.
  - Leave the existing grazing role, People tab, data model entries and API list as they are. Do not delete them.
  - Grazing workers can still be created in People, and can log in, but their dashboard stays a simple 'Coming soon' page.
  - Anything that depends on grazing (absence notifications, attendance counts in Overview) shows nothing or zero for now.

## Next
- Phase 5: buffaloes and calves
- Phase 6: Android app
- Phase 7: deploy and harden

## Deployment status
- API on Render (free plan): live. Production database is separate from the test database.
- Website on Firebase Hosting: https://raithupaladairy.web.app
- Still to do: uptime monitor, weekly backups, dependency audit, custom domain (optional).
