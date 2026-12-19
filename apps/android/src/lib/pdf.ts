import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { buildApiUrl, getValidAccessToken, refreshSession } from './api';

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'RaithuPalaDairy-Bill';
}

/**
 * Downloads an authenticated file using the current Expo SDK 58 expo-file-system
 * File / Paths API and opens the native share sheet with expo-sharing.
 */
export async function downloadAndSharePdf(
  apiPath: string,
  suggestedFilename: string,
): Promise<string> {
  const safeName = suggestedFilename.toLowerCase().endsWith('.pdf')
    ? sanitizeFilename(suggestedFilename.slice(0, -4)) + '.pdf'
    : sanitizeFilename(suggestedFilename) + '.pdf';

  const url = buildApiUrl(apiPath);
  const destination = new File(Paths.cache, safeName);

  const attemptDownload = async (token: string | null) =>
    File.downloadFileAsync(url, destination, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      idempotent: true,
    });

  let token = await getValidAccessToken();
  let downloaded: File;
  try {
    downloaded = await attemptDownload(token);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/\b401\b/.test(message)) {
      const refreshed = await refreshSession();
      if (!refreshed) {
        throw new Error('Your session expired. Please log in again.');
      }
      token = refreshed.accessToken;
      downloaded = await attemptDownload(token);
    } else {
      throw err;
    }
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(downloaded.uri, {
    mimeType: 'application/pdf',
    dialogTitle: safeName,
    UTI: 'com.adobe.pdf',
  });

  return downloaded.uri;
}
