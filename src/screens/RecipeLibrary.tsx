// Recipes: about 2,900 halal recipes (Wikibooks Cookbook, CC BY-SA 4.0), offline.
// Home: quick, well-known breakfasts, lunches and dinners. "Find a recipe" is a short guided walk-through (meal, what
// you have, your equipment, allergies and diet, cuisine and time) that ends in matching recipes. Every recipe shows its
// time, equipment and ingredients, links to its source page, and has a step-by-step cooking mode with timers.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAwake } from '../lib/awake';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Empty, Heading, Notice, Pill, PrimaryButton, SubHeader, useHardwareBack } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import {
  loadLibrary, loadRecipe, filterRecipes, foodGroups, timeLabel, equipmentLabels, mealsOf, sourceUrl, quickPicks, cuisineLabel,
  allergensIn, stepTimer, MEAL_LABEL, NO_FILTERS, QUICK_TITLE, ALLERGIES, DIETS,
  type Diet, type Filters, type FullRecipe, type Library, type Row,
} from '../lib/recipeLib';

const GROUP_ICON: Record<string, any> = { veg: 'leaf-outline', fruit: 'nutrition-outline', meat: 'restaurant-outline', fish: 'fish-outline', dairy: 'egg-outline', grain: 'pizza-outline', pulse: 'ellipse-outline', nut: 'apps-outline' };
const TIMES: [number | null, string][] = [[null, 'Any time'], [15, '15 min or less'], [30, '30 min or less'], [60, '1 hour or less']];
const MEAL_ICON: Record<string, any> = { breakfast: 'sunny-outline', lunch: 'partly-sunny-outline', dinner: 'moon-outline', snack: 'fast-food-outline', dessert: 'ice-cream-outline', drink: 'cafe-outline', side: 'restaurant-outline' };
/** "Shakshuka (2)" -> "Shakshuka": the number only tells apart two versions of a recipe in the library. */
export const showTitle = (t: string) => t.replace(/\s\(\d+\)$/, '');

type Mode = { m: 'home' } | { m: 'find'; step: number } | { m: 'results' } | { m: 'all'; q?: string };
// Opening a recipe swaps this screen out; these bring you back to the same place (results, finder step) afterwards.
let lastMode: Mode = { m: 'home' };
let lastFilters: Filters | null = null;

export function RecipeBrowser({ onOpen, footer }: { onOpen: (id: number) => void; footer?: React.ReactNode }) {
  const { data, set } = useStore();
  const prefs = data.foodPrefs ?? {};
  const [lib, setLib] = useState<Library | null | undefined>(undefined);
  const [mode, setModeState] = useState<Mode>(lastMode);
  const setMode = (m: Mode) => { lastMode = m; setModeState(m); };
  const [f, setFState] = useState<Filters>(lastFilters ?? { ...NO_FILTERS, have: prefs.have ?? [], equipment: prefs.equipment ?? [], allergies: prefs.allergies ?? [], diet: (prefs.diet as Diet) ?? 'any' });
  const setF = (fn: (x: Filters) => Filters) => setFState((x) => { const n = fn(x); lastFilters = n; return n; });
  useEffect(() => { loadLibrary().then(setLib); }, []);
  const up = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));
  // Food, kitchen, allergies and diet are remembered for next time; meal, cuisine and time are chosen each time.
  const remember = (p: Partial<Filters>) => { up(p); set({ foodPrefs: { ...prefs, have: p.have ?? f.have, equipment: p.equipment ?? f.equipment, allergies: p.allergies ?? f.allergies, diet: p.diet ?? f.diet } }); };
  useHardwareBack(() => setMode(mode.m === 'find' && mode.step > 0 ? { m: 'find', step: mode.step - 1 } : mode.m === 'results' ? { m: 'find', step: 4 } : { m: 'home' }), mode.m !== 'home');

  if (lib === undefined) return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (lib === null) return <View style={s.page}><Notice text="The recipe library is in the full FITSMEN app for Android. It is not in this preview." tone="accent" />{footer}</View>;
  if (mode.m === 'find') return <Finder lib={lib} f={f} step={mode.step} up={up} remember={remember} go={(step) => setMode(step >= STEPS.length ? { m: 'results' } : step < 0 ? { m: 'home' } : { m: 'find', step })} />;
  if (mode.m === 'results') return <Results lib={lib} f={f} onOpen={onOpen} onChange={() => setMode({ m: 'find', step: 0 })} onHome={() => setMode({ m: 'home' })} />;
  if (mode.m === 'all') return <Browse lib={lib} initialQ={mode.q ?? ''} onOpen={onOpen} onHome={() => setMode({ m: 'home' })} />;
  return <Home lib={lib} onOpen={onOpen} onFind={() => { up({ meal: null, cuisine: null, maxMinutes: null, q: '' }); setMode({ m: 'find', step: 0 }); }} onAll={(q) => setMode({ m: 'all', q })} footer={footer} />;
}

