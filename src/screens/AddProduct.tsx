// "How much did you have?" for a scanned product: whole pack, servings or grams, what that amount contains, and one tap to
// count it today. When the numbers are missing or wrong they can be typed from the packet.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Field, Heading, Notice, PrimaryButton } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { NUTRIENT_ROWS, type Food, type Nutrients } from '../lib/food';
import { addFoods, DAY_SLOTS, MEAL_ERROR, slotNow, SLOT_LABEL, type MealSlot } from '../lib/meals';
import { choicesFor, eatenText, needsMore, nutrientsIn, packedFood, type Choice } from '../lib/packFood';
import { fillNutrition } from '../lib/foodDb';

const ymd = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const TYPED: { key: 'energyKcal' | 'protein' | 'carbs' | 'sugars' | 'fat'; label: string; max: number }[] = [
  { key: 'energyKcal', label: 'Energy (kcal)', max: 5000 }, { key: 'protein', label: 'Protein (g)', max: 300 }, { key: 'carbs', label: 'Carbs (g)', max: 1000 }, { key: 'sugars', label: 'Sugars (g)', max: 1000 }, { key: 'fat', label: 'Fat (g)', max: 500 },
];

export default function AddProduct({ food, code, onAdded }: { food?: Food; code?: string; onAdded: (msg: string) => void }) {
  const { mealAction } = useStore();
  const [f, setF] = useState<Food | undefined>(food);
  const [looking, setLooking] = useState(!!food && needsMore(food));
  const [name, setName] = useState('');
  const choices = choicesFor(f ?? {});
  const [pick, setPick] = useState<Choice['id']>(choices[0].id);
  const choice = choices.find((c) => c.id === pick) ?? choices[0];
  const [n, setN] = useState(1);
  const [grams, setGrams] = useState('100');
  const [slot, setSlot] = useState<MealSlot>(slotNow(new Date().getHours()));
  const [typing, setTyping] = useState(!food);
  const [own, setOwn] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  // The phone's list has no sugars, and sometimes no kcal: fill them in from the internet when there is any. Nothing waits for it.
  useEffect(() => {
    if (!food || !needsMore(food)) return; let on = true;
    fillNutrition(food).then((x) => { if (on) setF(x); }).finally(() => { if (on) setLooking(false); });
    return () => { on = false; };
  }, []);

  const count = choice.id === 'amount' ? Number(grams) || 0 : n;
  const amountOk = count > 0 && choice.each * count <= 5000;
  const listed = f && amountOk ? nutrientsIn(f, choice.each * count) : {};
  const rows = NUTRIENT_ROWS.filter((r) => listed[r.key] !== undefined);
  const num = (s: string | undefined) => (s?.trim() ? Number(s.replace(',', '.')) : undefined);
  const badTyped = typing && TYPED.some((t) => { const v = num(own[t.key]); return v !== undefined && !(v >= 0 && v <= t.max); });
  const typed: Nutrients = Object.fromEntries(TYPED.map((t) => [t.key, num(own[t.key])]).filter(([, v]) => v !== undefined));
  const title = f?.name && f.name !== 'Unnamed product' ? f.name : name.trim();
  const needName = !f || f.name === 'Unnamed product';
  const eaten = f && amountOk ? eatenText(choice, count) : '';
  const numbers = typing ? typed : listed;

  const add = () => {
    const r = mealAction((l) => addFoods(l, ymd(Date.now()), slot, [packedFood(title, f?.code ?? code, eaten, numbers)], Date.now()));
    if (r.ok) onAdded(`Added ${title} to ${SLOT_LABEL[slot].toLowerCase()}${numbers.energyKcal !== undefined ? ` (${Math.round(numbers.energyKcal)} kcal)` : ''}.`);
    else setErr(MEAL_ERROR[r.error]);
  };

  return (
    <View style={{ marginTop: space.lg }}>
      {f && <Heading title="How much did you have?" />}
      {needName && <Field label="What is it?" value={name} onChangeText={setName} placeholder="e.g. strawberry yogurt" maxLength={80} />}
      {f && <>
        <View style={s.chips}>{choices.map((c) => <Chip key={c.id} label={c.label} on={choice.id === c.id} onPress={() => { setPick(c.id); setN(1); }} />)}</View>
        {choice.id === 'amount' ? (
          <View style={s.amountRow}>
            <TextInput value={grams} onChangeText={(v) => setGrams(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} selectTextOnFocus style={s.grams} accessibilityLabel={choice.unit === 'ml' ? 'Millilitres you had' : 'Grams you had'} />
            <Text style={type.title}>{choice.unit}</Text>
          </View>
        ) : (
          <View style={s.amountRow}>
            <Pressable onPress={() => setN((x) => Math.max(0.5, x - 0.5))} style={s.stepBtn} accessibilityRole="button" accessibilityLabel="Less"><Ionicons name="remove" size={22} color={colors.text} /></Pressable>
            <Text style={s.amount}>{eatenText(choice, n)}</Text>
            <Pressable onPress={() => setN((x) => Math.min(20, x + 0.5))} style={s.stepBtn} accessibilityRole="button" accessibilityLabel="More"><Ionicons name="add" size={22} color={colors.text} /></Pressable>
          </View>
        )}
        {!amountOk && <Text style={[type.small, { color: colors.danger, marginTop: 6 }]}>Type how much you had, up to 5000 {choice.unit}.</Text>}
      </>}

      {f && !typing && <View style={s.table}>
        {rows.map((r, i) => (
          <View key={r.key} style={[s.row, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
            <Text style={[r.key === 'energyKcal' ? type.title : type.body, { flex: 1 }, r.label.startsWith('of which') && { paddingLeft: 12, color: colors.textDim }]}>{r.label}</Text>
            <Text style={r.key === 'energyKcal' ? type.title : type.label}>{listed[r.key]} {r.unit}</Text>
          </View>))}
        {listed.energyKcal === undefined && amountOk && <Text style={[type.caption, { paddingVertical: 12 }]}>{looking ? 'No calories on your phone for this one. Looking online…' : 'Calories are not listed for this product. Type them from the packet.'}</Text>}
      </View>}
      {f && <Button label={typing ? 'Use the listed numbers' : 'Type the numbers from the packet'} icon={typing ? 'list-outline' : 'create-outline'} size="sm" variant="ghost" onPress={() => setTyping(!typing)} style={{ marginTop: 8 }} />}
      {typing && <View style={{ marginTop: space.sm }}>
        <Text style={[type.caption, { marginBottom: 8 }]}>For the amount you had{eaten ? ` (${eaten})` : ''}. The "per serving" column on the packet is easiest. Leave out what it does not say.</Text>
        <View style={s.grid}>{TYPED.map((t) => <View key={t.key} style={{ width: '48%' }}><Field label={t.label} value={own[t.key] ?? ''} onChangeText={(v) => setOwn({ ...own, [t.key]: v.replace(/[^\d.,]/g, '') })} keyboardType="decimal-pad" maxLength={6} /></View>)}</View>
        {badTyped && <Text style={[type.small, { color: colors.danger }]}>One of those numbers is too big. Check it against the packet.</Text>}
      </View>}

      <Text style={[type.label, { marginTop: space.md }]}>Which meal?</Text>
      <View style={s.chips}>{DAY_SLOTS.map((m) => <Chip key={m} label={SLOT_LABEL[m]} on={slot === m} onPress={() => setSlot(m)} />)}</View>
      {err ? <View style={{ marginTop: space.md }}><Notice text={err} /></View> : null}
      <View style={{ marginTop: space.md }}><PrimaryButton label="Add to today" icon="add" onPress={title && !badTyped && (!f || amountOk) ? add : undefined} /></View>
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: space.md },
  stepBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceHigher, alignItems: 'center', justifyContent: 'center' },
  amount: { flex: 1, textAlign: 'center', fontFamily: font.display, fontSize: 20, color: colors.text },
  grams: { width: 120, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: font.display, fontSize: 22, color: colors.text },
  table: { marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderStrong },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
});
