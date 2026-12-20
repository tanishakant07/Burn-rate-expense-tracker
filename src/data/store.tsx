import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { loadSettings, saveSettings, type Settings } from './settings';
import { todayStats } from './stats';
import { refreshNotifications } from '@/services/notify';
import { onLiveSms, syncInbox, autoTracking } from '@/services/sms';

type Store = {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  /** Bump after any DB write so screens recompute. */
  version: number;
  changed: () => void;
  syncing: boolean;
  sync: () => Promise<number>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [version, setVersion] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const changed = useCallback(() => setVersion((v) => v + 1), []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const sync = useCallback(async () => {
    if (!autoTracking()) return 0;
    setSyncing(true);
    try {
      const n = await syncInbox();
      if (n) changed();
      return n;
    } finally {
      setSyncing(false);
    }
  }, [changed]);

  // Keep notifications (and the Android native snapshot) in step with every change.
  useEffect(() => {
    if (!settings.onboarded) return;
    refreshNotifications(settings, todayStats(settings)).catch(() => {});
  }, [settings, version]);

  // Pull new SMS whenever the app comes to the foreground, and listen live while open.
  useEffect(() => {
    const first = setTimeout(sync, 0); // after mount, not during the effect
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        sync();
        changed(); // the date may have rolled over
      }
    });
    const off = onLiveSms((added) => added && changed());
    return () => {
      clearTimeout(first);
      sub.remove();
      off();
    };
  }, [sync, changed]);

  const value = useMemo(
    () => ({ settings, updateSettings, version, changed, syncing, sync }),
    [settings, updateSettings, version, changed, syncing, sync],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
