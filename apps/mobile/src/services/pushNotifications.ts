import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  deactivateDevicePushTokenApi,
  registerDevicePushTokenApi,
} from './api/notifications.api';

const LAST_PUSH_TOKEN_KEY = 'adpayon_last_push_token_v1';

// Strictly allowlisted screens that notifications are allowed to open.
export const ALLOWLISTED_MOBILE_SCREENS = new Set<string>([
  'Notifications',
  'MainTabs',
  'Earn',
  'Wallet',
  'Team',
  'MyRank',
  'VideoWatchTask',
  'YouTubeLearningTask',
  'ArticleReadTask',
  'AppInstallTask',
  'OfferDetails',
  'VideoWall',
  'NewsTasks',
  'ReferralInvite',
  'ShoppingCashback',
  'MobileRecharge',
  'LiveMeetings',
]);

let notificationsModulePromise: Promise<typeof import('expo-notifications') | null> | null = null;

async function getNotificationsModule(): Promise<typeof import('expo-notifications') | null> {
  if (Platform.OS === 'web') return null;
  if (!notificationsModulePromise) {
    notificationsModulePromise = import('expo-notifications').catch(() => null);
  }
  return notificationsModulePromise;
}

/**
 * Configures Android notification channels and foreground display behavior.
 * Fails gracefully inside Expo Go or unsupported runtimes.
 */
export async function configureNotificationRuntime(): Promise<void> {
  const Notifications = await getNotificationsModule();
  if (!Notifications) return;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    if (Platform.OS === 'android') {
      await Promise.all([
        Notifications.setNotificationChannelAsync('default', {
          name: 'General Notifications',
          importance: Notifications.AndroidImportance.DEFAULT,
          vibrationPattern: [0, 200],
          lightColor: '#7C3AED',
        }),
        Notifications.setNotificationChannelAsync('tasks', {
          name: 'New Tasks & Updates',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 150, 250],
          lightColor: '#7C3AED',
        }),
        Notifications.setNotificationChannelAsync('rewards', {
          name: 'Rewards & Wallet',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 200, 100, 200],
          lightColor: '#10B981',
        }),
      ]);
    }
  } catch {
    // Graceful fallback in Expo Go or restricted environments
  }
}

/**
 * Requests permission (if not denied) and registers Expo push token with backend.
 * Never crashes or throws in Expo Go / simulators without FCM credentials.
 */
export async function registerDeviceForPushNotifications(): Promise<{
  registered: boolean;
  reason?: string;
}> {
  const Notifications = await getNotificationsModule();
  if (!Notifications) {
    return { registered: false, reason: 'UNAVAILABLE' };
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return { registered: false, reason: 'PERMISSION_DENIED' };
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync().catch(() => null);
    const token = tokenRes?.data;
    if (!token) {
      return { registered: false, reason: 'TOKEN_UNAVAILABLE_IN_ENV' };
    }

    await registerDevicePushTokenApi({
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      deviceLabel: Platform.OS === 'ios' ? 'iOS Device' : 'Android Device',
      pushEnabled: true,
    });
    await SecureStore.setItemAsync(LAST_PUSH_TOKEN_KEY, token).catch(() => {});
    return { registered: true };
  } catch {
    return { registered: false, reason: 'REGISTRATION_ERROR' };
  }
}

/**
 * Deactivates the last registered device token on logout so shared devices stop
 * receiving notifications for the previous account.
 */
export async function unregisterDevicePushTokenOnLogout(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(LAST_PUSH_TOKEN_KEY);
    if (!token) return;
    await deactivateDevicePushTokenApi(token).catch(() => {});
    await SecureStore.deleteItemAsync(LAST_PUSH_TOKEN_KEY).catch(() => {});
  } catch {
    // Ignore storage errors on logout
  }
}

/**
 * Validates and dispatches allowlisted notification deep links safely.
 * Unknown screens or missing required params fall back to Notifications screen.
 */
export function navigateFromNotificationPayload(
  navigationRef: any,
  deepLink?: { screen?: string; params?: Record<string, string> } | null
): void {
  if (!navigationRef?.isReady?.()) return;

  const screen = deepLink?.screen && ALLOWLISTED_MOBILE_SCREENS.has(deepLink.screen)
    ? deepLink.screen
    : 'Notifications';
  const params = deepLink?.params || {};

  try {
    switch (screen) {
      case 'Earn':
        navigationRef.navigate('MainTabs', { screen: 'Earn' });
        break;
      case 'Wallet':
        navigationRef.navigate('MainTabs', { screen: 'Wallet' });
        break;
      case 'Team':
        navigationRef.navigate('MainTabs', { screen: 'Team' });
        break;
      case 'MainTabs':
        navigationRef.navigate('MainTabs', { screen: 'Dashboard' });
        break;
      case 'VideoWatchTask':
      case 'YouTubeLearningTask':
      case 'ArticleReadTask':
      case 'AppInstallTask':
        if (params.taskId) {
          navigationRef.navigate(screen, { taskId: params.taskId });
        } else {
          navigationRef.navigate('MainTabs', { screen: 'Earn' });
        }
        break;
      case 'OfferDetails':
        if (params.offerId) {
          navigationRef.navigate('OfferDetails', { offerId: params.offerId });
        } else {
          navigationRef.navigate('MainTabs', { screen: 'Offers' });
        }
        break;
      case 'MyRank':
      case 'VideoWall':
      case 'NewsTasks':
      case 'ReferralInvite':
      case 'Notifications':
      default:
        navigationRef.navigate(screen);
        break;
    }
  } catch {
    navigationRef.navigate('Notifications');
  }
}

/**
 * Subscribes to notification tap events (foreground/background/cold start).
 */
export function subscribeToNotificationResponses(
  onNavigate: (deepLink: { screen?: string; params?: Record<string, string> }) => void
): () => void {
  let sub: { remove: () => void } | null = null;
  let active = true;

  getNotificationsModule().then((Notifications) => {
    if (!Notifications || !active) return;

    // Cold-start tap
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        const dl = response?.notification?.request?.content?.data?.deepLink as any;
        if (active && dl && typeof dl === 'object') {
          onNavigate(dl);
        }
      })
      .catch(() => {});

    sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const dl = response?.notification?.request?.content?.data?.deepLink as any;
      if (dl && typeof dl === 'object') {
        onNavigate(dl);
      } else {
        onNavigate({ screen: 'Notifications' });
      }
    });
  });

  return () => {
    active = false;
    sub?.remove();
  };
}
