export type SmsMessage = {
  id: string;
  address: string;
  body: string;
  date: number;
  /** 'sms' (inbox / SMS broadcast) or 'notif' (a payment app or Google Messages notification). */
  kind?: 'sms' | 'notif';
  /** Came from a chat app's notification: only count it if it looks like a bank message. */
  chat?: boolean;
};

export type SmsReaderModuleEvents = {
  /** Fired while the app is running when a new SMS arrives. */
  onSms: (msg: SmsMessage) => void;
};