/* ---------------- Home: quick picks ---------------- */
function Home({ lib, onOpen, onFind, onAll, footer }: { lib: Library; onOpen: (id: number) => void; onFind: () => void; onAll: (q?: string) => void; footer?: React.ReactNode }) {
  const [q, setQ] = useState('');
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Pressable onPress={onFind} style={({ pressed }) => [s.hero, pressed && { opacity: 0.92 }]} accessibilityRole="button" accessibilityLabel="Find a recipe: answer a few questions">
        <LinearGradient pointerEvents="none" colors={['#5B3DF5', '#8B5CF6', '#EC4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={s.heroIcon}><Ionicons name="sparkles" size={22} color="#FFFFFF" /></View>
        <Text style={s.heroTitle}>Find a recipe</Text>
        <Text style={s.heroSub}>Tell us what you have, your kitchen and any allergies. We'll find what you can cook right now.</Text>
        <View style={s.heroBtn}><Text style={s.heroBtnText}>Start</Text><Ionicons name="arrow-forward" size={16} color="#5B3DF5" /></View>
      </Pressable>

      <View style={[s.search, { marginTop: space.md }]}>
        <Ionicons name="search" size={18} color={colors.textFaint} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => q.trim() && onAll(q.trim())} placeholder={`Search ${lib.meta.count.toLocaleString()} halal recipes`} placeholderTextColor={colors.textFaint}
          style={s.searchInput} returnKeyType="search" accessibilityLabel="Search recipes" maxLength={60} />
      </View>

      {(['breakfast', 'lunch', 'dinner'] as const).map((meal) => (
        <View key={meal}>
          <View style={s.rowHead}>
            <Ionicons name={MEAL_ICON[meal]} size={18} color={colors.text} />
            <Text style={s.rowTitle}>{QUICK_TITLE[meal]}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 20 }}>
            {quickPicks(lib, meal).map((r) => <QuickCard key={r[0]} lib={lib} row={r} onPress={() => onOpen(r[0])} />)}
          </ScrollView>
        </View>
      ))}
      <View style={{ marginTop: space.lg }}><Button label={`Browse all ${lib.meta.count.toLocaleString()} recipes`} icon="list-outline" onPress={() => onAll()} /></View>
      <Text style={[type.small, { marginTop: space.sm }]}>Everything here is halal: no pork, alcohol, gelatin or shellfish. Use halal meat.</Text>
      {footer}
      <Credit lib={lib} />
    </ScrollView>
  );
}

