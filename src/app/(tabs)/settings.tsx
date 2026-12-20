import { useEffect, useState } from 'react';
import { Alert, AppState, Platform, Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { useStore } from '@/data/store';
import { allTxns, wipeAll, setKV } from '@/data/db';
import { todayStats } from '@/data/stats';
import { dailyBudget } from '@/lib/budget';
import { inr } from '@/lib/format';
import { ensureNotificationPermission, sendTest } from '@/services/notify';
import { hasNotificationAccess, hasSmsPermission, notificationsHidden, openNotificationAccess, requestSmsPermission, smsSupported, syncInbox } from '@/services/sms';
import { Button, Card, Field, Label, Muted, Screen, s } from '@/ui/components';
import { IosShortcutGuide } from '@/ui/IosShortcutGuide';
import { C, num, R } from '@/ui/theme';

export default function SettingsScreen() {
  const { settings, updateSettings, changed } = useStore();
  const [smsOn, setSmsOn] = useState(hasSmsPermission());
  const [busy, setBusy] = useState(false);

  const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0;

  const grantSms = async () => {
    const ok = await requestSmsPermission();
    setSmsOn(ok);
    if (ok) {
      setBusy(true);
      const n = await syncInbox({ fromMonthStart: true });
      setBusy(false);
      changed();
      Alert.alert('Auto-tracking on', `Imported ${n} payment${n === 1 ? '' : 's'} from this month's bank SMS.`);
    } else {
      Alert.alert(
        'SMS permission not granted',
        'If Android says the setting is restricted: open App info → ⋮ (top right) → "Allow restricted settings", then try again.',
      );
    }
  };

  const rescan = async () => {
    setBusy(true);
    const n = await syncInbox({ fromMonthStart: true });
    setBusy(false);
    changed();
    Alert.alert('Done', n ? `Found ${n} new payment${n === 1 ? '' : 's'}.` : 'Everything was already logged.');
  };

  const exportCsv = async () => {
    const rows = allTxns();
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      'date,type,amount,merchant,category,counted_in_budget,note,bank,account,source',
      ...rows.map((t) =>
        [new Date(t.ts).toISOString(), t.type, t.amount, t.merchant, t.category, t.excluded ? 'no' : 'yes', t.note, t.bank, t.account, t.source]
          .map(esc)
          .join(','),
      ),
    ].join('\n');
    const f = new File(Paths.cache, `burn-rate-${Date.now()}.csv`);
    f.writeSync(csv);
    await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', dialogTitle: 'Export transactions' });
  };

  const wipe = () =>
    Alert.alert('Delete everything?', 'All transactions and settings on this phone will be erased. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete all',
        style: 'destructive',
        onPress: () => {
          wipeAll();
          setKV('lastSmsSync', 0);
          updateSettings({ onboarded: false });
          changed();
          router.replace('/onboarding');
        },
      },
    ]);

  const test = async (kind: 'morning' | 'night' | 'txn') => {
    await ensureNotificationPermission();
    await sendTest(kind, settings, todayStats(settings));
  };

  return (
    <Screen>
      <Text style={[s.h1, { marginTop: 8, marginBottom: 16 }]}>Settings</Text>

      <Card>
        <Label style={{ marginBottom: 12 }}>Your money</Label>
        <Field label="Your name" value={settings.name} onChangeText={(v) => updateSettings({ name: v })} placeholder="Optional" />
        <Field label="Monthly take-home salary" prefix="₹" keyboardType="number-pad" value={String(settings.income || '')} onChangeText={(v) => updateSettings({ income: num(v) })} />
        <Field label="Fixed costs (rent, EMIs, SIPs)" prefix="₹" keyboardType="number-pad" value={String(settings.fixed || '')} onChangeText={(v) => updateSettings({ fixed: num(v) })} placeholder="0" />
        <Field label="Want to save every month" prefix="₹" keyboardType="number-pad" value={String(settings.savings || '')} onChangeText={(v) => updateSettings({ savings: num(v) })} placeholder="0" />
        <View style={{ backgroundColor: C.card2, borderRadius: R.m, padding: 14 }}>
          <Muted>Daily budget this month</Muted>
          <Text style={{ color: C.lime, fontSize: 28, fontWeight: '900' }}>{inr(dailyBudget(settings))}</Text>
          <Muted style={{ fontSize: 12 }}>(salary − fixed − savings) ÷ days in the month</Muted>
        </View>
      </Card>

      <Card>
        <Label style={{ marginBottom: 12 }}>Auto-tracking</Label>
        {smsSupported ? (
          smsOn ? (
            <>
              <Text style={{ color: C.lime, fontWeight: '800', fontSize: 16 }}>● Reading bank SMS</Text>
              <Muted style={{ marginTop: 4, marginBottom: 12 }}>
                New UPI, card and ATM SMS are logged automatically, even with the app closed. Nothing leaves your phone.
              </Muted>
              <Button title={busy ? 'Scanning…' : "Re-scan this month's SMS"} kind="ghost" onPress={rescan} disabled={busy} />
            </>
          ) : (
            <>
              <Muted style={{ marginBottom: 12 }}>
                Allow SMS access so every bank debit/credit alert becomes a transaction automatically. Messages are parsed on this
                phone only; there is no server.
              </Muted>
              <Button title={busy ? 'Importing…' : 'Allow SMS access'} onPress={grantSms} disabled={busy} />
            </>
          )
        ) : (
          <IosShortcutGuide />
        )}
        {smsSupported ? <NotificationAccessRow /> : null}
        <Button title="Paste bank SMS manually" kind="ghost" onPress={() => router.push({ pathname: '/add', params: { mode: 'paste' } })} style={{ marginTop: 10 }} />
      </Card>

      <Card>
        <Label style={{ marginBottom: 12 }}>Notifications</Label>
        <Row label="Morning budget & night report" value={settings.dailyOn} onChange={(v) => updateSettings({ dailyOn: v })} />
        {Platform.OS === 'android' ? (
          <Row label="Ping me on every payment" value={settings.txnAlertsOn} onChange={(v) => updateSettings({ txnAlertsOn: v })} />
        ) : null}
        <TimeRow label="Morning" h={settings.morningH} m={settings.morningM} onChange={(h, m) => updateSettings({ morningH: h, morningM: m })} />
        <TimeRow label="Night report" h={settings.nightH} m={settings.nightM} onChange={(h, m) => updateSettings({ nightH: h, nightM: m })} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button title="Test ☀️" kind="ghost" onPress={() => test('morning')} style={{ flex: 1, paddingHorizontal: 8 }} />
          <Button title="Test 🌙" kind="ghost" onPress={() => test('night')} style={{ flex: 1, paddingHorizontal: 8 }} />
          {smsSupported ? <Button title="Test 💸" kind="ghost" onPress={() => test('txn')} style={{ flex: 1, paddingHorizontal: 8 }} /> : null}
        </View>
      </Card>

      <Card>
        <Label style={{ marginBottom: 12 }}>Your data</Label>
        <Muted style={{ marginBottom: 12 }}>Everything is stored only on this phone. Export a CSV for Excel / Google Sheets or as a backup.</Muted>
        <Button title="Export CSV" kind="ghost" onPress={exportCsv} />
        <Button title="Delete all data" kind="danger" onPress={wipe} style={{ marginTop: 10 }} />
      </Card>
    </Screen>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
      <Text style={{ color: C.text, flex: 1, fontWeight: '600' }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.lime }} />
    </View>
  );
}

