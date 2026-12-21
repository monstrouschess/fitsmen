import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Button, PrimaryButton, IconButton, Group, Row, Empty, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import { TOPICS, NUTRITION_NOTE, NO_PHOTO_RECOGNITION, type Topic } from '../data/nutrition';
import { FoodError, FOOD_ERROR, NUTRIENT_ROWS, fmtNutrient, lookupBarcode, searchFoods, validBarcode, HALAL_LABEL, HALAL_NOTE, type Food, type Halal } from '../lib/food';
import { MEAL_ERROR, SLOT_LABEL, deleteMeal, mealsByDay, saveMeal, type Meal, type MealFood, type MealSlot } from '../lib/meals';
import { loadBarcodeScanner } from '../lib/loadCamera';
import { capturePlate, scanPlate, recipeIdeas, PlateError, type Plate, type Recipe, type Level } from '../lib/plateApi';
import { RECIPES } from '../data/recipes';

type Tab = 'learn' | 'lookup' | 'recipes' | 'meals';
type View_ = { v: 'main' } | { v: 'topic'; id: string } | { v: 'food'; food: Food } | { v: 'meal'; meal: Meal | null; add?: MealFood; addMany?: MealFood[] } | { v: 'plate'; source: 'camera' | 'library' } | { v: 'recipe'; recipe: Recipe; from: Tab | 'plate' };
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
  else if (view.v === 'meal') body = <MealEditor meal={view.meal} add={view.add} addMany={view.addMany} onDone={() => { setTab('meals'); back(); }} />;
  else if (view.v === 'plate') body = <PlateView source={view.source} onBack={back} onRecipe={(recipe) => setView({ v: 'recipe', recipe, from: 'plate' })} onSave={(foods) => setView({ v: 'meal', meal: null, addMany: foods })} />;
  else if (view.v === 'recipe') body = <RecipeView r={view.recipe} onBack={back} />;
  else body = (
    <View style={{ flex: 1 }}>
      <View style={s.header}>
        <Text style={[type.display, { flex: 1 }]}>Food</Text>
        <IconButton icon="close" label="Close" onPress={onClose} />
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: space.md }}><Segmented options={[['learn', 'Learn'], ['lookup', 'Look up'], ['recipes', 'Recipes'], ['meals', 'Meals']]} value={tab} onChange={setTab} /></View>
      {tab === 'learn' && <Learn onOpen={(id) => setView({ v: 'topic', id })} />}
      {tab === 'lookup' && <Lookup onOpen={(food) => setView({ v: 'food', food })} onPlate={(source) => setView({ v: 'plate', source })} />}
      {tab === 'recipes' && <Recipes onOpen={(recipe) => setView({ v: 'recipe', recipe, from: 'recipes' })} />}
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
function Lookup({ onOpen, onPlate }: { onOpen: (f: Food) => void; onPlate: (s: 'camera' | 'library') => void }) {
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
        <PlateCard onPlate={onPlate} />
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

/* ---------------- Plate scan ---------------- */
function PlateCard({ onPlate }: { onPlate: (s: 'camera' | 'library') => void }) {
  return (
    <View style={s.plateCard}>
      <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.45)', 'rgba(236,72,153,0.18)', 'transparent']} locations={[0, 0.55, 1]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={s.plateIcon}><Ionicons name="camera" size={20} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.display, fontSize: 18, color: game.text, letterSpacing: -0.3 }}>Scan my plate</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 13.5, color: game.dim, marginTop: 2 }}>Take a photo: the AI coach says if it is healthy, what is on it, and gives recipe ideas.</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        <Pressable onPress={() => onPlate('camera')} style={[s.plateBtn, { backgroundColor: '#FFFFFF' }]} accessibilityRole="button"><Ionicons name="camera-outline" size={16} color={'#0B0B0F'} /><Text style={{ fontFamily: font.semibold, color: '#0B0B0F' }}>Take photo</Text></Pressable>
        <Pressable onPress={() => onPlate('library')} style={[s.plateBtn, { backgroundColor: 'rgba(255,255,255,0.1)' }]} accessibilityRole="button"><Ionicons name="images-outline" size={16} color="#FFFFFF" /><Text style={{ fontFamily: font.semibold, color: '#FFFFFF' }}>Choose photo</Text></Pressable>
      </View>
    </View>
  );
}
/** Green for healthy, red for less healthy. It rates the meal, never the person, and ideas only ever add food. */
function VerdictBanner({ verdict, why }: { verdict: 'healthy' | 'less_healthy'; why: string | null }) {
  const good = verdict === 'healthy';
  const c = good ? colors.success : colors.danger;
  return (
    <View style={[s.verdict, { backgroundColor: good ? colors.successSoft : colors.dangerSoft, borderColor: c }]} accessibilityRole="summary" accessibilityLabel={(good ? 'Healthy. ' : 'Less healthy. ') + (why ?? '')}>
      <View style={[s.verdictDot, { backgroundColor: c }]}><Ionicons name={good ? 'checkmark' : 'alert'} size={20} color="#FFFFFF" /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.display, fontSize: 20, color: c, letterSpacing: -0.3 }}>{good ? 'Healthy' : 'Less healthy'}</Text>
        {why && <Text style={[type.body, { color: colors.text, marginTop: 2 }]}>{why}</Text>}
        {!good && <Text style={[type.small, { marginTop: 4 }]}>Fine to enjoy. See the ideas below to balance it out.</Text>}
      </View>
    </View>
  );
}
const GROUPS: [keyof Plate['groups'], string][] = [['protein', 'Protein'], ['carbs', 'Carbohydrates'], ['vegFruit', 'Veg and fruit'], ['fats', 'Fats']];
const LEVEL_N: Record<string, number> = { none: 0, 'a little': 1, some: 2, plenty: 3 };
function PlateView({ source, onBack, onRecipe, onSave }: { source: 'camera' | 'library'; onBack: () => void; onRecipe: (r: Recipe) => void; onSave: (foods: MealFood[]) => void }) {
  const { data, session } = useStore();
  const [stage, setStage] = useState<'capture' | 'thinking' | 'done' | 'error'>('capture');
  const [uri, setUri] = useState<string | null>(null);
  const [plate, setPlate] = useState<Plate | null>(null);
  const [err, setErr] = useState('');
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);
  const go = async (src: 'camera' | 'library') => {
    setErr(''); setStage('capture');
    try {
      const shot = await capturePlate(src);
      if (!shot) { if (alive.current) onBack(); return; }
      if (!alive.current) return; setUri(shot.uri); setStage('thinking');
      const p = await scanPlate(shot.base64, 'image/jpeg', !!data.foodPrefs?.halal, !!session);
      if (alive.current) { setPlate(p); setStage('done'); }
    } catch (e) { if (alive.current) { setErr(e instanceof PlateError ? e.message : 'Something went wrong. Try again.'); setStage('error'); } }
  };
  useEffect(() => { go(source); }, []);
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Food" title="Your plate" />
      {uri && <Image source={{ uri }} style={s.photo} accessibilityLabel="Your plate photo" />}
      {stage === 'capture' && <View style={{ paddingVertical: space.lg, alignItems: 'center' }}><ActivityIndicator color={colors.ink} /><Text style={[type.caption, { marginTop: 8 }]}>Opening the camera…</Text></View>}
      {stage === 'thinking' && <View style={{ paddingVertical: space.lg, alignItems: 'center' }}><ActivityIndicator color={colors.ink} /><Text style={[type.caption, { marginTop: 8 }]}>Your coach is looking at the photo…</Text></View>}
      {stage === 'error' && <View style={{ marginTop: space.md }}><Notice text={err}><View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button label="Take photo" size="sm" onPress={() => go('camera')} /><Button label="Choose photo" size="sm" variant="ghost" onPress={() => go('library')} /></View></Notice></View>}
      {stage === 'done' && plate && (<View>
        {plate.foods.length === 0 ? <View style={{ marginTop: space.md }}><Notice text="The coach could not see food in this photo. Try again with the plate in good light, filling most of the picture." tone="accent" /></View> : (<>
          {plate.verdict && <VerdictBanner verdict={plate.verdict} why={plate.why} />}
          <Heading title="What is on it" style={{ marginTop: space.lg }} />
          <Group>{plate.foods.map((f, i) => <Row key={i} title={f.name} value={f.portion ?? undefined} />)}</Group>
          <Heading title="Balance" style={{ marginTop: space.lg }} />
          <View style={s.balance}>{GROUPS.map(([k, label]) => { const lv = plate.groups[k]; const n = lv ? LEVEL_N[lv] : -1; return (
            <View key={k} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={type.label}>{label}</Text><Text style={type.small}>{lv ?? 'not sure'}</Text></View>
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>{[1, 2, 3].map((i) => <View key={i} style={[s.seg, n >= i && { backgroundColor: colors.purple }]} />)}</View>
            </View>); })}</View>
          {plate.notes.length > 0 && <View style={{ marginTop: space.md }}>{plate.notes.map((n) => <Text key={n} style={[type.body, { color: colors.textDim, marginBottom: 6 }]}>{n}</Text>)}</View>}
          {plate.ideas.length > 0 && <><Heading title="Ideas to round it out" style={{ marginTop: space.md }} /><Group>{plate.ideas.map((n) => <Row key={n} icon="add-circle-outline" title={n} />)}</Group></>}
        </>)}
        {plate.recipes.length > 0 && <><Heading title="Recipe ideas" style={{ marginTop: space.lg }} /><Group>{plate.recipes.map((r) => <Row key={r.title} icon="restaurant-outline" title={r.title} subtitle={r.minutes ? `${r.minutes} min` : undefined} onPress={() => onRecipe(r)} />)}</Group></>}
        <Text style={[type.small, { marginTop: space.md }]}>{plate.confidence === 'low' ? 'The coach was not very sure about this photo, so treat this as a rough guess. ' : ''}This is an AI guess from a photo. It can be wrong and it is not dietary advice. Every food can fit into a balanced week.</Text>
        <View style={{ marginTop: space.lg, gap: 8 }}>
          {plate.foods.length > 0 && <PrimaryButton label="Save as a meal note" icon="bookmark-outline" onPress={() => onSave(plate.foods.map((f) => ({ name: f.name, ...(f.portion ? { amount: f.portion.slice(0, 30) } : {}) })))} />}
          <Button label="Scan another plate" icon="camera-outline" onPress={() => go('camera')} />
        </View>
      </View>)}
    </ScrollView>
  );
}

