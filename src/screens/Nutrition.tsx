import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Button, PrimaryButton, IconButton, Group, Row, Empty, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import { TOPICS, NUTRITION_NOTE, NO_PHOTO_RECOGNITION, type Topic } from '../data/nutrition';
import { FoodError, FOOD_ERROR, searchFoods, validBarcode, HALAL_LABEL, type Food } from '../lib/food';
import { findFood } from '../lib/foodDb';
import { mealKcal } from '../lib/calories';
import { MEAL_ERROR, SLOT_LABEL, deleteMeal, mealsByDay, saveMeal, type Meal, type MealFood, type MealSlot } from '../lib/meals';
import { loadBarcodeScanner } from '../lib/loadCamera';
import { capturePlate, scanPlate, recipeIdeas, renameFood, PlateError, type Plate, type PlateFood, type Recipe, type Level } from '../lib/plateApi';
import { RecipeBrowser } from './RecipeLibrary';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

/* ---------------- Learn ---------------- */
export function Learn({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={[type.caption, { marginBottom: space.md }]}>What the main parts of food do, in plain words. No rules, no targets.</Text>
      <Group>{TOPICS.map((t) => <Row key={t.id} icon={t.icon as any} title={t.title} subtitle={t.summary} onPress={() => onOpen(t.id)} />)}</Group>
      <Text style={[type.small, { marginTop: space.md }]}>{NUTRITION_NOTE}</Text>
    </ScrollView>
  );
}
export function TopicView({ t, onBack }: { t: Topic; onBack: () => void }) {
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
export function Lookup({ onOpen, onLabel, onPacket, autoScan }: { onPacket: (code: string) => void; onOpen: (f: Food, from?: 'offline' | 'online') => void; onLabel: () => void; autoScan?: number }) {
  const [q, setQ] = useState(''); const [code, setCode] = useState('');
  const [results, setResults] = useState<Food[] | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  useEffect(() => { if (autoScan) setScan(true); }, [autoScan]);
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);
  const Scanner = scan ? loadBarcodeScanner() : null;
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(null); try { await fn(); } catch (e) { if (alive.current) setErr(e instanceof FoodError ? e.message : FOOD_ERROR.server); } finally { if (alive.current) setBusy(false); } };
  const search = () => run(async () => { const r = await searchFoods(q); if (alive.current) setResults(r); });
  const byCode = (c: string) => { setMissing(null); return run(async () => {
    try { const r = await findFood(c); if (alive.current) onOpen(r.food, r.from); }
    catch (e) { if (e instanceof FoodError && (e.kind === 'not_found' || e.kind === 'offline' || e.kind === 'timeout')) { if (alive.current) setMissing(c); } else throw e; }
  }); };
  return (<>
    <FlatList
      data={results ?? []} keyExtractor={(f, i) => f.code || String(i)} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View>
        <Field label="Search foods" value={q} onChangeText={setQ} placeholder="e.g. oat milk, peanut butter" returnKeyType="search" onSubmitEditing={search} autoCorrect={false} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Search" icon="search" variant="primary" onPress={q.trim().length >= 2 && !busy ? search : undefined} /></View>
          <View style={{ flex: 1 }}><Button label="Scan" icon="barcode-outline" onPress={busy ? undefined : () => setScan(true)} /></View>
          <View style={{ flex: 1 }}><Button label="Label" icon="scan-outline" onPress={onLabel} /></View>
        </View>
        {scan && !Scanner && <View style={{ marginTop: space.md }}><Notice text="The barcode scanner needs the full app build (it uses the camera). You can type the barcode digits below instead." tone="accent" /></View>}
        <View style={{ marginTop: space.md, flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Or type a barcode" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={14}
            error={code.length >= 8 && !validBarcode(code) ? 'That does not look like a valid barcode.' : undefined} /></View>
          <View style={{ marginBottom: 16 }}><Button label="Look up" size="sm" onPress={validBarcode(code) && !busy ? () => byCode(code) : undefined} /></View>
        </View>
        {busy && <View style={{ paddingVertical: space.md }}><ActivityIndicator color={colors.ink} /></View>}
        {err && <View style={{ marginBottom: space.md }}><Notice text={err} /></View>}
        {missing && <View style={{ marginBottom: space.md }}><Notice text={`Barcode ${missing} is not in the Australia and New Zealand list yet. Photograph the ingredients and FITSMEN checks them on your phone, no internet needed.`} tone="accent" icon="scan-outline"><Button label="Check the ingredients" icon="scan-outline" size="sm" variant="primary" onPress={onLabel} style={{ marginTop: 8 }} /><Button label="Add it from the packet" icon="add" size="sm" onPress={() => onPacket(missing)} style={{ marginTop: 8 }} /></Notice></View>}
        {results && !busy && <Text style={[type.small, { marginBottom: 8 }]}>{results.length ? `${results.length} results from Open Food Facts` : 'Nothing found. Try a simpler word, or write the food in a meal note.'}</Text>}
      </View>}
      renderItem={({ item, index }) => (
        <Pressable onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={`${item.name}${item.brand ? `, ${item.brand}` : ''}`}
          style={({ pressed }) => [s.result, index === 0 && s.first, index === (results?.length ?? 0) - 1 && s.last, pressed && { backgroundColor: colors.surfaceHigher }]}>
          <View style={{ flex: 1 }}>
            <Text style={type.body} numberOfLines={1}>{item.name}</Text>
            <Text style={type.caption} numberOfLines={1}>{[item.brand, item.quantity].filter(Boolean).join(', ') || 'No brand listed'}</Text>
          </View>
          {item.halal.status === 'certified' || item.halal.status === 'halal' ? <Pill label={HALAL_LABEL[item.halal.status]} tone="success" /> : item.halal.status === 'haram' || item.halal.status === 'doubtful' ? <Pill label={HALAL_LABEL[item.halal.status]} tone="warning" /> : null}
          {item.completeness !== 'listed' && <Pill label={item.completeness === 'none' ? 'No nutrition data' : 'Partly listed'} tone="neutral" />}
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        </Pressable>
      )}
      ListFooterComponent={<View>
        <Text style={[type.small, { marginTop: space.lg }]}>Barcodes are checked first in the Australia and New Zealand product list on your phone (works offline), then online. Data from Open Food Facts (ODbL), a free database written by volunteers: it can be incomplete or out of date, so check the packaging. Searches go to Open Food Facts; nothing about you is sent.</Text>
      </View>}
    />
    {Scanner && <Scanner onClose={() => setScan(false)} onCode={(c: string) => { setScan(false); setCode(c); byCode(c); }} />}
  </>);
}

