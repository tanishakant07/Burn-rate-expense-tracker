import { NativeModule, requireOptionalNativeModule } from 'expo';

import type { SmsMessage, SmsReaderModuleEvents } from './SmsReader.types';

declare class SmsReaderModule extends NativeModule<SmsReaderModuleEvents> {
  /** Inbox messages received after `sinceMs`, newest first, at most `limit`. Needs READ_SMS. */
  readInbox(sinceMs: number, limit: number): Promise<SmsMessage[]>;
  hasPermission(): boolean;
  /** Whether the user turned on Notification access for Burn Rate. */
  hasNotificationAccess(): boolean;
  /** Opens Android's Notification access page for this app. */
  openNotificationAccessSettings(): void;
  /** True when Android 15+ has been hiding bank/payment notification text from this app. */
  notificationsHidden(): boolean;
  /** Payments captured from notifications since the last call; clears the queue. */
  drainNotificationQueue(): SmsMessage[];
  /** JSON snapshot used by the native receivers to write notifications while the app is closed. */
  setSnapshot(json: string): void;
  /** (Re)schedules the native morning/night alarms from the snapshot. */
  scheduleDaily(): void;
  /** Posts a notification right away (used for "test notification"). */
  testNotification(kind: 'morning' | 'night' | 'txn'): void;
}

// Only exists in the Android build; null on iOS so callers can feature-detect.
export default requireOptionalNativeModule<SmsReaderModule>('SmsReader');