function QuickCard({ lib, row, onPress }: { lib: Library; row: Row; onPress: () => void }) {
  const veg = row[10] === 0 && !row[8].some((i) => ['fish', 'salmon', 'tuna'].includes(lib.meta.foods[i]?.[0]));
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.quick, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${showTitle(row[1])}, ${timeLabel(row)}`}>
      <Text style={s.quickTitle} numberOfLines={3}>{showTitle(row[1])}</Text>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Ionicons name="time-outline" size={14} color={colors.textDim} />
        <Text style={s.quickMeta}>{timeLabel(row).replace('about ', '~')}</Text>
        {veg ? <Ionicons name="leaf" size={13} color="#0E9F6E" style={{ marginLeft: 4 }} accessibilityLabel="Vegetarian" /> : null}
      </View>
    </Pressable>
  );
}

/* ---------------- Find a recipe: a short guided walk-through ---------------- */
const STEPS = ['Meal', 'Food you have', 'Your kitchen', 'Allergies and diet', 'Cuisine and time'] as const;

function Finder({ lib, f, step, up, remember, go }: { lib: Library; f: Filters; step: number; up: (p: Partial<Filters>) => void; remember: (p: Partial<Filters>) => void; go: (step: number) => void }) {
  const [group, setGroup] = useState<string | null>(null);
  const groups = foodGroups(lib.meta);
  const toggle = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const count = useMemo(() => filterRecipes(lib, f).length, [lib, f]);
  const next = () => { setGroup(null); go(step + 1); };
  const back = () => { if (group) setGroup(null); else go(step - 1); };

  let title = '', sub = '', body: React.ReactNode = null;
  if (step === 0) {
    title = 'What are you cooking?'; sub = 'Pick a meal, or any.';
    body = (<View style={s.grid}>
      {(['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink'] as const).map((m) => (
        <Pressable key={m} onPress={() => { up({ meal: m }); setGroup(null); go(1); }} style={({ pressed }) => [s.tile, f.meal === m && s.tileOn, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={MEAL_LABEL[m]}>
          <Ionicons name={MEAL_ICON[m]} size={26} color={f.meal === m ? colors.onInk : colors.text} />
          <Text style={[s.tileTitle, f.meal === m && { color: colors.onInk }]}>{MEAL_LABEL[m]}</Text>
        </Pressable>))}
      <Pressable onPress={() => { up({ meal: null }); go(1); }} style={({ pressed }) => [s.tile, f.meal === null && s.tileOn, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel="Any meal">
        <Ionicons name="apps-outline" size={26} color={f.meal === null ? colors.onInk : colors.text} />
        <Text style={[s.tileTitle, f.meal === null && { color: colors.onInk }]}>Any</Text>
      </Pressable>
    </View>);
  } else if (step === 1 && group) {
    const g = groups.find((x) => x[0] === group)!;
    const all = g[2].every(([k]) => f.have.includes(k));
    title = g[1]; sub = 'Tap everything you have. Salt, oil, spices and sauces count as already in your kitchen.';
    body = (<View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{g[2].map(([k, l]) => <Chip key={k} label={l} on={f.have.includes(k)} onPress={() => remember({ have: toggle(f.have, k) })} />)}</View>
      <Button label={all ? 'Untick all' : 'I have all of these'} size="sm" variant="ghost" style={{ marginTop: space.md }}
        onPress={() => remember({ have: all ? f.have.filter((x) => !g[2].some(([k]) => k === x)) : [...new Set([...f.have, ...g[2].map(([k]) => k)])] })} />
    </View>);
  } else if (step === 1) {
    title = 'What food do you have?'; sub = 'Pick a group, then the foods. Skip to see everything.';
    body = (<View style={s.grid}>{groups.map(([g, label, items]) => {
      const n = items.filter(([k]) => f.have.includes(k)).length;
      return (
        <Pressable key={g} onPress={() => setGroup(g)} style={({ pressed }) => [s.tile, n > 0 && s.tileOn, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${label}, ${n} chosen`}>
          <Ionicons name={GROUP_ICON[g] ?? 'ellipse-outline'} size={24} color={n ? colors.onInk : colors.text} />
          <Text style={[s.tileTitle, n > 0 && { color: colors.onInk }]}>{label}</Text>
          <Text style={[s.tileSub, n > 0 && { color: colors.onInk }]}>{n ? `${n} chosen` : `${items.length} foods`}</Text>
        </Pressable>);
    })}</View>);
  } else if (step === 2) {
    title = 'What is in your kitchen?'; sub = 'Recipes that need anything else are hidden. Pans, pots, knives and bowls count as given.';
    body = (<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {lib.meta.equipment.map(([k, l]) => <Chip key={k} label={l} on={f.equipment.includes(k)} onPress={() => remember({ equipment: toggle(f.equipment, k) })} />)}
    </View>);
  } else if (step === 3) {
    title = 'Allergies and diet'; sub = 'Recipes with these as a main ingredient are left out. Each recipe page also checks the full list.';
    body = (<View>
      <Text style={s.label}>Allergies</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{ALLERGIES.map(([k, l]) => <Chip key={k} label={l} on={(f.allergies ?? []).includes(k)} onPress={() => remember({ allergies: toggle(f.allergies ?? [], k) })} />)}</View>
      <Text style={s.label}>Diet</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{DIETS.map(([k, l]) => <Chip key={k} label={l} on={(f.diet ?? 'any') === k} onPress={() => remember({ diet: k })} />)}</View>
    </View>);
  } else {
    title = 'Cuisine and time'; sub = 'Any is fine too.';
    body = (<View>
      <Text style={s.label}>Cuisine</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any" on={f.cuisine === null} onPress={() => up({ cuisine: null })} />
        {lib.meta.cuisines.map((c, i) => <Chip key={c} label={cuisineLabel(c)} on={f.cuisine === i} onPress={() => up({ cuisine: f.cuisine === i ? null : i })} />)}
      </View>
      <Text style={s.label}>Time</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{TIMES.map(([m, l]) => <Chip key={l} label={l} on={f.maxMinutes === m} onPress={() => up({ maxMinutes: m })} />)}</View>
    </View>);
  }
  const last = step === STEPS.length - 1;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.page}>
        <SubHeader onBack={back} backLabel={group ? 'Food groups' : step === 0 ? 'Recipes' : STEPS[step - 1]} />
        <Text style={s.stepNo}>Step {step + 1} of {STEPS.length}</Text>
        <View style={s.progress}>{STEPS.map((_, i) => <View key={i} style={[s.progressBit, i <= step && { backgroundColor: colors.purple }]} />)}</View>
        <Text style={s.stepTitle}>{title}</Text>
        <Text style={[type.caption, { marginBottom: space.md }]}>{sub}</Text>
        {body}
      </ScrollView>
      {step > 0 && <View style={s.bar}>
        <Text style={s.barCount}>{count.toLocaleString()} recipe{count === 1 ? '' : 's'} match</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {step === 1 && !group && f.have.length === 0 ? <Button label="Skip" variant="ghost" onPress={next} /> : null}
          {group ? <PrimaryButton label="Done" onPress={() => setGroup(null)} /> : <PrimaryButton label={last ? 'Show recipes' : 'Next'} onPress={next} />}
        </View>
      </View>}
    </View>
  );
}

