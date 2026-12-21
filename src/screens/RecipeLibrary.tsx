// The recipe library: about 2,900 halal recipes (Wikibooks Cookbook, CC BY-SA 4.0), offline.
// Filters: what you have (pick food groups first, then the foods), your equipment, breakfast/lunch/dinner and more,
// cuisine and time. Every recipe shows its time, equipment and ingredients, and links to its source page.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Empty, Heading, Notice, Pill, PrimaryButton, SubHeader } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import {
  loadLibrary, loadRecipe, filterRecipes, foodGroups, timeLabel, equipmentLabels, mealsOf, sourceUrl,
  MEAL_LABEL, NO_FILTERS, type Filters, type FullRecipe, type Library, type Row,
} from '../lib/recipeLib';

const GROUP_ICON: Record<string, any> = { veg: 'leaf-outline', fruit: 'nutrition-outline', meat: 'restaurant-outline', fish: 'fish-outline', dairy: 'egg-outline', grain: 'pizza-outline', pulse: 'ellipse-outline', nut: 'apps-outline' };
const TIMES: [number | null, string][] = [[null, 'Any time'], [15, '15 min or less'], [30, '30 min or less'], [60, '1 hour or less']];

export function RecipeBrowser({ onOpen, footer }: { onOpen: (id: number) => void; footer?: React.ReactNode }) {
  const { data, set } = useStore();
  const [lib, setLib] = useState<Library | null | undefined>(undefined);
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, have: data.foodPrefs?.have ?? [], equipment: data.foodPrefs?.equipment ?? [] });
  const [picker, setPicker] = useState<'have' | 'equipment' | null>(null);
  const [shown, setShown] = useState(40);
  useEffect(() => { loadLibrary().then(setLib); }, []);
  const up = (p: Partial<Filters>) => { setF((x) => ({ ...x, ...p })); setShown(40); };
  const save = (p: { have?: string[]; equipment?: string[] }) => { set({ foodPrefs: { ...(data.foodPrefs ?? {}), ...p } }); up(p); };
  const results = useMemo(() => (lib ? filterRecipes(lib, f) : []), [lib, f]);

  if (lib === undefined) return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (lib === null) return <View style={s.page}><Notice text="The recipe library is in the full FITSMEN app for Android. It is not in this preview." tone="accent" />{footer}</View>;
  if (picker === 'have') return <HavePicker lib={lib} value={f.have} onDone={(have) => { save({ have }); setPicker(null); }} />;
  if (picker === 'equipment') return <EquipmentPicker lib={lib} value={f.equipment} onDone={(equipment) => { save({ equipment }); setPicker(null); }} />;

  const haveCount = f.have.length; const equipCount = f.equipment.length;
  const header = (
    <View>
      <View style={s.search}>
        <Ionicons name="search" size={18} color={colors.textFaint} />
        <TextInput value={f.q} onChangeText={(q) => up({ q })} placeholder={`Search ${lib.meta.count.toLocaleString()} halal recipes`} placeholderTextColor={colors.textFaint}
          style={s.searchInput} returnKeyType="search" accessibilityLabel="Search recipes" maxLength={60} />
        {f.q ? <Pressable onPress={() => up({ q: '' })} hitSlop={10} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={colors.textFaint} /></Pressable> : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md }}>
        <Pressable style={[s.bigFilter, haveCount > 0 && s.bigOn]} onPress={() => setPicker('have')} accessibilityRole="button" accessibilityLabel={`What I have, ${haveCount} foods chosen`}>
          <Ionicons name="basket-outline" size={22} color={haveCount ? colors.onInk : colors.text} />
          <Text style={[s.bigTitle, haveCount > 0 && { color: colors.onInk }]}>What I have</Text>
          <Text style={[s.bigSub, haveCount > 0 && { color: colors.onInk }]}>{haveCount ? `${haveCount} food${haveCount === 1 ? '' : 's'}` : 'Tap to choose'}</Text>
        </Pressable>
        <Pressable style={[s.bigFilter, equipCount > 0 && s.bigOn]} onPress={() => setPicker('equipment')} accessibilityRole="button" accessibilityLabel={`My equipment, ${equipCount} chosen`}>
          <Ionicons name="flame-outline" size={22} color={equipCount ? colors.onInk : colors.text} />
          <Text style={[s.bigTitle, equipCount > 0 && { color: colors.onInk }]}>My kitchen</Text>
          <Text style={[s.bigSub, equipCount > 0 && { color: colors.onInk }]}>{equipCount ? `${equipCount} thing${equipCount === 1 ? '' : 's'}` : 'Any equipment'}</Text>
        </Pressable>
      </View>
      {haveCount > 0 && <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <Chip label="Only what I have" on={f.missingOk === 0} onPress={() => up({ missingOk: 0 })} />
        <Chip label="Missing 1" on={f.missingOk === 1} onPress={() => up({ missingOk: 1 })} />
        <Chip label="Missing 2" on={f.missingOk === 2} onPress={() => up({ missingOk: 2 })} />
      </View>}

      <Text style={s.label}>Meal</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip label="All" on={!f.meal} onPress={() => up({ meal: null })} />
        {lib.meta.meals.map((m) => <Chip key={m} label={MEAL_LABEL[m] ?? m} on={f.meal === m} onPress={() => up({ meal: f.meal === m ? null : m })} />)}
      </ScrollView>
      <Text style={s.label}>Cuisine</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip label="All" on={f.cuisine === null} onPress={() => up({ cuisine: null })} />
        {lib.meta.cuisines.map((c, i) => <Chip key={c} label={c} on={f.cuisine === i} onPress={() => up({ cuisine: f.cuisine === i ? null : i })} />)}
      </ScrollView>
      <Text style={s.label}>Time</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {TIMES.map(([m, l]) => <Chip key={l} label={l} on={f.maxMinutes === m} onPress={() => up({ maxMinutes: m })} />)}
      </ScrollView>
      <Text style={[type.caption, { marginTop: space.md, marginBottom: 8 }]}>
        {results.length.toLocaleString()} recipe{results.length === 1 ? '' : 's'}. All halal: no pork, alcohol, gelatin or shellfish. Use halal meat.
      </Text>
    </View>
  );
  return (
    <FlatList
      data={results.slice(0, shown)} keyExtractor={(m) => String(m.row[0])} contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled" ListHeaderComponent={header} onEndReached={() => setShown((n) => Math.min(results.length, n + 40))} onEndReachedThreshold={0.6}
      ListEmptyComponent={<Empty icon="restaurant-outline" title="No recipes match" body={haveCount ? 'Try "Missing 2", or add a few more foods you have.' : 'Try fewer filters.'} />}
      ListFooterComponent={<View>{footer}<Credit lib={lib} /></View>}
      renderItem={({ item }) => <RecipeRow lib={lib} row={item.row} missing={item.missing} onPress={() => onOpen(item.row[0])} />}
    />
  );
}

