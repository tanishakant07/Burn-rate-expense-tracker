import { PermissionsAndroid, Platform } from 'react-native';
import SmsReader, { type SmsMessage } from '../../modules/sms-reader';
import { getKV, setKV } from '@/data/db';
import { startOfMonth } from '@/data/stats';
import { ingestSms } from './ingest';

/** True only in the Android build, where we can read SMS and notifications. */
export const smsSupported = Platform.OS === 'android' && SmsReader != null;

export function hasSmsPermission(): boolean {
  return smsSupported && SmsReader!.hasPermission();
}

export function hasNotificationAccess(): boolean {
  return smsSupported && SmsReader!.hasNotificationAccess();
}

/** Android 15+ hides notifications that look like they contain codes (bank alerts too) from apps like this. */
export function notificationsHidden(): boolean {
  return smsSupported && SmsReader!.notificationsHidden();
}

/** Any automatic source on: SMS reading or notification reading. */
export function autoTracking(): boolean {
  return hasSmsPermission() || hasNotificationAccess();
}

/** Opens Android's "Notification access" page for Burn Rate. */
export function openNotificationAccess() {
  if (smsSupported) SmsReader!.openNotificationAccessSettings();
}

export async function requestSmsPermission(): Promise<boolean> {
  if (!smsSupported) return false;
  const res = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_SMS,
    PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
  ]);
  return Object.values(res).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
}

function ingestMessage(m: SmsMessage): boolean {
  const fromNotif = m.kind === 'notif';
  // A chat app (Google Messages) shows anyone's texts, so it is judged like an SMS; a bank/UPI app's own alert is trusted.
  const from = fromNotif ? (m.chat ? 'chat' : 'app') : 'sms';
  return ingestSms(m.body, m.address, m.date, fromNotif ? 'notif' : 'sms', { from }).status === 'added';
}

/**
 * Collect new payments from every source that's switched on:
 *  - the SMS inbox since the last sync (first run: start of this month)
 *  - then notifications captured while the app was closed (they have no inbox to re-read)
 * Duplicates (same payment from both) are dropped by the database. Returns how many were added.
 */
export async function syncInbox(opts: { fromMonthStart?: boolean } = {}): Promise<number> {
  if (!smsSupported) return 0;
  let added = 0;

  if (hasSmsPermission()) {
    const last = getKV<number>('lastSmsSync', 0);
    // One day of overlap is free: duplicates are dropped by hash.
    const since = opts.fromMonthStart || !last ? startOfMonth() : last - 86400000;
    const msgs = await SmsReader!.readInbox(since, 3000);
    // Oldest first so ids follow time order.
    for (const m of [...msgs].reverse()) {
      if (ingestMessage(m)) added++;
    }
    setKV('lastSmsSync', Date.now());
  }

  // After the inbox: when a payment came both ways, the SMS copy (exact time) is the one kept.
  for (const m of SmsReader!.drainNotificationQueue()) {
    if (ingestMessage(m)) added++;
  }
  return added;
}

/** Live SMS and payment notifications while the app is open. */
export function onLiveSms(cb: (added: boolean) => void): () => void {
  if (!smsSupported) return () => {};
  const sub = SmsReader!.addListener('onSms', (m) => cb(ingestMessage(m)));
  return () => sub.remove();
}