/* ---------------- Results ---------------- */
function Results({ lib, f, onOpen, onChange, onHome }: { lib: Library; f: Filters; onOpen: (id: number) => void; onChange: () => void; onHome: () => void }) {
  const [missingOk, setMissingOk] = useState(1);
  const ff = { ...f, missingOk };
  const results = useMemo(() => filterRecipes(lib, ff), [lib, f, missingOk]);
  const [shown, setShown] = useState(40);
  const chips = [f.meal ? MEAL_LABEL[f.meal] : 'Any meal', f.have.length ? `${f.have.length} foods` : 'Any food', f.equipment.length ? `${f.equipment.length} kitchen items` : 'Any kitchen',
    ...(f.allergies ?? []).map((a) => `No ${ALLERGIES.find((x) => x[0] === a)?.[1].toLowerCase()}`), ...(f.diet && f.diet !== 'any' ? [f.diet === 'vegan' ? 'Vegan' : 'Vegetarian'] : []),
    f.cuisine !== null ? cuisineLabel(lib.meta.cuisines[f.cuisine]) : 'Any cuisine', ...(f.maxMinutes ? [`${f.maxMinutes} min or less`] : [])];
  return (
    <FlatList data={results.slice(0, shown)} keyExtractor={(m) => String(m.row[0])} contentContainerStyle={s.page}
      onEndReached={() => setShown((n) => Math.min(results.length, n + 40))} onEndReachedThreshold={0.6}
      ListHeaderComponent={<View>
        <SubHeader onBack={onHome} backLabel="Recipes" title="Your recipes" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{chips.map((c) => <Pill key={c} label={c} tone="neutral" />)}</View>
        <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button label="Change answers" icon="options-outline" size="sm" variant="ghost" onPress={onChange} /></View>
        {f.have.length > 0 && <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          <Chip label="Only what I have" on={missingOk === 0} onPress={() => setMissingOk(0)} />
          <Chip label="Missing 1" on={missingOk === 1} onPress={() => setMissingOk(1)} />
          <Chip label="Missing 2" on={missingOk === 2} onPress={() => setMissingOk(2)} />
        </View>}
        <Text style={[type.caption, { marginTop: space.md, marginBottom: 8 }]}>{results.length.toLocaleString()} recipe{results.length === 1 ? '' : 's'}, best matches first.</Text>
      </View>}
      ListEmptyComponent={<Empty icon="restaurant-outline" title="Nothing matches yet" body={f.have.length ? 'Try "Missing 2", tick a few more foods, or change the cuisine to Any.' : 'Try fewer answers, like Any cuisine or Any time.'}>
        <Button label="Change answers" onPress={onChange} /></Empty>}
      renderItem={({ item }) => <RecipeRow lib={lib} row={item.row} missing={item.missing} onPress={() => onOpen(item.row[0])} />}
    />
  );
}

