import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Button, PrimaryButton, IconButton, Group, Row, Empty, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { TOPICS, NUTRITION_NOTE, NO_PHOTO_RECOGNITION, type Topic } from '../data/nutrition';
import { FoodError, FOOD_ERROR, NUTRIENT_ROWS, fmtNutrient, lookupBarcode, searchFoods, validBarcode, HALAL_LABEL, HALAL_NOTE, type Food, type Halal } from '../lib/food';
import { MEAL_ERROR, SLOT_LABEL, deleteMeal, mealsByDay, saveMeal, type Meal, type MealFood, type MealSlot } from '../lib/meals';
import { loadBarcodeScanner } from '../lib/loadCamera';

type Tab = 'learn' | 'lookup' | 'meals';
type View_ = { v: 'main' } | { v: 'topic'; id: string } | { v: 'food'; food: Food } | { v: 'meal'; meal: Meal | null; add?: MealFood };
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

export default function NutritionHub({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('learn');
  const [view, setView] = useState<View_>({ v: 'main' });
  useEffect(() => { if (visible) setView({ v: 'main' }); }, [visible]);
  const back = () => setView({ v: 'main' });
  const onRequestClose = () => (view.v === 'main' ? onClose() : back());

  let body: React.ReactNode;
  if (view.v === 'topic') body = <TopicView t={TOPICS.find((x) => x.id === view.id)!} onBack={back} />;
  else if (view.v === 'food') body = <FoodView f={view.food} onBack={back} onAdd={() => setView({ v: 'meal', meal: null, add: { name: view.food.brand ? `${view.food.name} (${view.food.brand})` : view.food.name, code: view.food.code } })} />;
  else if (view.v === 'meal') body = <MealEditor meal={view.meal} add={view.add} onDone={() => { setTab('meals'); back(); }} />;
  else body = (
    <View style={{ flex: 1 }}>
      <View style={s.header}>
        <Text style={[type.display, { flex: 1 }]}>Food</Text>
        <IconButton icon="close" label="Close" onPress={onClose} />
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: space.md }}><Segmented options={[['learn', 'Learn'], ['lookup', 'Look up'], ['meals', 'My meals']]} value={tab} onChange={setTab} /></View>
      {tab === 'learn' && <Learn onOpen={(id) => setView({ v: 'topic', id })} />}
      {tab === 'lookup' && <Lookup onOpen={(food) => setView({ v: 'food', food })} />}
      {tab === 'meals' && <Meals onEdit={(meal) => setView({ v: 'meal', meal })} />}
    </View>
  );
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onRequestClose}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>{body}</SafeAreaView></Screen>
    </Modal>
  );
}

