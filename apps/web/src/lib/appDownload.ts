/**
 * Public GitHub Releases APK download URL used when VITE_ANDROID_APK_URL is not set.
 */
export const DEFAULT_ANDROID_APK_URL =
  'https://github.com/raithudairy/raithupaladairy-app/releases/latest/download/raithupaladairy.apk';

/**
 * Configurable Android APK download URL injected at Vite build time.
 * Set VITE_ANDROID_APK_URL in apps/web/.env.production (never commit .env files)
 * to override the default public release link.
 */
export const ANDROID_APK_URL = (
  import.meta.env.VITE_ANDROID_APK_URL?.trim() || DEFAULT_ANDROID_APK_URL
);