/* ---------------- Browse all ---------------- */
function Browse({ lib, initialQ, onOpen, onHome }: { lib: Library; initialQ: string; onOpen: (id: number) => void; onHome: () => void }) {
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, q: initialQ });
  const [shown, setShown] = useState(40);
  const up = (p: Partial<Filters>) => { setF((x) => ({ ...x, ...p })); setShown(40); };
  const results = useMemo(() => filterRecipes(lib, f), [lib, f]);
  return (
    <FlatList data={results.slice(0, shown)} keyExtractor={(m) => String(m.row[0])} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      onEndReached={() => setShown((n) => Math.min(results.length, n + 40))} onEndReachedThreshold={0.6}
      ListHeaderComponent={<View>
        <SubHeader onBack={onHome} backLabel="Recipes" title="All recipes" />
        <View style={s.search}>
          <Ionicons name="search" size={18} color={colors.textFaint} />
          <TextInput value={f.q} onChangeText={(q) => up({ q })} placeholder="Search by name or food" placeholderTextColor={colors.textFaint} style={s.searchInput} returnKeyType="search" accessibilityLabel="Search recipes" maxLength={60} />
          {f.q ? <Pressable onPress={() => up({ q: '' })} hitSlop={10} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={colors.textFaint} /></Pressable> : null}
        </View>
        <Text style={s.label}>Meal</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip label="All" on={!f.meal} onPress={() => up({ meal: null })} />
          {lib.meta.meals.map((m) => <Chip key={m} label={MEAL_LABEL[m] ?? m} on={f.meal === m} onPress={() => up({ meal: f.meal === m ? null : m })} />)}
        </ScrollView>
        <Text style={s.label}>Cuisine</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip label="All" on={f.cuisine === null} onPress={() => up({ cuisine: null })} />
          {lib.meta.cuisines.map((c, i) => <Chip key={c} label={cuisineLabel(c)} on={f.cuisine === i} onPress={() => up({ cuisine: f.cuisine === i ? null : i })} />)}
        </ScrollView>
        <Text style={s.label}>Time</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {TIMES.map(([m, l]) => <Chip key={l} label={l} on={f.maxMinutes === m} onPress={() => up({ maxMinutes: m })} />)}
        </ScrollView>
        <Text style={[type.caption, { marginTop: space.md, marginBottom: 8 }]}>{results.length.toLocaleString()} recipes</Text>
      </View>}
      ListEmptyComponent={<Empty icon="search-outline" title="No recipes match" body="Try fewer filters or another word." />}
      ListFooterComponent={<Credit lib={lib} />}
      renderItem={({ item }) => <RecipeRow lib={lib} row={item.row} missing={item.missing} onPress={() => onOpen(item.row[0])} />}
    />
  );
}