/* ---------------- Plate scan ---------------- */
export function PlateCard({ onPlate }: { onPlate: (s: 'camera' | 'library') => void }) {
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
const plateKcal = (p: Plate) => p.foods.reduce((a, f) => a + (f.kcal ?? 0), 0);
const plateProtein = (p: Plate) => p.foods.reduce((a, f) => a + (f.protein ?? 0), 0);
const GROUPS: [keyof Plate['groups'], string][] = [['protein', 'Protein'], ['carbs', 'Carbohydrates'], ['vegFruit', 'Veg and fruit'], ['fats', 'Fats']];
const LEVEL_N: Record<string, number> = { none: 0, 'a little': 1, some: 2, plenty: 3 };
/** Tap a food when the name is wrong: pick what it could be, or type what it really is. The numbers follow. */
function FixFood({ food, busy, onPick, onCancel }: { food: PlateFood; busy: boolean; onPick: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  return (
    <View style={{ padding: space.md, gap: 10, backgroundColor: colors.surfaceHigh }}>
      <Text style={type.label}>What is it really?</Text>
      {!!food.maybe?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{food.maybe.map((m) => <Chip key={m} label={m} on={false} onPress={busy ? () => undefined : () => onPick(m)} />)}</View>}
      <Field label="Or type it" value={name} onChangeText={setName} placeholder="e.g. seera, milk with Bornvita, tuver lilva" maxLength={60} />
      <View style={{ flexDirection: 'row', gap: 8 }}><Button label={busy ? 'Working it out…' : 'Use this name'} size="sm" variant="primary" onPress={name.trim().length > 1 && !busy ? () => onPick(name.trim()) : undefined} /><Button label="Cancel" size="sm" variant="ghost" onPress={onCancel} /></View>
    </View>
  );
}
export function PlateView({ source, onBack, onRecipe, onSave, onType }: { source: 'camera' | 'library'; onType: () => void; onBack: () => void; onRecipe: (r: Recipe) => void; onSave: (foods: MealFood[]) => void }) {
  const { data, session } = useStore();
  const [stage, setStage] = useState<'capture' | 'thinking' | 'done' | 'error'>('capture');
  const [uri, setUri] = useState<string | null>(null);
  const [plate, setPlate] = useState<Plate | null>(null);
  const [err, setErr] = useState('');
  const [slow, setSlow] = useState(false); const [fix, setFix] = useState<number | null>(null); const [fixing, setFixing] = useState(false); const [fixErr, setFixErr] = useState('');
  const [recipes, setRecipes] = useState<Recipe[] | null>(null); const [cooking, setCooking] = useState(false);
  const photo = useRef<string | null>(null);
  const alive = useRef(true); useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { setSlow(false); if (stage !== 'thinking') return; const t = setTimeout(() => setSlow(true), 15_000); return () => clearTimeout(t); }, [stage]);
  /** Looks at the photo that is already taken (again after a dropout, without taking a new one). */
  const look = async () => {
    if (!photo.current) return; setErr(''); setFix(null); setRecipes(null); setStage('thinking');
    try { const p = await scanPlate(photo.current, 'image/jpeg', true, !!session); if (alive.current) { setPlate(p); setStage('done'); } }   // always halal
    catch (e) { if (alive.current) { setErr(e instanceof PlateError ? e.message : 'Something went wrong. Try again.'); setStage('error'); } }
  };
  const rename = async (i: number, name: string) => {
    if (!plate || fixing) return; setFixing(true); setFixErr('');
    try { const f = await renameFood(plate.foods[i], name, !!session); if (alive.current) { setPlate((p) => p && { ...p, foods: p.foods.map((x, k) => (k === i ? f : x)) }); setFix(null); } }
    catch (e) { if (alive.current) setFixErr(e instanceof PlateError ? e.message : 'That did not work. Try again.'); }
    finally { if (alive.current) setFixing(false); }
  };
  const go = async (src: 'camera' | 'library') => {
    setErr(''); setStage('capture');
    try {
      const shot = await capturePlate(src);
      if (!shot) { if (alive.current) onBack(); return; }
      if (!alive.current) return; setUri(shot.uri); photo.current = shot.base64; await look();
    } catch (e) { if (alive.current) { setErr(e instanceof PlateError ? e.message : 'Something went wrong. Try again.'); setStage('error'); } }
  };
  useEffect(() => { go(source); }, []);
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Food" title="Your plate" />
      {uri && <Image source={{ uri }} style={s.photo} accessibilityLabel="Your plate photo" />}
      {stage === 'capture' && <View style={{ paddingVertical: space.lg, alignItems: 'center' }}><ActivityIndicator color={colors.ink} /><Text style={[type.caption, { marginTop: 8 }]}>Opening the camera…</Text></View>}
      {stage === 'thinking' && <View style={{ paddingVertical: space.lg, alignItems: 'center' }}><ActivityIndicator color={colors.ink} /><Text style={[type.caption, { marginTop: 8 }]}>{slow ? 'Taking longer than usual. The AI is busy, so a backup one is looking too. This stops by itself after a minute.' : 'Your coach is looking at the photo…'}</Text>{slow && <View style={{ marginTop: 12 }}><Button label="Type it instead" icon="create-outline" size="sm" onPress={onType} /></View>}</View>}
      {stage === 'error' && <View style={{ marginTop: space.md }}><Notice text={err}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{photo.current && <Button label="Try again" icon="refresh" size="sm" variant="primary" onPress={look} />}<Button label="Type it instead" icon="create-outline" size="sm" onPress={onType} /><Button label="New photo" size="sm" variant="ghost" onPress={() => go('camera')} /><Button label="Choose photo" size="sm" variant="ghost" onPress={() => go('library')} /></View></Notice></View>}
      {stage === 'done' && plate && (<View>
        {plate.foods.length === 0 ? <View style={{ marginTop: space.md }}><Notice text="The coach could not see food in this photo. Try again with the plate in good light, filling most of the picture." tone="accent" /></View> : (<>
          {plate.verdict && <VerdictBanner verdict={plate.verdict} why={plate.why} />}
          <Heading title="What is on it" style={{ marginTop: space.lg }} />
          {plateKcal(plate) > 0 && <View style={s.kcalBox}><Text style={{ fontFamily: font.display, fontSize: 32, color: colors.text, letterSpacing: -1 }}>~{plateKcal(plate)} kcal</Text><Text style={type.caption}>Estimated from the photo{plateProtein(plate) ? `, about ${plateProtein(plate)} g protein` : ''}. Counted when you add it.</Text></View>}
          <Group>{plate.foods.map((f, i) => <View key={i}><Row title={f.name} subtitle={f.portion ?? undefined} value={f.kcal ? `~${f.kcal} kcal` : undefined} onPress={() => { setFixErr(''); setFix(fix === i ? null : i); }} />{fix === i && <FixFood food={f} busy={fixing} onPick={(n) => rename(i, n)} onCancel={() => setFix(null)} />}</View>)}</Group>
          <Text style={[type.small, { marginTop: 6 }]}>Wrong name? Tap the food to fix it.</Text>
          {fixErr ? <View style={{ marginTop: 8 }}><Notice text={fixErr} /></View> : null}
          <View style={{ marginTop: space.md }}><PrimaryButton label="Add to today" icon="add" onPress={() => onSave(plate.foods.map((f) => ({ name: f.name, ...(f.portion ? { amount: f.portion.slice(0, 30) } : {}), ...(f.kcal ? { kcal: f.kcal } : {}), ...(f.protein ? { protein: f.protein } : {}), source: 'plate' as const })))} /></View>
          <Heading title="Balance" style={{ marginTop: space.lg }} />
          <View style={s.balance}>{GROUPS.map(([k, label]) => { const lv = plate.groups[k]; const n = lv ? LEVEL_N[lv] : -1; return (
            <View key={k} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={type.label}>{label}</Text><Text style={type.small}>{lv ?? 'not sure'}</Text></View>
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>{[1, 2, 3].map((i) => <View key={i} style={[s.seg, n >= i && { backgroundColor: colors.purple }]} />)}</View>
            </View>); })}</View>
          {plate.notes.length > 0 && <View style={{ marginTop: space.md }}>{plate.notes.map((n) => <Text key={n} style={[type.body, { color: colors.textDim, marginBottom: 6 }]}>{n}</Text>)}</View>}
          {plate.ideas.length > 0 && <><Heading title="Ideas to round it out" style={{ marginTop: space.md }} /><Group>{plate.ideas.map((n) => <Row key={n} icon="add-circle-outline" title={n} />)}</Group></>}
        </>)}
        {plate.foods.length > 0 && !recipes && plate.recipes.length === 0 && <View style={{ marginTop: space.lg }}><Button label={cooking ? 'Finding recipes…' : 'Recipe ideas like this'} icon="restaurant-outline" onPress={cooking ? undefined : async () => { setCooking(true); setFixErr(''); try { const r = await recipeIdeas(plate.foods.map((f) => f.name).join(', '), true, !!session); if (alive.current) setRecipes(r); } catch (e) { if (alive.current) setFixErr(e instanceof PlateError ? e.message : 'That did not work. Try again.'); } finally { if (alive.current) setCooking(false); } }} /></View>}
        {(recipes ?? plate.recipes).length > 0 && <><Heading title="Recipe ideas" style={{ marginTop: space.lg }} /><Group>{(recipes ?? plate.recipes).map((r) => <Row key={r.title} icon="restaurant-outline" title={r.title} subtitle={r.minutes ? `${r.minutes} min` : undefined} onPress={() => onRecipe(r)} />)}</Group></>}
        <Text style={[type.small, { marginTop: space.md }]}>{plate.confidence === 'low' ? 'The coach was not very sure about this photo, so treat this as a rough guess. ' : ''}This is an AI guess from a photo, calories included. It can be wrong and it is not dietary advice. Every food can fit into a balanced week.</Text>
        <View style={{ marginTop: space.lg, gap: 8 }}>
          <Button label="Scan another plate" icon="camera-outline" onPress={() => go('camera')} />
        </View>
      </View>)}
    </ScrollView>
  );
}

