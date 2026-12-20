import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import SmsReader from '../../modules/sms-reader';
import { morningMessage, nightMessage } from '@/lib/budget';
import { dayKey } from '@/lib/format';
import type { Settings } from '@/data/settings';
import type { TodayStats } from '@/data/stats';

const useNative = Platform.OS === 'android' && SmsReader != null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ only shows the prompt once a channel exists.
    await Notifications.setNotificationChannelAsync('paisa_daily', {
      name: 'Morning budget & night report',
      // eslint-disable-next-line import/namespace -- re-exported via `export *`; the lint plugin can't follow it
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const next = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return next.granted;
}

/**
 * Keep notifications in step with the latest numbers. Call after any data or settings change.
 * Android: hand a snapshot to the native side, which writes notifications even when the app is closed
 *          and keeps adding SMS payments to today's total.
 * iOS: nothing runs in the background, so we schedule with what we know now.
 */
export async function refreshNotifications(s: Settings, today: TodayStats) {
  const snapshot = {
    date: dayKey(new Date()),
    spentToday: today.spent,
    monthPool: today.monthPool,
    topCategory: today.topCategory?.label ?? '',
    topDate: dayKey(new Date()),
    morningH: s.morningH,
    morningM: s.morningM,
    nightH: s.nightH,
    nightM: s.nightM,
    dailyOn: s.dailyOn,
    txnAlertsOn: s.txnAlertsOn,
  };

  if (useNative) {
    SmsReader!.setSnapshot(JSON.stringify(snapshot));
    SmsReader!.scheduleDaily();
    return;
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!s.dailyOn) return;

  const m = morningMessage(today.budget);
  await Notifications.scheduleNotificationAsync({
    content: { title: m.title, body: m.body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: s.morningH, minute: s.morningM },
  });

  // Tonight: real numbers. Later nights: a nudge to open the app (numbers would be stale).
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, s.nightH, s.nightM);
    if (at.getTime() <= now.getTime()) continue;
    const content =
      i === 0
        ? nightMessage(today.spent, today.budget, today.topCategory?.label)
        : { title: '🌙 Day over. How badly did you behave?', body: 'Tap to see today vs your budget.' };
    await Notifications.scheduleNotificationAsync({
      content: { title: content.title, body: content.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  }
}

export async function sendTest(kind: 'morning' | 'night' | 'txn', s: Settings, today: TodayStats) {
  if (useNative) {
    SmsReader!.testNotification(kind);
    return;
  }
  const c =
    kind === 'morning'
      ? morningMessage(today.budget)
      : kind === 'night'
        ? nightMessage(today.spent, today.budget, today.topCategory?.label)
        : { title: '−₹250 · Blinkit (test)', body: 'This is what a payment alert looks like.' };
  await Notifications.scheduleNotificationAsync({
    content: { title: c.title, body: c.body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2 },
  });
}
