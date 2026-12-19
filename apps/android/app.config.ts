import type { ConfigContext, ExpoConfig } from 'expo/config';

const DEFAULT_ANDROID_PACKAGE = 'com.raithupaladairy.app';

export default ({ config }: ConfigContext): ExpoConfig => {
  const androidPackage =
    process.env.ANDROID_PACKAGE_ID?.trim() ||
    process.env.EXPO_PUBLIC_ANDROID_PACKAGE?.trim() ||
    DEFAULT_ANDROID_PACKAGE;

  const isDevBuild =
    process.env.APP_VARIANT === 'development' ||
    process.env.EAS_BUILD_PROFILE === 'development' ||
    process.env.NODE_ENV === 'development';

  return {
    ...config,
    name: 'RaithuPalaDairy',
    slug: 'raithupaladairy',
    version: '1.0.0',
    scheme: 'raithupaladairy',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    backgroundColor: '#FAF8F3',
    android: {
      package: androidPackage,
      versionCode: 1,
      adaptiveIcon: {
        backgroundColor: '#4F7942',
      },
    },
    plugins: [
      'expo-font',
      'expo-secure-store',
      'expo-sharing',
      'expo-status-bar',
      [
        'expo-build-properties',
        {
          android: {
            // Cleartext HTTP is allowed ONLY in development builds for local API testing.
            // Preview and production builds strictly require HTTPS.
            usesCleartextTraffic: isDevBuild,
          },
        },
      ],
    ],
    extra: {
      androidPackage,
      isDevBuild,
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? '',
    },
  };
};