/* ---------------- Learn ---------------- */
function Learn({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={[type.caption, { marginBottom: space.md }]}>What the main parts of food do, in plain words. No rules, no targets.</Text>
      <Group>{TOPICS.map((t) => <Row key={t.id} icon={t.icon as any} title={t.title} subtitle={t.summary} onPress={() => onOpen(t.id)} />)}</Group>
      <Text style={[type.small, { marginTop: space.md }]}>{NUTRITION_NOTE}</Text>
    </ScrollView>
  );
}
function TopicView({ t, onBack }: { t: Topic; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Food" title={t.title} />
      <Text style={[type.body, { fontSize: 18, lineHeight: 26 }]}>{t.summary}</Text>
      {t.sections.map((x) => (<View key={x.heading} style={{ marginTop: space.lg }}>
        <Text style={type.title}>{x.heading}</Text>
        <Text style={[type.body, { color: colors.textDim, marginTop: 6 }]}>{x.body}</Text>
      </View>))}
      <Heading title="Found in" style={{ marginTop: space.xl }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{t.foundIn.map((f) => <Pill key={f} label={f} tone="neutral" />)}</View>
      <Text style={[type.small, { marginTop: space.xl }]}>{NUTRITION_NOTE}</Text>
    </ScrollView>
  );
}

/* ---------------- Look up ---------------- */
function Lookup({ onOpen }: { onOpen: (f: Food) => void }) {
  const [q, setQ] = useState(''); const [code, setCode] = useState('');
  const [results, setResults] = useState<Food[] | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);
  const Scanner = scan ? loadBarcodeScanner() : null;
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(null); try { await fn(); } catch (e) { if (alive.current) setErr(e instanceof FoodError ? e.message : FOOD_ERROR.server); } finally { if (alive.current) setBusy(false); } };
  const search = () => run(async () => { const r = await searchFoods(q); if (alive.current) setResults(r); });
  const byCode = (c: string) => run(async () => { const f = await lookupBarcode(c); if (alive.current) onOpen(f); });
  return (<>
    <FlatList
      data={results ?? []} keyExtractor={(f, i) => f.code || String(i)} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View>
        <Field label="Search foods" value={q} onChangeText={setQ} placeholder="e.g. oat milk, peanut butter" returnKeyType="search" onSubmitEditing={search} autoCorrect={false} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Search" icon="search" variant="primary" onPress={q.trim().length >= 2 && !busy ? search : undefined} /></View>
          <View style={{ flex: 1 }}><Button label="Scan barcode" icon="barcode-outline" onPress={busy ? undefined : () => setScan(true)} /></View>
        </View>
        {scan && !Scanner && <View style={{ marginTop: space.md }}><Notice text="The barcode scanner needs the full app build (it uses the camera). You can type the barcode digits below instead." tone="accent" /></View>}
        <View style={{ marginTop: space.md, flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Or type a barcode" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={14}
            error={code.length >= 8 && !validBarcode(code) ? 'That does not look like a valid barcode.' : undefined} /></View>
          <View style={{ marginBottom: 16 }}><Button label="Look up" size="sm" onPress={validBarcode(code) && !busy ? () => byCode(code) : undefined} /></View>
        </View>
        {busy && <View style={{ paddingVertical: space.md }}><ActivityIndicator color={colors.ink} /></View>}
        {err && <View style={{ marginBottom: space.md }}><Notice text={err} /></View>}
        {results && !busy && <Text style={[type.small, { marginBottom: 8 }]}>{results.length ? `${results.length} results from Open Food Facts` : 'Nothing found. Try a simpler word, or write the food in a meal note.'}</Text>}
      </View>}
      renderItem={({ item, index }) => (
        <Pressable onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={`${item.name}${item.brand ? `, ${item.brand}` : ''}`}
          style={({ pressed }) => [s.result, index === 0 && s.first, index === (results?.length ?? 0) - 1 && s.last, pressed && { backgroundColor: colors.surfaceHigher }]}>
          <View style={{ flex: 1 }}>
            <Text style={type.body} numberOfLines={1}>{item.name}</Text>
            <Text style={type.caption} numberOfLines={1}>{[item.brand, item.quantity].filter(Boolean).join(', ') || 'No brand listed'}</Text>
          </View>
          {item.halal.status === 'certified' ? <Pill label="Halal" tone="success" /> : item.halal.status === 'not_halal' ? <Pill label="Not halal" tone="warning" /> : null}
          {item.completeness !== 'listed' && <Pill label={item.completeness === 'none' ? 'No nutrition data' : 'Partly listed'} tone="neutral" />}
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        </Pressable>
      )}
      ListFooterComponent={<View>
        <Text style={[type.small, { marginTop: space.lg }]}>Food data comes from Open Food Facts, a free database written by volunteers. It can be incomplete or out of date, so check the packaging. Searches go to Open Food Facts; nothing about you is sent.</Text>
        <Text style={[type.small, { marginTop: 8 }]}>{NO_PHOTO_RECOGNITION}</Text>
      </View>}
    />
    {Scanner && <Scanner onClose={() => setScan(false)} onCode={(c: string) => { setScan(false); setCode(c); byCode(c); }} />}
  </>);
}

