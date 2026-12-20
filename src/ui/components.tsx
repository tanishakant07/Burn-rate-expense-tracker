import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORY_MAP } from '@/lib/categories';
import { inr, timeLabel } from '@/lib/format';
import type { Txn } from '@/data/db';
import { C, R, num } from './theme';

export function Screen({ children, scroll = true, pad = true }: { children: ReactNode; scroll?: boolean; pad?: boolean }) {
  const inner = <View style={[pad && { paddingHorizontal: 18 }, { paddingBottom: 120 }]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          {inner}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}

export function Label({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.label, style]}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        kind === 'primary' && { backgroundColor: C.lime },
        kind === 'ghost' && { backgroundColor: C.card2 },
        kind === 'danger' && { backgroundColor: '#3A1717' },
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}>
      <Text style={[s.btnText, { color: kind === 'primary' ? C.limeInk : kind === 'danger' ? C.coral : C.text }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active && { backgroundColor: color ?? C.lime, borderColor: color ?? C.lime }]}>
      <Text style={[s.chipText, active && { color: C.limeInk }]}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string; prefix?: string }) {
  const { label, prefix, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Label style={{ marginBottom: 6 }}>{label}</Label> : null}
      <View style={s.field}>
        {prefix ? <Text style={s.prefix}>{prefix}</Text> : null}
        <TextInput placeholderTextColor={C.faint} style={[s.input, style]} {...rest} />
      </View>
    </View>
  );
}

/** Thick budget meter with a tick at 100%. Overflow shows in coral past the tick. */
export function Meter({ spent, budget, height = 14 }: { spent: number; budget: number; height?: number }) {
  const scale = Math.max(budget, spent) || 1;
  const within = Math.min(spent, budget) / scale;
  const over = Math.max(0, spent - budget) / scale;
  const tick = budget / scale;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: C.card2, overflow: 'hidden', flexDirection: 'row' }}>
      <View style={{ width: `${within * 100}%`, backgroundColor: spent > budget ? C.amber : C.lime }} />
      <View style={{ width: `${over * 100}%`, backgroundColor: C.coral }} />
      {spent > budget ? <View style={{ position: 'absolute', left: `${tick * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: C.bg }} /> : null}
    </View>
  );
}

export function TxnRow({ t, onPress, right }: { t: Txn; onPress?: () => void; right?: ReactNode }) {
  const cat = CATEGORY_MAP[t.category] ?? CATEGORY_MAP.other;
  const credit = t.type === 'credit';
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <View style={[s.emoji, { backgroundColor: cat.color + '22' }]}>
        <Text style={{ fontSize: 18 }}>{cat.emoji}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {t.merchant}
        </Text>
        <Text style={s.rowSub} numberOfLines={1}>
          {timeLabel(t.ts)} · {cat.label}
          {t.excluded ? ' · not in budget' : ''}
          {t.note ? ` · ${t.note}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[s.amount, { color: credit ? C.lime : t.excluded ? C.muted : C.text }]}>
          {credit ? '+' : '−'}
          {inr(t.amount).replace('−', '')}
        </Text>
        {right}
      </View>
    </Pressable>
  );
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28 }}>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{title}</Text>
      <Muted style={{ textAlign: 'center', marginTop: 6 }}>{body}</Muted>
    </View>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.l, padding: 18, marginBottom: 14 },
  h1: { color: C.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  label: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  muted: { color: C.muted, fontSize: 14, lineHeight: 20 },
  btn: { borderRadius: 999, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '800' },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12, marginRight: 8, marginBottom: 8 },
  chipText: { color: C.text, fontSize: 13, fontWeight: '600' },
  field: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card2, borderRadius: R.m, paddingHorizontal: 14 },
  prefix: { color: C.muted, fontSize: 18, marginRight: 4, fontWeight: '700' },
  input: { flex: 1, color: C.text, fontSize: 17, paddingVertical: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  emoji: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  rowSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  amount: { ...num, fontSize: 15, fontWeight: '700' },
});