/* ---------------- Recipes ---------------- */
function Recipes({ onOpen }: { onOpen: (r: Recipe) => void }) {
  const { data, set, session } = useStore();
  const halal = !!data.foodPrefs?.halal;
  const [have, setHave] = useState(''); const [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<Recipe[] | null>(null); const [err, setErr] = useState('');
  const ask = async () => { if (busy) return; setBusy(true); setErr(''); try { setIdeas(await recipeIdeas(have, halal, !!session)); } catch (e) { setErr(e instanceof PlateError ? e.message : 'Something went wrong. Try again.'); } finally { setBusy(false); } };
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}><Text style={type.body}>Halal recipes</Text><Text style={type.caption}>No pork, no alcohol, halal meat. Applies to AI ideas and plate scans.</Text></View>
        <Switch value={halal} onValueChange={(v) => set({ foodPrefs: { ...(data.foodPrefs ?? {}), halal: v } })} trackColor={{ true: colors.ink, false: colors.surfaceHigher }} thumbColor="#FFFFFF" accessibilityLabel="Halal recipes" />
      </View>
      <Heading title="Ideas from what you have" style={{ marginTop: space.lg }} />
      <Field label="Ingredients you have (optional)" value={have} onChangeText={setHave} placeholder="e.g. eggs, rice, spinach" maxLength={300} />
      <Button label={busy ? 'Thinking…' : 'Get recipe ideas'} icon="sparkles" variant="primary" onPress={busy ? undefined : ask} />
      {err ? <View style={{ marginTop: space.md }}><Notice text={err} /></View> : null}
      {ideas && <Group style={{ marginTop: space.md }}>{ideas.map((r) => <Row key={r.title} icon="sparkles-outline" title={r.title} subtitle={r.minutes ? `${r.minutes} min, AI idea` : 'AI idea'} onPress={() => onOpen(r)} />)}</Group>}
      <Heading title="Simple recipes" style={{ marginTop: space.xl }} />
      <Group>{RECIPES.map((r) => <Row key={r.title} icon="restaurant-outline" title={r.title} subtitle={`${r.minutes} min, ${r.tags.join(', ')}`} onPress={() => onOpen(r)} />)}</Group>
      <Text style={[type.small, { marginTop: space.md }]}>Built-in recipes are halal-friendly (no pork or alcohol; use halal meat). AI ideas need an account and the coach to be connected.</Text>
    </ScrollView>
  );
}
function RecipeView({ r, onBack }: { r: Recipe; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Back" title={r.title} />
      {r.minutes ? <Pill label={`About ${r.minutes} minutes`} tone="neutral" /> : null}
      <Heading title="You need" style={{ marginTop: space.lg }} />
      <Group>{r.ingredients.map((i) => <Row key={i} icon="ellipse-outline" title={i} />)}</Group>
      <Heading title="Steps" style={{ marginTop: space.lg }} />
      {r.steps.map((st, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={s.stepNo}><Text style={{ fontFamily: font.display, color: colors.onInk }}>{i + 1}</Text></View>
          <Text style={[type.body, { flex: 1 }]}>{st}</Text>
        </View>))}
      <Text style={[type.small, { marginTop: space.md }]}>Cook meat until there is no pink inside, and ask an adult for help with hot pans if you need it.</Text>
    </ScrollView>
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

function MealEditor({ meal, add, addMany, onDone }: { meal: Meal | null; add?: MealFood; addMany?: MealFood[]; onDone: () => void }) {
  const { mealAction } = useStore();
  const today = ymd(Date.now());
  const [date, setDate] = useState(meal?.date ?? today);
  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? (() => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; })());
  const [foods, setFoods] = useState<MealFood[]>(meal?.foods ?? (addMany ?? (add ? [add] : [])));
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
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: radius.lg, padding: space.md, marginTop: space.md },
  verdictDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  plateCard: { backgroundColor: game.bg, borderRadius: radius.lg, padding: space.md, marginBottom: space.lg, overflow: 'hidden' },
  plateIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  plateBtn: { flex: 1, height: 44, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  photo: { width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.surfaceHigh },
  balance: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, paddingBottom: 4 },
  seg: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigher },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
  stepNo: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  halal: { marginTop: space.md, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  confirm: { marginTop: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(180,35,24,0.3)' },
});
