import { getKV, setKV } from './db';

export type Settings = {
  name: string;
  income: number;
  fixed: number;
  savings: number;
  morningH: number;
  morningM: number;
  nightH: number;
  nightM: number;
  dailyOn: boolean; // morning + night notifications
  txnAlertsOn: boolean; // ping on every payment (Android)
  onboarded: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  income: 100000,
  fixed: 0,
  savings: 0,
  morningH: 8,
  morningM: 0,
  nightH: 21,
  nightM: 30,
  dailyOn: true,
  txnAlertsOn: true,
  onboarded: false,
};

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...getKV<Partial<Settings>>('settings', {}) };
}

export function saveSettings(s: Settings) {
  setKV('settings', s);
}