function FoodView({ f, onBack, onAdd }: { f: Food; onBack: () => void; onAdd: () => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Look up" />
      <Text style={type.display}>{f.name}</Text>
      <Text style={[type.caption, { marginTop: 4 }]}>{[f.brand, f.quantity, f.code ? `Barcode ${f.code}` : undefined].filter(Boolean).join('  |  ')}</Text>
      <HalalCard h={f.halal} />
      {f.notes.length > 0 && <View style={{ marginTop: space.md }}><Notice text={f.notes.join(' ')} tone="accent" icon="information-circle" /></View>}
      <View style={s.table}>
        <View style={s.tRow}><Text style={[type.small, { flex: 1.4 }]}>Nutrition</Text><Text style={[type.small, s.tCell]}>Per 100 g</Text>{f.perServing && <Text style={[type.small, s.tCell]} numberOfLines={1}>Per serving{f.servingSize ? ` (${f.servingSize})` : ''}</Text>}</View>
        {NUTRIENT_ROWS.map((r) => {
          const a = f.per100g[r.key], b = f.perServing?.[r.key];
          return (
            <View key={r.key} style={s.tRow}>
              <Text style={[type.body, { flex: 1.4 }, r.label.startsWith('of which') && { color: colors.textDim, paddingLeft: 12, fontSize: 15 }]}>{r.label}</Text>
              <Text style={[s.tVal, a === undefined && s.missing]}>{fmtNutrient(a, r.unit)}</Text>
              {f.perServing && <Text style={[s.tVal, b === undefined && s.missing]}>{fmtNutrient(b, r.unit)}</Text>}
            </View>
          );
        })}
      </View>
      {f.allergens.length > 0 && <><Heading title="Allergens" style={{ marginTop: space.lg }} /><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{f.allergens.map((a) => <Pill key={a} label={a} tone="warning" />)}</View></>}
      {f.traces.length > 0 && <Text style={[type.caption, { marginTop: 8 }]}>May contain: {f.traces.join(', ')}</Text>}
      {f.allergens.length === 0 && <Text style={[type.caption, { marginTop: space.lg }]}>No allergens are listed for this product in the database. That does not mean it has none: always check the packaging.</Text>}
      {f.ingredients && <><Heading title="Ingredients" style={{ marginTop: space.lg }} /><Text style={[type.body, { color: colors.textDim }]}>{f.ingredients}</Text></>}
      <View style={{ marginTop: space.xl }}><PrimaryButton label="Add to a meal note" icon="add" onPress={onAdd} /></View>
      <Text style={[type.small, { marginTop: space.md }]}>From Open Food Facts. Values are what the product lists; nothing here is a recommendation.</Text>
    </ScrollView>
  );
}