/* ---------------- Recipes ---------------- */
/** The halal recipe library, with AI ideas from what you have underneath. Everything is halal; there is no switch. */
export function Recipes({ onOpen, onOpenLib }: { onOpen: (r: Recipe) => void; onOpenLib: (id: number) => void }) {
  const { session } = useStore();
  const [have, setHave] = useState(''); const [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<Recipe[] | null>(null); const [err, setErr] = useState('');
  const ask = async () => { if (busy) return; setBusy(true); setErr(''); try { setIdeas(await recipeIdeas(have, true, !!session)); } catch (e) { setErr(e instanceof PlateError ? e.message : 'Something went wrong. Try again.'); } finally { setBusy(false); } };
  return (
    <RecipeBrowser onOpen={onOpenLib} footer={<View>
      <Heading title="Ask the coach for ideas" style={{ marginTop: space.xl }} />
      <Field label="Ingredients you have" value={have} onChangeText={setHave} placeholder="e.g. eggs, rice, spinach" maxLength={300} />
      <Button label={busy ? 'Thinking…' : 'Get recipe ideas'} icon="sparkles" onPress={busy ? undefined : ask} />
      {err ? <View style={{ marginTop: space.md }}><Notice text={err} /></View> : null}
      {ideas && <Group style={{ marginTop: space.md }}>{ideas.map((r) => <Row key={r.title} icon="sparkles-outline" title={r.title} subtitle={r.minutes ? `${r.minutes} min, AI idea` : 'AI idea'} onPress={() => onOpen(r)} />)}</Group>}
      <Text style={[type.small, { marginTop: space.sm }]}>AI ideas are always halal. They need an account and the coach to be connected.</Text>
    </View>} />
  );
}
export function RecipeView({ r, onBack }: { r: Recipe; onBack: () => void }) {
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
export function Meals({ onEdit }: { onEdit: (m: Meal | null) => void }) {
  const { data } = useStore();
  const days = mealsByDay(data.meals ?? []);
  return (
    <FlatList data={days} keyExtractor={(d) => d.date} contentContainerStyle={s.page}
      ListHeaderComponent={<View style={{ marginBottom: space.md }}>
        <Text style={[type.caption, { marginBottom: space.md }]}>What you ate, day by day. It stays on your phone (and your own cloud copy if sync is on), and you can delete any meal.</Text>
        <Button label="Add a meal" icon="add" variant="primary" onPress={() => onEdit(null)} />
      </View>}
      ListEmptyComponent={<Empty icon="restaurant-outline" title="No meals noted" body="Entirely optional. Some people like to note what they ate around training." />}
      renderItem={({ item }) => (
        <View style={{ marginBottom: space.md }}>
          <Text style={[type.label, { color: colors.textDim, marginBottom: 8 }]}>{item.date === ymd(Date.now()) ? 'Today' : nice(item.date)}</Text>
          <Group>{item.meals.map((m) => <Row key={m.id} title={SLOT_LABEL[m.slot]} subtitle={[m.foods.map((f) => f.name).join(', '), m.note].filter(Boolean).join('. ')} value={mealKcal(m) ? `${mealKcal(m)} kcal` : undefined} onPress={() => onEdit(m)} />)}</Group>
        </View>
      )} />
  );
}

export function MealEditor({ meal, add, addMany, onDone }: { meal: Meal | null; add?: MealFood; addMany?: MealFood[]; onDone: () => void }) {
  const { mealAction } = useStore();
  const today = ymd(Date.now());
  const [date, setDate] = useState(meal?.date ?? today);
  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? (() => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; })());
  const [foods, setFoods] = useState<MealFood[]>(meal?.foods ?? (addMany ?? (add ? [add] : [])));
  const [name, setName] = useState(''); const [amount, setAmount] = useState(''); const [kcal, setKcal] = useState('');
  const [note, setNote] = useState(meal?.note ?? '');
  const [err, setErr] = useState(''); const [confirm, setConfirm] = useState(false);
  const days = [0, 1, 2, 3, 4, 5, 6].map((k) => ymd(Date.now() - k * 86400000));
  const addFood = () => { if (!name.trim()) return; setFoods([...foods, { name: name.trim(), ...(amount.trim() ? { amount: amount.trim() } : {}), ...(Number(kcal) > 0 ? { kcal: Math.min(5000, Number(kcal)), source: 'typed' as const } : {}) }]); setName(''); setAmount(''); setKcal(''); };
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
        <Row key={i} title={f.name} subtitle={[f.amount, f.kcal ? `${f.kcal} kcal` : ''].filter(Boolean).join(', ')} right={<Pressable onPress={() => setFoods(foods.filter((_, j) => j !== i))} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}><Ionicons name="close-circle" size={22} color={colors.textFaint} /></Pressable>} />))}
      </Group>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 2 }}><Field label="Food" value={name} onChangeText={setName} placeholder="e.g. porridge" maxLength={80} onSubmitEditing={addFood} /></View>
        <View style={{ flex: 1 }}><Field label="Amount" value={amount} onChangeText={setAmount} placeholder="1 bowl" maxLength={30} /></View>
        <View style={{ flex: 1 }}><Field label="kcal" value={kcal} onChangeText={(v) => setKcal(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="350" maxLength={4} /></View>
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
  kcalBox: { marginTop: space.md, marginBottom: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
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