function RecipeRow({ lib, row, missing, onPress }: { lib: Library; row: Row; missing: string[]; onPress: () => void }) {
  const meals = mealsOf(lib, row).map((m) => MEAL_LABEL[m] ?? m).slice(0, 2).join(', ');
  const cuisine = row[3] >= 0 ? lib.meta.cuisines[row[3]] : '';
  const equip = equipmentLabels(lib, row);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${row[1]}, ${timeLabel(row)}`}>
      <Text style={s.cardTitle} numberOfLines={2}>{row[1]}</Text>
      <Text style={s.cardMeta} numberOfLines={1}>{[timeLabel(row), meals, cuisine].filter(Boolean).join('  ·  ')}</Text>
      {equip.length > 0 && <Text style={s.cardEquip} numberOfLines={1}>{equip.join(', ')}</Text>}
      {missing.length > 0 ? <Text style={s.missing} numberOfLines={1}>Missing: {missing.join(', ')}</Text> : null}
    </Pressable>
  );
}

/** Step 1: tap the food groups you have. Step 2: inside each group, tap the foods. */
function HavePicker({ lib, value, onDone }: { lib: Library; value: string[]; onDone: (have: string[]) => void }) {
  const groups = foodGroups(lib.meta);
  const [have, setHave] = useState<string[]>(value);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setHave((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  if (open) {
    const g = groups.find((x) => x[0] === open)!;
    const all = g[2].every(([k]) => have.includes(k));
    return (
      <ScrollView contentContainerStyle={s.page}>
        <SubHeader onBack={() => setOpen(null)} backLabel="Food groups" title={g[1]} />
        <Text style={[type.caption, { marginBottom: space.md }]}>Tap everything you have. Salt, oil, spices, herbs and sauces are taken as already in your kitchen.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {g[2].map(([k, l]) => <Chip key={k} label={l} on={have.includes(k)} onPress={() => toggle(k)} />)}
        </View>
        <Button label={all ? 'Untick all' : 'I have all of these'} size="sm" variant="ghost" style={{ marginTop: space.md }}
          onPress={() => setHave((h) => (all ? h.filter((x) => !g[2].some(([k]) => k === x)) : [...new Set([...h, ...g[2].map(([k]) => k)])]))} />
        <View style={{ marginTop: space.lg }}><PrimaryButton label="Done" onPress={() => setOpen(null)} /></View>
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={() => onDone(have)} backLabel="Recipes" title="What do you have?" />
      <Text style={[type.caption, { marginBottom: space.md }]}>Pick a food group, then the foods you have. Recipes that use them come first.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {groups.map(([g, label, items]) => {
          const n = items.filter(([k]) => have.includes(k)).length;
          return (
            <Pressable key={g} onPress={() => setOpen(g)} style={({ pressed }) => [s.group, n > 0 && s.bigOn, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${label}, ${n} chosen`}>
              <Ionicons name={GROUP_ICON[g] ?? 'ellipse-outline'} size={24} color={n ? colors.onInk : colors.text} />
              <Text style={[s.bigTitle, n > 0 && { color: colors.onInk }]}>{label}</Text>
              <Text style={[s.bigSub, n > 0 && { color: colors.onInk }]}>{n ? `${n} chosen` : `${items.length} foods`}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ marginTop: space.lg }}><PrimaryButton label={have.length ? `Show recipes (${have.length} foods)` : 'Show all recipes'} onPress={() => onDone(have)} /></View>
      {have.length > 0 && <Button label="Clear everything" variant="ghost" size="sm" onPress={() => setHave([])} style={{ marginTop: space.sm }} />}
    </ScrollView>
  );
}

