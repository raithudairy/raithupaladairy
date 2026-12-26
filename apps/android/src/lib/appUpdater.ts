import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

export const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/raithudairy/raithupaladairy-app/releases/latest';
export const DEFAULT_APK_ASSET_NAME = 'raithupaladairy.apk';
export const FALLBACK_APK_URL =
  'https://github.com/raithudairy/raithupaladairy-app/releases/latest/download/raithupaladairy.apk';

// FLAG_ACTIVITY_NEW_TASK (0x10000000) | FLAG_GRANT_READ_URI_PERMISSION (0x00000001)
const INSTALL_INTENT_FLAGS = 0x10000001;
const UPDATE_CACHE_FILENAME = 'raithupaladairy-update.apk';

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export interface GitHubLatestRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface AvailableAppUpdate {
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  notes: string;
  apkUrl: string;
  htmlUrl: string;
}

export interface UpdateDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  fraction: number | null;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '').split('-')[0]?.trim() ?? '';
}

function parseVersionParts(raw: string): number[] | null {
  const cleaned = normalizeVersion(raw);
  if (!cleaned || !/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((p) => Number(p));
}

export function isNewerVersion(latestRaw: string, currentRaw: string): boolean {
  const latest = parseVersionParts(latestRaw);
  const current = parseVersionParts(currentRaw);
  if (!latest || !current) return false;

  const len = Math.max(latest.length, current.length);
  for (let i = 0; i < len; i += 1) {
    const l = latest[i] ?? 0;
    const c = current[i] ?? 0;
    if (l > c) return true;
    if (l < c) return false;
  }
  return false;
}

export function pickApkAssetUrl(release: Pick<GitHubLatestRelease, 'assets'>): string {
  const assets = release.assets ?? [];
  const exact = assets.find(
    (a) =>
      a.name?.toLowerCase() === DEFAULT_APK_ASSET_NAME &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://'),
  );
  if (exact?.browser_download_url) return exact.browser_download_url;

  const anyApk = assets.find(
    (a) =>
      a.name?.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://'),
  );
  if (anyApk?.browser_download_url) return anyApk.browser_download_url;

  return FALLBACK_APK_URL;
}

export function getInstalledAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

export async function checkForAppUpdate(): Promise<AvailableAppUpdate | null> {
  if (Platform.OS !== 'android') return null;

  const currentVersion = getInstalledAppVersion();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const release = (await res.json()) as GitHubLatestRelease;
    if (release.draft || release.prerelease || !release.tag_name) return null;
    if (!isNewerVersion(release.tag_name, currentVersion)) return null;

    return {
      currentVersion,
      latestVersion: normalizeVersion(release.tag_name),
      releaseName: release.name?.trim() || `v${normalizeVersion(release.tag_name)}`,
      notes: release.body?.trim() ?? '',
      apkUrl: pickApkAssetUrl(release),
      htmlUrl:
        release.html_url ||
        'https://github.com/raithudairy/raithupaladairy-app/releases/latest',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadAndInstallApk(
  apkUrl: string,
  onProgress: (progress: UpdateDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  const destination = new File(Paths.cache, UPDATE_CACHE_FILENAME);
  const downloaded = await File.downloadFileAsync(apkUrl, destination, {
    idempotent: true,
    signal,
    onProgress: ({ bytesWritten, totalBytes }) => {
      const fraction =
        totalBytes > 0 ? Math.min(1, Math.max(0, bytesWritten / totalBytes)) : null;
      onProgress({ bytesWritten, totalBytes, fraction });
    },
  });

  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: downloaded.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: INSTALL_INTENT_FLAGS,
  });
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
