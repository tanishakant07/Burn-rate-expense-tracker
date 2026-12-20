import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '@/data/store';
import { monthStats } from '@/data/stats';
import { CATEGORY_MAP } from '@/lib/categories';
import { inr, inrShort, MONTHS } from '@/lib/format';
import { Card, Empty, Label, Muted, Screen, s } from '@/ui/components';
import { C, num } from '@/ui/theme';

export default function Insights() {
  const { settings, version } = useStore();
  const now = new Date();
  const [offset, setOffset] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const m = useMemo(() => monthStats(settings, month), [settings, version, offset]);

  const maxDay = Math.max(m.budget * 1.5, ...m.days.map((d) => d.spent), 1);
  const chartH = 140;
  const budgetY = (m.budget / maxDay) * chartH;
  const catTotal = m.categories.reduce((a, c) => a + c.total, 0) || 1;
  const subsTotal = m.subscriptions.reduce((a, t) => a + t.amount, 0);
  const subsNames = [...new Set(m.subscriptions.map((t) => t.merchant))];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 16 }}>
        <Text style={[s.h1, { flex: 1 }]}>Where it went</Text>
        <Pressable onPress={() => setOffset(offset - 1)} hitSlop={10} style={{ padding: 8 }}>
          <Text style={{ color: C.text, fontSize: 20 }}>‹</Text>
        </Pressable>
        <Text style={{ color: C.text, fontWeight: '800', width: 92, textAlign: 'center' }}>
          {MONTHS[month.getMonth()]} {month.getFullYear()}
        </Text>
        <Pressable onPress={() => offset < 0 && setOffset(offset + 1)} hitSlop={10} style={{ padding: 8, opacity: offset < 0 ? 1 : 0.3 }}>
          <Text style={{ color: C.text, fontSize: 20 }}>›</Text>
        </Pressable>
      </View>

      <Card>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Spent" value={inr(m.spent)} color={m.spent > m.pool ? C.coral : C.text} />
          <Stat label="Budget" value={inr(m.pool)} />
          <Stat label="Money in" value={inr(m.income)} color={C.lime} />
        </View>
        {m.excluded > 0 ? (
          <Muted style={{ marginTop: 10, fontSize: 12 }}>+ {inr(m.excluded)} in rent/EMI/investments, kept out of the daily budget.</Muted>
        ) : null}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Every day vs {inr(m.budget)}</Label>
          <Muted style={{ fontSize: 12 }}>
            <Text style={{ color: C.coral }}>{m.overDays} over</Text> · <Text style={{ color: C.lime }}>{m.underDays} under</Text>
          </Muted>
        </View>
        <View style={{ height: chartH, flexDirection: 'row', alignItems: 'flex-end', marginTop: 16 }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: budgetY, borderTopWidth: 1, borderStyle: 'dashed', borderColor: C.muted }} />
          {m.days.map((d) => (
            <View key={d.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: chartH }}>
              <View
                style={{
                  width: '62%',
                  minHeight: d.future ? 2 : 3,
                  height: (d.spent / maxDay) * chartH,
                  borderRadius: 3,
                  backgroundColor: d.future ? C.line : d.spent > m.budget ? C.coral : C.lime,
                }}
              />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Muted style={{ fontSize: 11 }}>1</Muted>
          <Muted style={{ fontSize: 11 }}>15</Muted>
          <Muted style={{ fontSize: 11 }}>{m.days.length}</Muted>
        </View>
      </Card>

      <Card>
        <Label>By category</Label>
        {m.categories.length === 0 ? (
          <Empty title="No spending yet" body="Categories appear once payments come in." />
        ) : (
          <>
            <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginVertical: 14 }}>
              {m.categories.map((c) => (
                <View key={c.id} style={{ flex: c.total, backgroundColor: c.color }} />
              ))}
            </View>
            {m.categories.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => router.push({ pathname: '/history', params: { category: c.id } })}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.color, marginRight: 10 }} />
                <Text style={{ color: C.text, fontWeight: '600', flex: 1 }}>
                  {c.emoji} {c.label} <Text style={{ color: C.faint }}>×{c.count}</Text>
                </Text>
                <Text style={{ color: C.muted, width: 44, textAlign: 'right', fontSize: 12 }}>{Math.round((c.total / catTotal) * 100)}%</Text>
                <Text style={{ color: C.text, ...num, width: 86, textAlign: 'right' }}>{inr(c.total)}</Text>
              </Pressable>
            ))}
          </>
        )}
      </Card>

      {m.merchants.length ? (
        <Card>
          <Label>Top places your money went</Label>
          {m.merchants.map((x, i) => (
            <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9 }}>
              <Text style={{ color: C.faint, width: 22, ...num }}>{i + 1}</Text>
              <Text style={{ color: C.text, flex: 1, fontWeight: '600' }} numberOfLines={1}>
                {CATEGORY_MAP[x.category]?.emoji} {x.name}
              </Text>
              <Muted style={{ fontSize: 12, marginRight: 10 }}>{x.count}×</Muted>
              <Text style={{ color: C.text, ...num }}>{inr(x.total)}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Label>Random UPI</Label>
          <Text style={{ color: C.blue, fontSize: 22, fontWeight: '800', marginTop: 6 }}>{inrShort(m.randomUpi)}</Text>
          <Muted style={{ fontSize: 12, marginTop: 4 }}>Payments to people & unknown VPAs</Muted>
        </Card>
        <Card style={{ flex: 1 }}>
          <Label>Subscriptions</Label>
          <Text style={{ color: '#9B7BFF', fontSize: 22, fontWeight: '800', marginTop: 6 }}>{inrShort(subsTotal)}</Text>
          <Muted style={{ fontSize: 12, marginTop: 4 }} >
            {subsNames.length ? subsNames.slice(0, 3).join(', ') : 'None detected this month'}
          </Muted>
        </Card>
      </View>
    </Screen>
  );
}

function Stat({ label, value, color = C.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Label style={{ fontSize: 10 }}>{label}</Label>
      <Text style={{ color, fontSize: 17, fontWeight: '800', marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}
