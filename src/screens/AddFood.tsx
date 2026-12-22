// "Add what you ate": type the food, say how much (1 piece, 2 bowls, half a plate…), see the estimate, add it to today.
// Common foods are worked out on the phone; anything else asks the coach server for an estimate.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Notice, PrimaryButton, SubHeader } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { addFoods, slotNow, SLOT_LABEL, type MealSlot } from '../lib/meals';
import { amountStep, amountText, estimateLocal, findFood, suggestFoods, UNITS, type Unit } from '../lib/foodEstimate';
import { estimateFood, PlateError } from '../lib/plateApi';

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'];
const ymd = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function AddFood({ onBack, onAdded, slot: startSlot }: { onBack: () => void; onAdded: (msg: string) => void; slot?: MealSlot }) {
  const { mealAction, session } = useStore();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(1);
  const [unit, setUnit] = useState<Unit>('piece');
  const [slot, setSlot] = useState<MealSlot>(startSlot ?? slotNow(new Date().getHours()));
  const [ai, setAi] = useState<{ key: string; kcal: number; protein?: number } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [ownKcal, setOwnKcal] = useState('');
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);

  const food = findFood(name);
  const tips = food && food.name.toLowerCase() === name.trim().toLowerCase() ? [] : suggestFoods(name);
  // Picking a known food switches to the way people usually count it (a banana in pieces, rice in bowls).
  const pick = (n: string) => { const f = findFood(n); setName(f?.name ?? n); if (f) { setUnit(f.unit); setAmount(f.unit === 'g' ? 100 : 1); } setErr(''); };
  const local = estimateLocal(food, amount, unit);
  const key = `${name.trim().toLowerCase()}|${amount}|${unit}`;
  const aiNow = ai && ai.key === key ? ai : null;
  const kcal = local?.kcal ?? aiNow?.kcal ?? (ownKcal.trim() ? Math.round(Number(ownKcal)) : undefined);
  const protein = local?.protein ?? aiNow?.protein;
  const ownOk = !ownKcal.trim() || (Number.isFinite(Number(ownKcal)) && Number(ownKcal) >= 0 && Number(ownKcal) <= 5000);

  const askAi = async () => {
    if (!name.trim()) return;
    setBusy(true); setErr('');
    try { const r = await estimateFood(name.trim(), amount, unit, !!session); if (alive.current) setAi({ key, kcal: r.kcal, protein: r.protein }); }
    catch (e) { if (alive.current) setErr(e instanceof PlateError ? e.message : 'Could not get an estimate. You can type the calories yourself.'); }
    finally { if (alive.current) setBusy(false); }
  };
  const add = () => {
    const r = mealAction((l) => addFoods(l, ymd(Date.now()), slot, [{ name: (food?.name ?? name.trim()).slice(0, 80), amount: amountText(amount, unit), ...(kcal !== undefined && ownOk ? { kcal } : {}), ...(protein !== undefined ? { protein } : {}), source: 'typed' }], Date.now()));
    if (r.ok) onAdded(`Added ${amountText(amount, unit)} of ${(food?.name ?? name.trim()).toLowerCase()} to ${SLOT_LABEL[slot].toLowerCase()}${kcal !== undefined ? ` (about ${kcal} kcal)` : ''}.`);
    else setErr('That could not be added. Check the name.');
  };
  const step = amountStep(unit);

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onBack} backLabel="Food" title={`Add to ${SLOT_LABEL[slot].toLowerCase()}`} />

      <Text style={s.label}>What did you eat?</Text>
      <TextInput value={name} onChangeText={(v) => { setName(v); setErr(''); }} placeholder="Banana, rice, chicken curry…" placeholderTextColor={colors.textFaint}
        style={s.input} maxLength={60} autoFocus returnKeyType="done" accessibilityLabel="What did you eat" />
      {tips.length > 0 && <View style={s.chips}>{tips.map((f) => <Chip key={f.name} label={f.name} onPress={() => pick(f.name)} />)}</View>}

      <Text style={[s.label, { marginTop: space.lg }]}>How much?</Text>
      <View style={s.amountRow}>
        <Pressable onPress={() => setAmount((a) => Math.max(step, Math.round((a - step) * 10) / 10))} style={s.stepBtn} accessibilityRole="button" accessibilityLabel="Less"><Ionicons name="remove" size={22} color={colors.text} /></Pressable>
        <Text style={s.amount} accessibilityLabel={amountText(amount, unit)}>{amountText(amount, unit)}</Text>
        <Pressable onPress={() => setAmount((a) => Math.min(unit === 'g' ? 2000 : 20, Math.round((a + step) * 10) / 10))} style={s.stepBtn} accessibilityRole="button" accessibilityLabel="More"><Ionicons name="add" size={22} color={colors.text} /></Pressable>
      </View>
      <View style={s.chips}>{UNITS.map((u) => <Chip key={u} label={u === 'g' ? 'grams' : u} on={unit === u} onPress={() => { if (u === unit) return; setUnit(u); setAmount(u === 'g' ? 100 : 1); }} />)}</View>

      <Text style={[s.label, { marginTop: space.lg }]}>Which meal?</Text>
      <View style={s.chips}>{SLOTS.map((m) => <Chip key={m} label={SLOT_LABEL[m]} on={slot === m} onPress={() => setSlot(m)} />)}</View>

      {name.trim().length > 0 && <View style={s.result}>
        {kcal !== undefined && (local || aiNow) ? (<>
          <Text style={s.kcal}>~{kcal} kcal</Text>
          <Text style={type.caption}>{protein !== undefined ? `About ${protein} g protein. ` : ''}{local ? `Typical values for ${amountText(amount, unit)}${local.grams ? ` (about ${local.grams} g)` : ''}.` : 'AI estimate.'} It's an estimate.</Text>
        </>) : busy ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><ActivityIndicator color={colors.ink} /><Text style={type.caption}>Your coach is working it out…</Text></View>
        ) : (<>
          <Text style={type.body}>{food ? `How much is one ${unit} of ${food.name.toLowerCase()}? Pick another amount, or let the coach work it out.` : 'Not in the app\'s list. The coach can work it out.'}</Text>
          <View style={{ marginTop: 10 }}><Button label="Work out the calories" icon="sparkles" onPress={askAi} /></View>
          <Text style={[s.label, { marginTop: space.md }]}>Or type the calories yourself</Text>
          <TextInput value={ownKcal} onChangeText={setOwnKcal} placeholder="kcal (from the packet)" placeholderTextColor={colors.textFaint} keyboardType="number-pad" style={s.input} maxLength={4} accessibilityLabel="Calories" />
          {!ownOk && <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>Type a number between 0 and 5000.</Text>}
        </>)}
      </View>}

      {err ? <View style={{ marginTop: space.md }}><Notice text={err} /></View> : null}
      <View style={{ marginTop: space.lg }}>
        <PrimaryButton label="Add to today" icon="add" onPress={name.trim() && ownOk && !busy ? add : undefined} />
      </View>
      <Text style={[type.small, { marginTop: space.md }]}>Counts toward today's range on the Food tab. You can edit or delete it there.</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingBottom: 60 },
  label: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginBottom: 8, marginTop: space.md },
  input: { fontFamily: font.regular, fontSize: 17, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 14, height: 52 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceHigher, alignItems: 'center', justifyContent: 'center' },
  amount: { flex: 1, textAlign: 'center', fontFamily: font.display, fontSize: 26, color: colors.text },
  result: { marginTop: space.lg, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  kcal: { fontFamily: font.display, fontSize: 32, color: colors.text, letterSpacing: -1 },
});
