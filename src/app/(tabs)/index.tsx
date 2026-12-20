import { useMemo } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '@/data/store';
import { counts, todayStats } from '@/data/stats';
import { catchUpDaily, verdict } from '@/lib/budget';
import { greeting, inr, MONTHS } from '@/lib/format';
import { autoTracking, hasNotificationAccess, smsSupported } from '@/services/sms';
import { Card, Empty, Label, Meter, Muted, Screen, TxnRow, s } from '@/ui/components';
import { C, num } from '@/ui/theme';

export default function Today() {
  const { settings, version, sync, syncing } = useStore();
  const now = new Date();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useMemo(() => todayStats(settings, now), [settings, version]);
  const v = verdict(t.spent, t.budget, t.topCategory?.label);
  const over = t.left < 0;
  const autoOn = autoTracking();
  const notifOn = hasNotificationAccess();

  // Running tab: start from the budget and subtract each payment in time order.
  const ledger = useMemo(() => {
    const rows: { x: (typeof t.txns)[number]; left: number }[] = [];
    for (const x of [...t.txns].sort((a, b) => a.ts - b.ts)) {
      const prev = rows.length ? rows[rows.length - 1].left : t.budget;
      rows.push({ x, left: counts(x) ? prev - x.amount : prev });
    }
    return rows.reverse();
  }, [t]);

  const spentBeforeToday = t.monthSpent - t.spent;
  const smart = catchUpDaily(settings, spentBeforeToday, now);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 18 }}>
          <View style={{ flex: 1 }}>
            <Muted>
              {now.getDate()} {MONTHS[now.getMonth()]} · {greeting(now)}
              {settings.name ? `, ${settings.name}` : ''}
            </Muted>
            <Text style={s.h1}>Burn Rate 🔥</Text>
          </View>
          {smsSupported && autoOn ? (
            <Pressable onPress={sync} hitSlop={12} style={{ padding: 8 }}>
              {syncing ? <ActivityIndicator color={C.lime} /> : <Text style={{ color: C.lime, fontSize: 20 }}>↻</Text>}
            </Pressable>
          ) : null}
        </View>

        <Card style={{ backgroundColor: over ? '#2A1416' : C.card, paddingVertical: 22 }}>
          <Label>Today’s budget · {inr(t.budget)}</Label>
          <Text style={{ color: over ? C.coral : C.lime, fontSize: 52, fontWeight: '900', letterSpacing: -2, marginTop: 6 }}>
            {inr(Math.abs(t.left))}
          </Text>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: '700', marginTop: -4, marginBottom: 16 }}>
            {over ? 'over budget' : 'left to spend today'}
          </Text>
          <Meter spent={t.spent} budget={t.budget} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
            <Muted>
              Spent {inr(t.spent)} · {t.txns.filter(counts).length} payments
            </Muted>
            <Muted>{Math.round((t.spent / (t.budget || 1)) * 100)}%</Muted>
          </View>
          <View style={{ flexDirection: 'row', marginTop: 16, alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 22, marginRight: 10 }}>{v.emoji}</Text>
            <Text style={{ color: C.text, fontSize: 15, lineHeight: 21, flex: 1 }}>{v.line}</Text>
          </View>
        </Card>

        {autoOn && smsSupported && !notifOn ? (
          <Pressable onPress={() => router.push('/settings')}>
            <Card style={{ borderWidth: 1, borderColor: C.lime + '55' }}>
              <Text style={{ color: C.lime, fontWeight: '800', fontSize: 15 }}>Missing PhonePe / Google Pay payments? →</Text>
              <Muted style={{ marginTop: 4 }}>Turn on payment notifications to also catch RCS bank alerts and UPI app payments.</Muted>
            </Card>
          </Pressable>
        ) : null}

        {!autoOn ? (
          <Pressable onPress={() => router.push('/settings')}>
            <Card style={{ borderWidth: 1, borderColor: C.lime + '55', backgroundColor: C.card }}>
              <Text style={{ color: C.lime, fontWeight: '800', fontSize: 15 }}>
                {smsSupported ? 'Turn on auto-tracking →' : 'Set up auto-capture from bank SMS →'}
              </Text>
              <Muted style={{ marginTop: 4 }}>
                {smsSupported
                  ? 'Let the app read bank SMS so every UPI and card payment is logged by itself.'
                  : 'A 2-minute Shortcuts automation forwards bank SMS here automatically.'}
              </Muted>
            </Card>
          </Pressable>
        ) : null}

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Label>Today’s running tab</Label>
            <Label style={{ color: C.faint }}>left</Label>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }}>
            <Text style={{ color: C.muted, fontWeight: '700' }}>Morning budget</Text>
            <Text style={{ color: C.lime, ...num, fontWeight: '700' }}>{inr(t.budget)}</Text>
          </View>
          {ledger.length === 0 ? (
            <Empty title="Nothing spent yet" body={autoOn ? 'Payments show up here as your bank alerts arrive.' : 'Tap + to log a payment, or paste a bank SMS.'} />
          ) : (
            ledger.map(({ x, left }) => (
              <TxnRow
                key={x.id}
                t={x}
                onPress={() => router.push({ pathname: '/add', params: { id: String(x.id) } })}
                right={
                  counts(x) ? (
                    <Text style={{ color: left < 0 ? C.coral : C.muted, fontSize: 11, ...num, marginTop: 2 }}>{inr(left)}</Text>
                  ) : null
                }
              />
            ))
          )}
        </Card>

        <Card>
          <Label>{MONTHS[now.getMonth()]} so far</Label>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 8 }}>
            <Text style={{ color: C.text, fontSize: 26, fontWeight: '800' }}>{inr(t.monthSpent)}</Text>
            <Muted style={{ marginLeft: 6 }}>of {inr(t.monthPool)}</Muted>
          </View>
          <View style={{ marginVertical: 12 }}>
            <Meter spent={t.monthSpent} budget={t.monthPool} height={8} />
          </View>
          <Muted>
            {t.daysLeft} days left. To finish the month on budget, keep each remaining day under{' '}
            <Text style={{ color: smart < t.budget ? C.amber : C.lime, fontWeight: '800' }}>{inr(smart)}</Text>.
          </Muted>
          {t.monthIncome > 0 ? <Muted style={{ marginTop: 6 }}>Money in this month: {inr(t.monthIncome)}</Muted> : null}
        </Card>
      </Screen>

      <Pressable
        onPress={() => router.push('/add')}
        style={({ pressed }) => ({
          position: 'absolute',
          right: 20,
          bottom: 24,
          width: 60,
          height: 60,
          borderRadius: 30,
          backgroundColor: C.lime,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.8 : 1,
          elevation: 6,
        })}>
        <Text style={{ fontSize: 32, color: C.limeInk, marginTop: -2, fontWeight: '600' }}>+</Text>
      </Pressable>
    </View>
  );
}
