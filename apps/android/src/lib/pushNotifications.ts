import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { apiFetch } from './api';
import { colors } from '../theme/tokens';

export const ANDROID_NOTIFICATION_CHANNEL_ID = 'dairy-alerts';

let currentRegisteredToken: string | null = null;
let handlerConfigured = false;

/**
 * Configures foreground notification behavior so heads-up banners and sounds
 * appear even when the app is open (like WhatsApp).
 * Uses the current SDK 58 shouldShowBanner / shouldShowList API (no deprecated shouldShowAlert).
 */
export function configureForegroundNotifications(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      priority: Notifications.AndroidNotificationPriority.MAX,
    }),
  });
}

/**
 * Creates the high-importance Android notification channel so incoming alerts
 * display as floating heads-up popup banners with sound and vibration.
 */
export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID, {
    name: 'Milk & Billing Alerts',
    description: 'Instant alerts for daily milk entries, bills, payments, and supply.',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: colors.primary,
    sound: 'default',
    enableVibrate: true,
    showBadge: true,
  });
}

function getEasProjectId(): string | undefined {
  const fromExpoConfig = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  const fromEasConfig = (Constants as unknown as { easConfig?: { projectId?: string } })?.easConfig
    ?.projectId;
  return fromExpoConfig ?? fromEasConfig;
}

/**
 * Requests notification permission, obtains the Expo push token (FCM v1 on Android),
 * and registers it with the API for the currently logged-in user.
 * Safe to call repeatedly — never throws so login/startup cannot be blocked.
 */
export async function registerPushNotifications(): Promise<string | null> {
  try {
    await ensureAndroidNotificationChannel();

    if (!Device.isDevice) {
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId = getEasProjectId();
    if (!projectId) {
      console.warn('[push] Missing EAS projectId — skipping push token registration.');
      return null;
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return null;

    await apiFetch('/notifications/push-token', {
      method: 'POST',
      retryOnWakeUp: false,
      body: JSON.stringify({
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      }),
    });

    currentRegisteredToken = token;
    return token;
  } catch (err) {
    // Non-fatal (for example in Expo Go or before FCM google-services.json is uploaded)
    console.warn('[push] Push registration skipped:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Removes the current device's push token from the API before logout completes
 * so a signed-out phone stops receiving private alerts.
 */
export async function unregisterPushNotifications(): Promise<void> {
  const token = currentRegisteredToken;
  currentRegisteredToken = null;
  if (!token) return;
  try {
    await apiFetch('/notifications/push-token', {
      method: 'DELETE',
      retryOnWakeUp: false,
      body: JSON.stringify({ token }),
    });
  } catch {
    // Best-effort cleanup on logout
  }
}
