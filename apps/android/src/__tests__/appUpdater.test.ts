import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: '' } }));
vi.mock('expo-intent-launcher', () => ({ startActivityAsync: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import {
  FALLBACK_APK_URL,
  isNewerVersion,
  normalizeVersion,
  pickApkAssetUrl,
} from '../lib/appUpdater';

describe('appUpdater helpers', () => {
  it('normalizes version strings', () => {
    expect(normalizeVersion('v1.0.1')).toBe('1.0.1');
    expect(normalizeVersion(' V2.3.4-beta ')).toBe('2.3.4');
    expect(normalizeVersion('1.2.0')).toBe('1.2.0');
  });

  it('compares semantic versions numerically', () => {
    expect(isNewerVersion('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('1.0.10', '1.0.2')).toBe(true);
    expect(isNewerVersion('1.1.0', '1.0.9')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('1.0.0', '1.0.1')).toBe(false);
    expect(isNewerVersion('invalid', '1.0.0')).toBe(false);
  });

  it('picks the raithupaladairy.apk asset URL or falls back cleanly', () => {
    expect(
      pickApkAssetUrl({
        assets: [
          {
            name: 'other.zip',
            browser_download_url: 'https://github.com/example/other.zip',
          },
          {
            name: 'raithupaladairy.apk',
            browser_download_url: 'https://github.com/raithudairy/raithupaladairy-app/releases/download/v1.0.1/raithupaladairy.apk',
          },
        ],
      }),
    ).toBe(
      'https://github.com/raithudairy/raithupaladairy-app/releases/download/v1.0.1/raithupaladairy.apk',
    );

    expect(
      pickApkAssetUrl({
        assets: [
          {
            name: 'app-release.apk',
            browser_download_url: 'https://github.com/raithudairy/raithupaladairy-app/releases/download/v1.0.1/app-release.apk',
          },
        ],
      }),
    ).toBe(
      'https://github.com/raithudairy/raithupaladairy-app/releases/download/v1.0.1/app-release.apk',
    );

    expect(pickApkAssetUrl({ assets: [] })).toBe(FALLBACK_APK_URL);
  });
});