function EquipmentPicker({ lib, value, onDone }: { lib: Library; value: string[]; onDone: (e: string[]) => void }) {
  const [eq, setEq] = useState<string[]>(value);
  const toggle = (k: string) => setEq((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={() => onDone(eq)} backLabel="Recipes" title="My kitchen" />
      <Text style={[type.caption, { marginBottom: space.md }]}>Tap what you have. Recipes that need anything else are hidden. Pans, pots, knives and bowls are taken as given. Nothing ticked means any equipment.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {lib.meta.equipment.map(([k, l]) => <Chip key={k} label={l} on={eq.includes(k)} onPress={() => toggle(k)} />)}
      </View>
      <View style={{ marginTop: space.lg }}><PrimaryButton label="Show recipes" onPress={() => onDone(eq)} /></View>
      {eq.length > 0 && <Button label="Any equipment" variant="ghost" size="sm" onPress={() => setEq([])} style={{ marginTop: space.sm }} />}
    </ScrollView>
  );
}

function Credit({ lib }: { lib: Library }) {
  return (
    <Text style={[type.small, { marginTop: space.lg }]}>
      Recipes from the <Text style={{ color: colors.purple }} onPress={() => Linking.openURL(lib.meta.sourceUrl)}>Wikibooks Cookbook</Text>, {lib.meta.license}, written by its contributors. FITSMEN left out every recipe that is not halal (Hanafi) and swapped a few side ingredients for halal ones; those recipes say so.
    </Text>
  );
}

/** One recipe: time, equipment, ingredients and steps, with the source. */
export function LibRecipeView({ id, onBack }: { id: number; onBack: () => void }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [r, setR] = useState<FullRecipe | null | undefined>(undefined);
  useEffect(() => { loadLibrary().then(setLib); loadRecipe(id).then(setR); }, [id]);
  const row = lib?.rows.find((x) => x[0] === id);
  if (r === undefined || !lib || !row) return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (r === null) return <View style={s.page}><SubHeader onBack={onBack} backLabel="Recipes" title="Recipe" /><Notice text="This recipe could not be opened." /></View>;
  const equip = r.e?.length ? r.e : equipmentLabels(lib, row);
  let n = 0;
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Recipes" title={row[1]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pill label={timeLabel(row)} tone="neutral" />
        {r.s ? <Pill label={`Serves ${r.s}`} tone="neutral" /> : null}
        {row[3] >= 0 ? <Pill label={lib.meta.cuisines[row[3]]} tone="neutral" /> : null}
        <Pill label="Halal" tone="success" />
      </View>
      {row[10] ? <View style={{ marginTop: space.md }}><Notice text="Use halal (zabiha) meat." tone="accent" /></View> : null}
      {r.h?.length ? <View style={{ marginTop: space.md }}><Notice text={`Made halal: ${r.h.join('. ')}.`} tone="accent" /></View> : null}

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
            <View style={s.stepNo}><Text style={{ fontFamily: font.display, color: colors.onInk, fontSize: 13 }}>{n}</Text></View>
            <Text style={[type.body, { flex: 1 }]}>{x}</Text>
          </View>
        );
      })}
      <Text style={[type.small, { marginTop: space.md }]}>Cook meat until there is no pink inside, and ask an adult for help with hot oil or sharp knives if you need it.</Text>
      <Text style={[type.small, { marginTop: space.sm }]}>
        From the Wikibooks Cookbook, {lib.meta.license}. <Text style={{ color: colors.purple }} onPress={() => Linking.openURL(sourceUrl(r))}>Open the original page</Text>.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.xl },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15.5, color: colors.text, paddingVertical: 0 },
  bigFilter: { flex: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 2 },
  bigOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  bigTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text, marginTop: 6 },
  bigSub: { fontFamily: font.regular, fontSize: 12.5, color: colors.textDim },
  group: { width: '47%', flexGrow: 1, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 2 },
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
  stepNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});
