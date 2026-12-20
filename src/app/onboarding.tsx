import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@/data/store';
import { txnsBetween } from '@/data/db';
import { startOfMonth } from '@/data/stats';
import { dailyBudget } from '@/lib/budget';
import { inr } from '@/lib/format';
import { ensureNotificationPermission } from '@/services/notify';
import { requestSmsPermission, smsSupported, syncInbox } from '@/services/sms';
import { Button, Field, Muted } from '@/ui/components';
import { C } from '@/ui/theme';
import { IosShortcutGuide } from '@/ui/IosShortcutGuide';

export default function Onboarding() {
  const { settings, updateSettings, changed } = useStore();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<number | null>(null);
  const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0;

  const finish = async () => {
    await ensureNotificationPermission().catch(() => false);
    updateSettings({ onboarded: true });
    changed();
    router.replace('/');
  };

  const allowSms = async () => {
    setBusy(true);
    const ok = await requestSmsPermission();
    if (ok) {
      await syncInbox({ fromMonthStart: true });
      // Count what's in the DB rather than what this call added: the app's own
      // foreground sync may have imported the same SMS a moment earlier.
      setImported(txnsBetween(startOfMonth(), Date.now() + 60000)
        .filter((t) => t.source === 'sms' || t.source === 'notif').length);
    }
    setBusy(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View style={{ flexDirection: 'row', marginBottom: 28 }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, marginRight: 6, backgroundColor: i <= step ? C.lime : C.line }} />
            ))}
          </View>

          {step === 0 ? (
            <View>
              <Text style={{ fontSize: 52 }}>🔥</Text>
              <Text style={{ color: C.text, fontSize: 38, fontWeight: '900', letterSpacing: -1, marginTop: 12 }}>Burn Rate</Text>
              <Text style={{ color: C.lime, fontSize: 18, fontWeight: '800', marginTop: 4 }}>Find out where your salary goes.</Text>
              <Text style={{ color: C.muted, fontSize: 17, lineHeight: 25, marginTop: 14 }}>
                Every morning you get a daily budget. Every coffee, Blinkit and Swiggy order is subtracted as your bank SMS arrive. Every night
                you find out how badly you behaved.
              </Text>
              <Text style={{ color: C.muted, fontSize: 15, lineHeight: 22, marginTop: 14 }}>
                No bank login. No server. Everything stays on this phone.
              </Text>
              <Button title="Let's find out →" onPress={() => setStep(1)} style={{ marginTop: 32 }} />
            </View>
          ) : null}

          {step === 1 ? (
            <View>
              <Text style={{ color: C.text, fontSize: 30, fontWeight: '900', marginBottom: 18 }}>What comes in?</Text>
              <Field label="What should we call you?" value={settings.name} onChangeText={(v) => updateSettings({ name: v })} placeholder="Optional" />
              <Field
                label="Monthly take-home salary"
                prefix="₹"
                keyboardType="number-pad"
                value={String(settings.income || '')}
                onChangeText={(v) => updateSettings({ income: num(v) })}
              />
              <Field
                label="Fixed costs: rent, EMIs, SIPs (optional)"
                prefix="₹"
                keyboardType="number-pad"
                value={String(settings.fixed || '')}
                onChangeText={(v) => updateSettings({ fixed: num(v) })}
                placeholder="0"
              />
              <Field
                label="Want to save each month (optional)"
                prefix="₹"
                keyboardType="number-pad"
                value={String(settings.savings || '')}
                onChangeText={(v) => updateSettings({ savings: num(v) })}
                placeholder="0"
              />
              <View style={{ backgroundColor: C.card, borderRadius: 20, padding: 18, marginTop: 6 }}>
                <Muted>Your daily budget</Muted>
                <Text style={{ color: C.lime, fontSize: 40, fontWeight: '900' }}>{inr(dailyBudget(settings))}</Text>
                <Muted style={{ fontSize: 13 }}>That’s what you can spend every day and still hit your goal.</Muted>
              </View>
              <Button title="Next →" onPress={() => setStep(2)} disabled={settings.income <= 0} style={{ marginTop: 24 }} />
            </View>
          ) : null}

          {step === 2 ? (
            <View>
              <Text style={{ color: C.text, fontSize: 30, fontWeight: '900', marginBottom: 12 }}>Track it automatically</Text>
              {smsSupported ? (
                <>
                  <Muted style={{ marginBottom: 18 }}>
                    Allow SMS access and every bank / UPI / card alert becomes a transaction by itself, even when the app is closed. OTPs,
                    offers and personal chats are ignored. Nothing is uploaded anywhere.
                  </Muted>
                  {imported == null ? (
                    <Button title={busy ? 'Reading this month…' : 'Allow SMS access'} onPress={allowSms} disabled={busy} />
                  ) : (
                    <Text style={{ color: C.lime, fontSize: 18, fontWeight: '800' }}>
                      ✓ Found {imported} payment{imported === 1 ? '' : 's'} from this month
                    </Text>
                  )}
                </>
              ) : (
                <IosShortcutGuide />
              )}
              <Button title="Start tracking" onPress={finish} style={{ marginTop: 24 }} />
              <Muted style={{ textAlign: 'center', marginTop: 10, fontSize: 12 }}>
                We’ll ask for notifications next: one in the morning, one at night.
              </Muted>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
