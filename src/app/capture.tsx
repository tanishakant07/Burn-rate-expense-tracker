import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@/data/store';
import { todayStats } from '@/data/stats';
import { inr } from '@/lib/format';
import { ingestSms, type IngestResult } from '@/services/ingest';
import { Button, Muted } from '@/ui/components';
import { C } from '@/ui/theme';

/**
 * Deep link target for the iPhone Shortcuts automation:
 *   burnrate://capture?sms=<URL-encoded message>
 * Parses the SMS, stores it and shows what's left for today.
 */
export default function Capture() {
  const { sms, from } = useLocalSearchParams<{ sms?: string; from?: string }>();
  const { settings, changed } = useStore();
  const [result, setResult] = useState<IngestResult | null>(null);
  const done = useRef<string | null>(null);

  useEffect(() => {
    // Guard against effects running twice for the same link (dev mode / re-render).
    if (!sms || done.current === sms) return;
    done.current = String(sms);
    const r = ingestSms(String(sms), String(from ?? ''), Date.now(), 'shortcut');
    setResult(r);
    if (r.status === 'added') changed();
  }, [sms, from, changed]);

  const t = todayStats(settings);
  const left = t.left;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center' }}>
      {!sms ? (
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '800' }}>No message received.</Text>
      ) : result?.status === 'added' ? (
        <View>
          <Text style={{ color: C.muted, fontWeight: '700' }}>LOGGED</Text>
          <Text style={{ color: result.txn.type === 'credit' ? C.lime : C.coral, fontSize: 54, fontWeight: '900', letterSpacing: -2 }}>
            {result.txn.type === 'credit' ? '+' : '−'}
            {inr(result.txn.amount)}
          </Text>
          <Text style={{ color: C.text, fontSize: 20, fontWeight: '700' }}>{result.txn.merchant}</Text>
          <Text style={{ color: left < 0 ? C.coral : C.lime, fontSize: 18, fontWeight: '800', marginTop: 24 }}>
            {left < 0 ? `${inr(-left)} over today's budget` : `${inr(left)} left of today's ${inr(t.budget)}`}
          </Text>
        </View>
      ) : result?.status === 'duplicate' ? (
        <View>
          <Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>Already logged 👍</Text>
          <Muted style={{ marginTop: 6 }}>This payment was captured before.</Muted>
        </View>
      ) : result ? (
        <View>
          <Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>Not a payment</Text>
          <Muted style={{ marginTop: 6 }}>Looked like an OTP, offer, reminder or a format I don’t know yet:</Muted>
          <Muted style={{ marginTop: 10, fontSize: 12 }}>{String(sms)}</Muted>
        </View>
      ) : null}
      <Button title="Done" onPress={() => router.replace('/')} style={{ marginTop: 36 }} />
      {result?.status === 'added' ? (
        <Button
          title="Fix category / amount"
          kind="ghost"
          onPress={() => router.replace({ pathname: '/add', params: { id: String(result.txn.id) } })}
          style={{ marginTop: 10 }}
        />
      ) : null}
    </SafeAreaView>
  );
}
