import { useMemo, useState } from 'react';
import { ScrollView, SectionList, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@/data/store';
import { allTxns, type Txn } from '@/data/db';
import { CATEGORIES, type CategoryId } from '@/lib/categories';
import { dateLabel, dayKey, inr } from '@/lib/format';
import { Chip, Empty, TxnRow, s } from '@/ui/components';
import { C, R } from '@/ui/theme';

export default function History() {
  const { version } = useStore();
  const params = useLocalSearchParams<{ category?: string }>();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<CategoryId | null>((params.category as CategoryId) ?? null);
  // Opened again from "Where it went" with another category: follow it.
  const [lastParam, setLastParam] = useState(params.category);
  if (params.category !== lastParam) {
    setLastParam(params.category);
    if (params.category) setCat(params.category as CategoryId);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => allTxns(), [version]);

  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = all.filter(
      (t) =>
        (!cat || t.category === cat) &&
        (!needle || t.merchant.toLowerCase().includes(needle) || t.note.toLowerCase().includes(needle) || String(t.amount).includes(needle)),
    );
    const groups = new Map<string, Txn[]>();
    for (const t of list) {
      const k = dayKey(t.ts);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(t);
    }
    return [...groups.values()].map((data) => ({
      title: dateLabel(data[0].ts),
      total: data.filter((t) => t.type === 'debit' && !t.excluded).reduce((a, t) => a + t.amount, 0),
      data,
    }));
  }, [all, q, cat]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: 18 }}>
        <Text style={[s.h1, { marginTop: 8, marginBottom: 12 }]}>History</Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search Swiggy, Amazon, ₹ amount…"
          placeholderTextColor={C.faint}
          style={{ backgroundColor: C.card, color: C.text, borderRadius: R.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 }}
        />
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 12 }}>
          <Chip label="All" active={!cat} onPress={() => setCat(null)} />
          {CATEGORIES.map((c) => (
            <Chip key={c.id} label={`${c.emoji} ${c.label}`} active={cat === c.id} color={c.color} onPress={() => setCat(cat === c.id ? null : c.id)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(t) => String(t.id)}
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 100 }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, marginBottom: 2 }}>
            <Text style={{ color: C.muted, fontWeight: '800' }}>{section.title}</Text>
            <Text style={{ color: C.muted }}>{inr(section.total)}</Text>
          </View>
        )}
        renderItem={({ item }) => <TxnRow t={item} onPress={() => router.push({ pathname: '/add', params: { id: String(item.id) } })} />}
        ListEmptyComponent={<Empty title="No transactions" body={q || cat ? 'Nothing matches that filter.' : 'Your payments will show up here.'} />}
      />
    </SafeAreaView>
  );
}