function TimeRow({ label, h, m, onChange }: { label: string; h: number; m: number; onChange: (h: number, m: number) => void }) {
  const step = (d: number) => {
    const t = (h * 60 + m + d + 1440) % 1440;
    onChange(Math.floor(t / 60), t % 60);
  };
  const disp = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
      <Text style={{ color: C.text, flex: 1, fontWeight: '600' }}>{label}</Text>
      <Pressable onPress={() => step(-15)} hitSlop={8} style={stepBtn}>
        <Text style={{ color: C.text, fontSize: 18 }}>−</Text>
      </Pressable>
      <Text style={{ color: C.lime, ...num, width: 86, textAlign: 'center', fontWeight: '700' }}>{disp}</Text>
      <Pressable onPress={() => step(15)} hitSlop={8} style={stepBtn}>
        <Text style={{ color: C.text, fontSize: 18 }}>+</Text>
      </Pressable>
    </View>
  );
}
const stepBtn = { width: 34, height: 34, borderRadius: 17, backgroundColor: C.card2, alignItems: 'center' as const, justifyContent: 'center' as const };

/** Second auto source: payment notifications (PhonePe, Google Pay, RCS bank alerts in Google Messages…). */
function NotificationAccessRow() {
  useStore();
  // Re-check whenever the app comes back to the front (e.g. from Android's Notification access page).
  const [, setTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setTick((n) => n + 1));
    return () => sub.remove();
  }, []);
  const on = hasNotificationAccess();
  const hidden = on && notificationsHidden();
  return (
    <View style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderColor: C.line }}>
      <Text style={{ color: on ? C.lime : C.text, fontWeight: '800', fontSize: 16 }}>
        {on ? '● Reading payment notifications' : 'Payment notifications'}
      </Text>
      <Muted style={{ marginTop: 4, marginBottom: 12 }}>
        {on
          ? 'Also catches payments from PhonePe, Google Pay, Paytm, CRED, bank apps and RCS bank alerts in Google Messages. Notifications from every other app are ignored.'
          : "Catches payments that never arrive as a plain SMS: RCS bank alerts in Google Messages and notifications from PhonePe, Google Pay, Paytm, CRED and bank apps. Only those apps are read; everything stays on this phone."}
      </Muted>
      <Button
        title={on ? 'Manage notification access' : 'Turn on notification access'}
        kind={on ? 'ghost' : 'primary'}
        onPress={openNotificationAccess}
      />
      {hidden ? (
        <View style={{ backgroundColor: '#2A1416', borderRadius: R.m, padding: 12, marginTop: 12 }}>
          <Text style={{ color: C.coral, fontWeight: '800' }}>Android is hiding bank alerts from Burn Rate</Text>
          <Muted style={{ fontSize: 12, marginTop: 4 }}>
            Android 15+ blanks out notifications that look like they contain codes, so payments can’t be read. It can only be
            allowed from a computer over USB, once: see “Notification reading” in the README.
          </Muted>
        </View>
      ) : null}
      {!on ? (
        <Muted style={{ fontSize: 12, marginTop: 8 }}>
          Android will show a warning because this permission is powerful. Turn on “Burn Rate payment tracking”, then come back.
        </Muted>
      ) : null}
    </View>
  );
}