function RecipeRow({ lib, row, missing, onPress }: { lib: Library; row: Row; missing: string[]; onPress: () => void }) {
  const meals = mealsOf(lib, row).map((m) => MEAL_LABEL[m] ?? m).slice(0, 2).join(', ');
  const cuisine = row[3] >= 0 ? cuisineLabel(lib.meta.cuisines[row[3]]) : '';
  const equip = equipmentLabels(lib, row);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${showTitle(row[1])}, ${timeLabel(row)}`}>
      <Text style={s.cardTitle} numberOfLines={2}>{showTitle(row[1])}</Text>
      <Text style={s.cardMeta} numberOfLines={1}>{[timeLabel(row), meals, cuisine].filter(Boolean).join('  ·  ')}</Text>
      {equip.length > 0 && <Text style={s.cardEquip} numberOfLines={1}>{equip.join(', ')}</Text>}
      {missing.length > 0 ? <Text style={s.missing} numberOfLines={1}>Missing: {missing.join(', ')}</Text> : null}
    </Pressable>
  );
}

function Credit({ lib }: { lib: Library }) {
  return (
    <Text style={[type.small, { marginTop: space.lg }]}>
      Recipes from the <Text style={{ color: colors.purple }} onPress={() => Linking.openURL(lib.meta.sourceUrl)}>Wikibooks Cookbook</Text>, {lib.meta.license}, written by its contributors. FITSMEN left out every recipe that is not halal (Hanafi) and swapped a few side ingredients for halal ones; those recipes say so.
    </Text>
  );
}

/* ---------------- One recipe ---------------- */
export function LibRecipeView({ id, onBack }: { id: number; onBack: () => void }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [r, setR] = useState<FullRecipe | null | undefined>(undefined);
  const [cooking, setCooking] = useState(false);
  useEffect(() => { loadLibrary().then(setLib); loadRecipe(id).then(setR); }, [id]);
  const row = lib?.rows.find((x) => x[0] === id);
  if (r === undefined || !lib || !row) return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (r === null) return <View style={s.page}><SubHeader onBack={onBack} backLabel="Recipes" title="Recipe" /><Notice text="This recipe could not be opened." /></View>;
  const equip = r.e?.length ? r.e : equipmentLabels(lib, row);
  const allergens = allergensIn(r.i);
  let n = 0;
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Recipes" title={showTitle(row[1])} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pill label={timeLabel(row)} tone="neutral" />
        {r.s ? <Pill label={`Serves ${r.s}`} tone="neutral" /> : null}
        {row[3] >= 0 ? <Pill label={cuisineLabel(lib.meta.cuisines[row[3]])} tone="neutral" /> : null}
        <Pill label="Halal" tone="success" />
      </View>
      <View style={{ marginTop: space.md }}><PrimaryButton label="Start cooking, step by step" icon="play" onPress={() => setCooking(true)} /></View>
      {row[10] ? <View style={{ marginTop: space.md }}><Notice text="Use halal (zabiha) meat." tone="accent" /></View> : null}
      {r.h?.length ? <View style={{ marginTop: space.md }}><Notice text={`Made halal: ${r.h.join('. ')}.`} tone="accent" /></View> : null}
      {allergens.length > 0 && <View style={{ marginTop: space.md }}><Notice text={`Contains or may contain: ${allergens.join(', ')}. Check the ingredients if you have an allergy.`} tone="warning" /></View>}

      {equip.length > 0 && <>
        <Heading title="Equipment" style={{ marginTop: space.lg }} />
        <View style={s.box}>{equip.map((e, i) => <Text key={i} style={s.line}>•  {e}</Text>)}</View>
      </>}
      <Heading title="Ingredients" style={{ marginTop: space.lg }} />
      <View style={s.box}>{r.i.map((x, i) => x.startsWith('# ')
        ? <Text key={i} style={[s.sub, i > 0 && { marginTop: 10 }]}>{x.slice(2)}</Text>
        : <Text key={i} style={s.line}>•  {x}</Text>)}</View>
      <Heading title="Steps" style={{ marginTop: space.lg }} />
      {r.p.map((x, i) => {
        if (x.startsWith('# ')) return <Text key={i} style={[s.sub, { marginTop: 8, marginBottom: 8 }]}>{x.slice(2)}</Text>;
        n += 1;
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
            <View style={s.stepDot}><Text style={{ fontFamily: font.display, color: colors.onInk, fontSize: 13 }}>{n}</Text></View>
            <Text style={[type.body, { flex: 1 }]}>{x}</Text>
          </View>
        );
      })}
      <Text style={[type.small, { marginTop: space.md }]}>Cook meat until there is no pink inside, and ask an adult for help with hot oil or sharp knives if you need it.</Text>
      <Text style={[type.small, { marginTop: space.sm }]}>
        From the Wikibooks Cookbook, {lib.meta.license}. <Text style={{ color: colors.purple }} onPress={() => Linking.openURL(sourceUrl(r))}>Open the original page</Text>.
      </Text>
      {cooking && <CookMode title={showTitle(row[1])} r={r} onClose={() => setCooking(false)} />}
    </ScrollView>
  );
}

/* ---------------- Cook mode: one step at a time, with timers ---------------- */
function CookMode({ title, r, onClose }: { title: string; r: FullRecipe; onClose: () => void }) {
  useAwake(true);   // hands are busy cooking
  const steps = r.p.filter((x) => !x.startsWith('# '));
  const ingredients = r.i.filter((x) => !x.startsWith('# '));
  const [at, setAt] = useState(-1);   // -1 = get everything ready, steps.length = done
  const [got, setGot] = useState<number[]>([]);
  const [timer, setTimer] = useState<{ end: number; label: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => { if (!timer) return; tick.current = setInterval(() => setNow(Date.now()), 500); return () => { if (tick.current) clearInterval(tick.current); }; }, [timer]);
  const left = timer ? Math.max(0, Math.round((timer.end - now) / 1000)) : 0;
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const t = at >= 0 && at < steps.length ? stepTimer(steps[at]) : null;
  const pct = at < 0 ? 0 : Math.min(1, (at + 1) / steps.length);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: game.bg }}>
        <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
          <View style={s.cookTop}>
            <Text style={s.cookTitle} numberOfLines={1}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close cooking mode"><Ionicons name="close" size={26} color={game.text} /></Pressable>
          </View>
          <View style={s.cookTrack}><View style={[s.cookFill, { width: `${pct * 100}%` }]} /></View>
          {timer && <Pressable onPress={() => setTimer(null)} style={[s.timer, left === 0 && { backgroundColor: '#3DDC84' }]} accessibilityRole="button" accessibilityLabel={left ? `Timer ${mmss(left)} left, tap to stop` : 'Timer done, tap to clear'}>
            <Ionicons name={left ? 'timer-outline' : 'checkmark-circle'} size={20} color="#0E0E14" />
            <Text style={s.timerText}>{left ? `${mmss(left)} left (${timer.label})` : `${timer.label} timer done`}</Text>
          </Pressable>}
          <ScrollView contentContainerStyle={{ padding: 24, flexGrow: 1 }}>
            {at < 0 ? (<>
              <Text style={s.cookKicker}>Before you start</Text>
              <Text style={s.cookHead}>Get everything ready</Text>
              <Text style={s.cookHint}>Tap each one as you put it out.</Text>
              {ingredients.map((x, i) => {
                const on = got.includes(i);
                return (
                  <Pressable key={i} onPress={() => setGot(on ? got.filter((g) => g !== i) : [...got, i])} style={s.check} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? '#3DDC84' : game.dim} />
                    <Text style={[s.checkText, on && { color: game.dim, textDecorationLine: 'line-through' }]}>{x}</Text>
                  </Pressable>);
              })}
            </>) : at < steps.length ? (<>
              <Text style={s.cookKicker}>Step {at + 1} of {steps.length}</Text>
              <Text style={s.cookStep}>{steps[at]}</Text>
              {t && <Pressable onPress={() => setTimer({ end: Date.now() + t.seconds * 1000, label: t.label })} style={s.timerBtn} accessibilityRole="button" accessibilityLabel={`Start a ${t.label} timer`}>
                <Ionicons name="timer-outline" size={20} color="#FFFFFF" /><Text style={s.timerBtnText}>Start {t.label} timer</Text>
              </Pressable>}
            </>) : (
              <View style={{ alignItems: 'center', marginTop: 60 }}>
                <Ionicons name="restaurant" size={56} color="#3DDC84" />
                <Text style={[s.cookHead, { textAlign: 'center', marginTop: 16 }]}>Done. Enjoy your meal!</Text>
                <Text style={[s.cookHint, { textAlign: 'center' }]}>Good food is part of training. Nice cooking.</Text>
              </View>
            )}
          </ScrollView>
          <View style={s.cookBar}>
            {at >= 0 && at <= steps.length ? <Pressable onPress={() => setAt(at - 1)} style={[s.cookBtn, s.cookBtnGhost]} accessibilityRole="button"><Ionicons name="arrow-back" size={20} color={game.text} /><Text style={[s.cookBtnText, { color: game.text }]}>Back</Text></Pressable> : <View style={{ flex: 1 }} />}
            {at < steps.length
              ? <Pressable onPress={() => setAt(at + 1)} style={s.cookBtn} accessibilityRole="button"><Text style={s.cookBtnText}>{at < 0 ? 'Start cooking' : at === steps.length - 1 ? 'Finish' : 'Next step'}</Text><Ionicons name="arrow-forward" size={20} color="#0E0E14" /></Pressable>
              : <Pressable onPress={onClose} style={s.cookBtn} accessibilityRole="button"><Text style={s.cookBtnText}>Close</Text></Pressable>}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.xl },
  hero: { borderRadius: radius.lg, padding: 20, overflow: 'hidden', minHeight: 190 },
  heroIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: font.display, fontSize: 28, color: '#FFFFFF', marginTop: 12, letterSpacing: -0.6 },
  heroSub: { fontFamily: font.regular, fontSize: 14.5, color: 'rgba(255,255,255,0.9)', marginTop: 4, lineHeight: 20 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, backgroundColor: '#FFFFFF', paddingHorizontal: 16, height: 40, borderRadius: 999 },
  heroBtnText: { fontFamily: font.semibold, fontSize: 15, color: '#5B3DF5' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15.5, color: colors.text, paddingVertical: 0 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.lg, marginBottom: 10 },
  rowTitle: { fontFamily: font.display, fontSize: 19, color: colors.text },
  quick: { width: 150, height: 128, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  quickTitle: { fontFamily: font.semibold, fontSize: 15.5, lineHeight: 20, color: colors.text },
  quickMeta: { fontFamily: font.medium, fontSize: 13, color: colors.textDim },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '47%', flexGrow: 1, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4, minHeight: 96 },
  tileOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tileTitle: { fontFamily: font.semibold, fontSize: 15.5, color: colors.text, marginTop: 6 },
  tileSub: { fontFamily: font.regular, fontSize: 12.5, color: colors.textDim },
  stepNo: { fontFamily: font.semibold, fontSize: 13, color: colors.purple },
  progress: { flexDirection: 'row', gap: 6, marginTop: 8, marginBottom: space.md },
  progressBit: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.surfaceHigher },
  stepTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: colors.text, letterSpacing: -0.6 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong, backgroundColor: colors.bg },
  barCount: { fontFamily: font.medium, fontSize: 13.5, color: colors.textDim, flexShrink: 1 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.textDim, marginTop: space.md, marginBottom: 8 },
  chips: { gap: 8, paddingRight: 20 },
  card: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: 10 },
  cardTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.text },
  cardMeta: { fontFamily: font.regular, fontSize: 13, color: colors.textDim, marginTop: 4 },
  cardEquip: { fontFamily: font.regular, fontSize: 12.5, color: colors.textFaint, marginTop: 2 },
  missing: { fontFamily: font.medium, fontSize: 12.5, color: colors.purple, marginTop: 6 },
  box: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  line: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.text, marginBottom: 4 },
  sub: { fontFamily: font.semibold, fontSize: 14, color: colors.textDim },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  cookTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
  cookTitle: { flex: 1, fontFamily: font.semibold, fontSize: 16, color: game.text },
  cookTrack: { height: 5, marginHorizontal: 20, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  cookFill: { height: 5, backgroundColor: '#3DDC84' },
  cookKicker: { fontFamily: font.semibold, fontSize: 14, color: '#B9AEFF' },
  cookHead: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: game.text, marginTop: 6 },
  cookHint: { fontFamily: font.regular, fontSize: 15, color: game.dim, marginTop: 4, marginBottom: 12 },
  cookStep: { fontFamily: font.medium, fontSize: 24, lineHeight: 34, color: game.text, marginTop: 12 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  checkText: { flex: 1, fontFamily: font.regular, fontSize: 17, lineHeight: 24, color: game.text },
  timerBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 24, paddingHorizontal: 18, height: 48, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' },
  timerBtnText: { fontFamily: font.semibold, fontSize: 16, color: '#FFFFFF' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginTop: 12, paddingHorizontal: 14, height: 44, borderRadius: 999, backgroundColor: '#FFC857', alignSelf: 'flex-start' },
  timerText: { fontFamily: font.semibold, fontSize: 15, color: '#0E0E14', fontVariant: ['tabular-nums'] },
  cookBar: { flexDirection: 'row', gap: 12, padding: 20 },
  cookBtn: { flex: 1, height: 56, borderRadius: 999, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  cookBtnGhost: { backgroundColor: 'rgba(255,255,255,0.12)' },
  cookBtnText: { fontFamily: font.semibold, fontSize: 17, color: '#0E0E14' },
});
