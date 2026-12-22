/**
 * Configurable Android APK download URL injected at Vite build time.
 * Set VITE_ANDROID_APK_URL in apps/web/.env.production (never commit .env files)
 * to a direct APK link (e.g. EAS Build APK URL, GitHub Release asset, or /downloads/raithupaladairy.apk).
 */
export const ANDROID_APK_URL = (
  import.meta.env.VITE_ANDROID_APK_URL?.trim() || ''
);
