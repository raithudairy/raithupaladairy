import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const DEFAULT_ANDROID_PACKAGE = 'com.raithupaladairy.app';

export default ({ config }: ConfigContext): ExpoConfig => {
  const androidPackage =
    process.env.ANDROID_PACKAGE_ID?.trim() ||
    process.env.EXPO_PUBLIC_ANDROID_PACKAGE?.trim() ||
    DEFAULT_ANDROID_PACKAGE;

  const isDevBuild =
    process.env.APP_VARIANT === 'development' ||
    process.env.EAS_BUILD_PROFILE === 'development';

  const localGoogleServices = path.resolve(__dirname, 'google-services.json');
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON?.trim() ||
    (fs.existsSync(localGoogleServices) ? './google-services.json' : undefined);

  return {
    ...config,
    name: 'RaithuPalaDairy',
    slug: 'raithupaladairy',
    owner: 'raithu',
    version: '1.0.1',
    scheme: 'raithupaladairy',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    backgroundColor: '#FAF8F3',
    icon: './assets/icon.png',
    android: {
      package: androidPackage,
      versionCode: 2,
      softwareKeyboardLayoutMode: 'resize',
      permissions: ['REQUEST_INSTALL_PACKAGES'],
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#FAF8F3',
      },
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    plugins: [
      'expo-font',
      'expo-secure-store',
      'expo-sharing',
      'expo-status-bar',
      [
        'expo-notifications',
        {
          color: '#4F7942',
          defaultChannel: 'dairy-alerts',
        },
      ],
      [
        'expo-splash-screen',
        {
          image: './assets/splash.png',
          backgroundColor: '#FAF8F3',
          resizeMode: 'contain',
        },
      ],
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
      eas: {
        projectId: '54305d46-543e-4f51-9324-6051b1489aea',
      },
    },
  };
};
