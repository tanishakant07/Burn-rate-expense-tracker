import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '@/data/store';
import { deleteTxn, getTxn, insertTxn, saveRule, updateTxn } from '@/data/db';
import { CATEGORIES, categorize, type CategoryId } from '@/lib/categories';
import { inr } from '@/lib/format';
import { parseSms } from '@/lib/parser';
import { ingestMany } from '@/services/ingest';
import { Button, Chip, Field, Label, Muted, s } from '@/ui/components';
import { C, R } from '@/ui/theme';

const DAY = 86400000;

export default function AddScreen() {
  const params = useLocalSearchParams<{ id?: string; mode?: string }>();
  const editing = params.id ? getTxn(Number(params.id)) : null;
  const { changed } = useStore();
  const [mode, setMode] = useState<'manual' | 'paste'>(params.mode === 'paste' ? 'paste' : 'manual');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 }}>
          <Text style={[s.h1, { flex: 1, fontSize: 24 }]}>{editing ? 'Edit payment' : 'Add payment'}</Text>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={{ color: C.muted, fontSize: 16, fontWeight: '700' }}>Close</Text>
          </Pressable>
        </View>
        {!editing ? (
          <View style={{ flexDirection: 'row', marginHorizontal: 18, backgroundColor: C.card, borderRadius: 999, padding: 4, marginBottom: 10 }}>
            {(['manual', 'paste'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={{ flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center', backgroundColor: mode === m ? C.card2 : 'transparent' }}>
                <Text style={{ color: mode === m ? C.text : C.muted, fontWeight: '700' }}>{m === 'manual' ? 'Type it in' : 'Paste bank SMS'}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 60 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {mode === 'paste' && !editing ? <PasteForm onDone={changed} /> : <ManualForm editingId={editing?.id} onDone={changed} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ManualForm({ editingId, onDone }: { editingId?: number; onDone: () => void }) {
  const t = editingId ? getTxn(editingId) : null;
  const [amount, setAmount] = useState(t ? String(t.amount) : '');
  const [merchant, setMerchant] = useState(t?.merchant ?? '');
  const [type, setType] = useState<'debit' | 'credit'>(t?.type ?? 'debit');
  const [category, setCategory] = useState<CategoryId | null>(t?.category ?? null);
  const [note, setNote] = useState(t?.note ?? '');
  const [excluded, setExcluded] = useState(!!t?.excluded);
  const [dayOffset, setDayOffset] = useState(0);
  const [remember, setRemember] = useState(true);
  const [missing, setMissing] = useState(false);

  const guessed = useMemo(() => categorize(merchant), [merchant]);
  const cat: CategoryId = type === 'credit' ? 'income' : (category ?? guessed);
  const value = Number(amount.replace(/[,₹\s]/g, ''));
  const valid = value > 0;
  // "Where" is optional: an unnamed payment is called after its category.
  const name = merchant.trim() || (CATEGORIES.find((c) => c.id === cat)?.label ?? 'Payment');

  const save = () => {
    // Say what's missing instead of a button that silently does nothing.
    if (!valid) return setMissing(true);
    if (t) {
      updateTxn(t.id, { amount: value, merchant: name, type, category: cat, note: note.trim(), excluded: excluded ? 1 : 0 });
      if (remember && merchant.trim() && (cat !== t.category || excluded !== !!t.excluded)) saveRule(merchant, cat, excluded ? 1 : 0);
    } else {
      const now = new Date();
      const ts = now.getTime() - dayOffset * DAY;
      insertTxn({
        amount: value,
        type,
        merchant: name,
        category: cat,
        note: note.trim(),
        account: null,
        bank: null,
        source: 'manual',
        raw: null,
        hash: null,
        ts,
        excluded: excluded ? 1 : 0,
      });
    }
    onDone();
    router.back();
  };

  const remove = () =>
    Alert.alert('Delete this payment?', `${t!.merchant} · ${inr(t!.amount)}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteTxn(t!.id);
          onDone();
          router.back();
        },
      },
    ]);

  return (
    <View>
      <View style={{ flexDirection: 'row', marginBottom: 16 }}>
        <Chip label="− Money out" active={type === 'debit'} onPress={() => setType('debit')} />
        <Chip label="+ Money in" active={type === 'credit'} onPress={() => setType('credit')} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: R.l, paddingHorizontal: 18, marginBottom: 16 }}>
        <Text style={{ color: C.muted, fontSize: 34, fontWeight: '800' }}>₹</Text>
        <TextInput
          value={amount}
          onChangeText={(v) => {
            setAmount(v);
            setMissing(false);
          }}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={C.faint}
          autoFocus={!t}
          style={{ flex: 1, color: C.text, fontSize: 44, fontWeight: '900', paddingVertical: 14, marginLeft: 6 }}
        />
      </View>
      {missing ? <Text style={{ color: C.coral, fontWeight: '700', marginTop: -6, marginBottom: 12 }}>Enter an amount first</Text> : null}
      <Field label="Where / to whom (optional)" value={merchant} onChangeText={setMerchant} placeholder="Starbucks, Blinkit, Rahul…" />

      {type === 'debit' ? (
        <>
          <Label style={{ marginBottom: 8 }}>Category {category == null && merchant ? '(auto)' : ''}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
            {CATEGORIES.filter((c) => c.id !== 'income').map((c) => (
              <Chip key={c.id} label={`${c.emoji} ${c.label}`} active={cat === c.id} color={c.color} onPress={() => setCategory(c.id)} />
            ))}
          </View>
        </>
      ) : null}

      {!t ? (
        <>
          <Label style={{ marginBottom: 8 }}>When</Label>
          <View style={{ flexDirection: 'row', marginBottom: 12 }}>
            {['Today', 'Yesterday', '2 days ago'].map((l, i) => (
              <Chip key={l} label={l} active={dayOffset === i} onPress={() => setDayOffset(i)} />
            ))}
          </View>
        </>
      ) : (
        <Muted style={{ marginBottom: 12 }}>{new Date(t.ts).toLocaleString()} · via {({ sms: 'bank SMS', notif: 'notification', manual: 'added by hand', shortcut: 'iPhone Shortcut', paste: 'pasted SMS' } as const)[t.source] ?? t.source}</Muted>
      )}

      <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Team lunch, birthday gift…" />

      {type === 'debit' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontWeight: '700' }}>Don’t count in daily budget</Text>
            <Muted style={{ fontSize: 12 }}>For rent, EMIs, moving money between your own accounts.</Muted>
          </View>
          <Switch value={excluded} onValueChange={setExcluded} trackColor={{ true: C.lime }} />
        </View>
      ) : null}

      {t ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ color: C.text, fontWeight: '700', flex: 1 }}>Always do this for “{merchant || t.merchant}”</Text>
          <Switch value={remember} onValueChange={setRemember} trackColor={{ true: C.lime }} />
        </View>
      ) : null}

      {t?.raw ? (
        <View style={{ backgroundColor: C.card, borderRadius: R.m, padding: 12, marginBottom: 16 }}>
          <Label style={{ marginBottom: 6 }}>Original SMS</Label>
          <Text style={{ color: C.muted, fontSize: 12 }}>{t.raw}</Text>
        </View>
      ) : null}

      <Button title={t ? 'Save changes' : 'Add payment'} onPress={save} style={{ marginTop: 6 }} />
      {missing ? <Text style={{ color: C.coral, fontWeight: '700', textAlign: 'center', marginTop: 8 }}>Enter an amount above to save</Text> : null}
      {t ? <Button title="Delete" kind="danger" onPress={remove} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

function PasteForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  const chunks = text.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  const previews = chunks.map((c) => parseSms(c, '', 'preview', { from: 'paste' }));

  const paste = async () => setText(await Clipboard.getStringAsync());

  const add = () => {
    const r = ingestMany(text, 'paste');
    onDone();
    Alert.alert(
      r.added.length ? `Added ${r.added.length} payment${r.added.length > 1 ? 's' : ''}` : 'Nothing new added',
      [r.duplicates ? `${r.duplicates} already logged.` : '', r.ignored ? `${r.ignored} didn't look like a bank transaction.` : '']
        .filter(Boolean)
        .join(' ') || undefined,
      [{ text: 'OK', onPress: () => router.back() }],
    );
  };

  return (
    <View>
      <Muted style={{ marginBottom: 12 }}>
        Copy a bank / UPI SMS from Messages and paste it here. You can paste several at once — leave an empty line between them.
      </Muted>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        placeholder={'Sent Rs.250.00 From HDFC Bank A/C *1234 To STARBUCKS On 20/12/26 Ref 1234…'}
        placeholderTextColor={C.faint}
        style={{ backgroundColor: C.card, color: C.text, borderRadius: R.m, padding: 14, minHeight: 150, textAlignVertical: 'top', fontSize: 14 }}
      />
      <Button title="Paste from clipboard" kind="ghost" onPress={paste} style={{ marginTop: 12 }} />
      {previews.length ? (
        <View style={{ marginTop: 18 }}>
          <Label style={{ marginBottom: 8 }}>What I understood</Label>
          {previews.map((p, i) => (
            <View key={i} style={{ backgroundColor: C.card, borderRadius: R.m, padding: 12, marginBottom: 8 }}>
              {p ? (
                <Text style={{ color: C.text, fontWeight: '700' }}>
                  {p.type === 'debit' ? '−' : '+'}
                  {inr(p.amount)} · {p.merchant} <Text style={{ color: C.muted, fontWeight: '400' }}>({CATEGORIES.find((c) => c.id === p.category)?.label})</Text>
                </Text>
              ) : (
                <Text style={{ color: C.coral }}>Not a bank transaction (OTP, offer, points, reminder or unknown format)</Text>
              )}
            </View>
          ))}
        </View>
      ) : null}
      <Button title="Add" onPress={add} disabled={!previews.some(Boolean)} style={{ marginTop: 12 }} />
    </View>
  );
}