const HALAL_STYLE: Record<Halal['status'], { icon: any; color: string; bg: string }> = {
  certified: { icon: 'checkmark-circle', color: colors.success, bg: 'rgba(10,115,64,0.08)' },
  not_halal: { icon: 'close-circle', color: colors.danger, bg: 'rgba(180,35,24,0.07)' },
  check: { icon: 'alert-circle', color: colors.warning, bg: 'rgba(143,82,8,0.08)' },
  no_flags: { icon: 'ellipse-outline', color: colors.textDim, bg: colors.surface },
  unknown: { icon: 'help-circle-outline', color: colors.textDim, bg: colors.surface },
};
function HalalCard({ h }: { h: Halal }) {
  const st = HALAL_STYLE[h.status];
  return (
    <View style={[s.halal, { backgroundColor: st.bg }]} accessibilityLabel={`Halal guide: ${HALAL_LABEL[h.status]}. ${h.reasons.join(' ')}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={st.icon} size={22} color={st.color} />
        <Text style={[type.title, { color: st.color, flex: 1 }]}>{HALAL_LABEL[h.status]}</Text>
        <Text style={type.small}>Halal guide</Text>
      </View>
      {h.reasons.map((r) => <Text key={r} style={[type.caption, { marginTop: 4, color: colors.text }]}>{r}</Text>)}
      <Text style={[type.small, { marginTop: 8 }]}>{HALAL_NOTE}</Text>
    </View>
  );
}

/* ---------------- Meals ---------------- */
function Meals({ onEdit }: { onEdit: (m: Meal | null) => void }) {
  const { data } = useStore();
  const days = mealsByDay(data.meals ?? []);
  return (
    <FlatList data={days} keyExtractor={(d) => d.date} contentContainerStyle={s.page}
      ListHeaderComponent={<View style={{ marginBottom: space.md }}>
        <Text style={[type.caption, { marginBottom: space.md }]}>An optional note of what you ate. No counting, no totals, no targets. It stays on your phone (and your own cloud copy if sync is on), and you can delete any meal.</Text>
        <Button label="Add a meal" icon="add" variant="primary" onPress={() => onEdit(null)} />
      </View>}
      ListEmptyComponent={<Empty icon="restaurant-outline" title="No meals noted" body="Entirely optional. Some people like to note what they ate around training." />}
      renderItem={({ item }) => (
        <View style={{ marginBottom: space.md }}>
          <Text style={[type.label, { color: colors.textDim, marginBottom: 8 }]}>{item.date === ymd(Date.now()) ? 'Today' : nice(item.date)}</Text>
          <Group>{item.meals.map((m) => <Row key={m.id} title={SLOT_LABEL[m.slot]} subtitle={[m.foods.map((f) => f.name).join(', '), m.note].filter(Boolean).join('. ')} onPress={() => onEdit(m)} />)}</Group>
        </View>
      )} />
  );
}

function MealEditor({ meal, add, onDone }: { meal: Meal | null; add?: MealFood; onDone: () => void }) {
  const { mealAction } = useStore();
  const today = ymd(Date.now());
  const [date, setDate] = useState(meal?.date ?? today);
  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? (() => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; })());
  const [foods, setFoods] = useState<MealFood[]>(meal?.foods ?? (add ? [add] : []));
  const [name, setName] = useState(''); const [amount, setAmount] = useState('');
  const [note, setNote] = useState(meal?.note ?? '');
  const [err, setErr] = useState(''); const [confirm, setConfirm] = useState(false);
  const days = [0, 1, 2, 3, 4, 5, 6].map((k) => ymd(Date.now() - k * 86400000));
  const addFood = () => { if (!name.trim()) return; setFoods([...foods, { name: name.trim(), ...(amount.trim() ? { amount: amount.trim() } : {}) }]); setName(''); setAmount(''); };
  const save = () => { const r = mealAction((l) => saveMeal(l, { id: meal?.id, date, slot, foods, note }, Date.now())); if (r.ok) onDone(); else setErr(MEAL_ERROR[r.error]); };
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onDone} backLabel="Food" title={meal ? 'Edit meal' : 'Add a meal'} />
      <Heading title="When" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {(days.includes(date) ? days : [date, ...days]).map((d) => <Chip key={d} label={d === today ? 'Today' : d === days[1] ? 'Yesterday' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })} on={date === d} onPress={() => setDate(d)} />)}
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{(Object.keys(SLOT_LABEL) as MealSlot[]).map((k) => <Chip key={k} label={SLOT_LABEL[k]} on={slot === k} onPress={() => setSlot(k)} />)}</View>

      <Heading title="What you had" style={{ marginTop: space.lg }} />
      {foods.length > 0 && <Group style={{ marginBottom: space.md }}>{foods.map((f, i) => (
        <Row key={i} title={f.name} subtitle={f.amount} right={<Pressable onPress={() => setFoods(foods.filter((_, j) => j !== i))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}><Ionicons name="close-circle" size={22} color={colors.textFaint} /></Pressable>} />))}
      </Group>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 2 }}><Field label="Food" value={name} onChangeText={setName} placeholder="e.g. porridge" maxLength={80} onSubmitEditing={addFood} /></View>
        <View style={{ flex: 1 }}><Field label="Amount (optional)" value={amount} onChangeText={setAmount} placeholder="1 bowl" maxLength={30} /></View>
      </View>
      <Button label="Add food" icon="add" size="sm" onPress={name.trim() ? addFood : undefined} />
      <View style={{ marginTop: space.lg }}><Field label="Note (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="Anything you want to remember" /></View>
      {err ? <View style={{ marginBottom: space.md }}><Notice text={err} /></View> : null}
      <PrimaryButton label={meal ? 'Save changes' : 'Save meal'} onPress={save} />
      {meal && (confirm ? (
        <View style={s.confirm}>
          <Text style={type.title}>Delete this meal?</Text>
          <Text style={[type.caption, { marginVertical: 8 }]}>It is removed from this phone and, if sync is on, from your cloud copy.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Delete" size="sm" variant="danger" onPress={() => { mealAction((l) => deleteMeal(l, meal.id)); onDone(); }} />
            <Button label="Cancel" size="sm" onPress={() => setConfirm(false)} />
          </View>
        </View>
      ) : <Button label="Delete meal" variant="ghost" size="sm" onPress={() => setConfirm(true)} style={{ marginTop: space.md }} />)}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.md },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, minHeight: 60, paddingVertical: 10, backgroundColor: colors.surface, borderColor: colors.border, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: StyleSheet.hairlineWidth },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  table: { marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 4 },
  tRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderStrong },
  tCell: { flex: 1, textAlign: 'right' },
  tVal: { flex: 1, textAlign: 'right', fontFamily: font.semibold, fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  missing: { fontFamily: font.regular, color: colors.textFaint, fontSize: 13 },
  halal: { marginTop: space.md, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  confirm: { marginTop: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(180,35,24,0.3)' },
});
