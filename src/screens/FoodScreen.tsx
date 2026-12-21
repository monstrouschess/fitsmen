// The Food tab: today's energy range and intake, scanning (barcode offline-first, ingredient photos, plate photos),
// your meals, recipes and the learn pages. Halal checks follow the Hanafi madhhab (see lib/halal.ts).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import { Screen, Button, PrimaryButton, Group, Row, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill, Avatar, GameCard, useHardwareBack } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import { NUTRIENT_ROWS, fmtNutrient, type Food } from '../lib/food';
import { HALAL_TITLE, HALAL_SUB, HALAL_DISCLAIMER, halalCheck, type HalalResult, type HalalLevel } from '../lib/halal';
import { readIngredients } from '../lib/foodDb';
import { foodDbInfo } from '../lib/focusLock';
import { ageFrom, calorieRange, dayTotals, intakeLine, proteinTarget, FOCUS_TITLE, FOCUS_LINE, mealKcal } from '../lib/calories';
import { addFoods, slotNow, portion, SLOT_LABEL, type Meal, type MealFood } from '../lib/meals';
import { Learn, TopicView, Lookup, PlateView, Recipes, RecipeView, Meals, MealEditor } from './Nutrition';
import { LibRecipeView } from './RecipeLibrary';
import { TOPICS } from '../data/nutrition';
import type { Recipe } from '../lib/plateApi';

type Tab = 'today' | 'scan' | 'recipes' | 'learn';
type V = { v: 'main' } | { v: 'topic'; id: string } | { v: 'food'; food: Food; from?: 'offline' | 'online' } | { v: 'label' } | { v: 'meal'; meal: Meal | null; addMany?: MealFood[] }
  | { v: 'plate'; source: 'camera' | 'library' } | { v: 'recipe'; recipe: Recipe } | { v: 'lib'; id: number } | { v: 'days' };
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export default function FoodScreen() {
  const [tab, setTab] = useState<Tab>('today');
  const [view, setView] = useState<V>({ v: 'main' });
  const [scanNow, setScanNow] = useState(0);
  const back = () => setView({ v: 'main' });
  useHardwareBack(back, view.v !== 'main');
  const openScan = () => { setTab('scan'); setScanNow(Date.now()); setView({ v: 'main' }); };

  let body: React.ReactNode;
  if (view.v === 'topic') body = <TopicView t={TOPICS.find((x) => x.id === view.id)!} onBack={back} />;
  else if (view.v === 'food') body = <FoodView f={view.food} from={view.from} onBack={back} onLabel={() => setView({ v: 'label' })} onAdded={() => { setTab('today'); back(); }} />;
  else if (view.v === 'label') body = <LabelCheck onBack={back} />;
  else if (view.v === 'meal') body = <MealEditor meal={view.meal} addMany={view.addMany} onDone={() => { setTab('today'); back(); }} />;
  else if (view.v === 'plate') body = <PlateView source={view.source} onBack={back} onRecipe={(recipe) => setView({ v: 'recipe', recipe })} onSave={(foods) => setView({ v: 'meal', meal: null, addMany: foods })} />;
  else if (view.v === 'recipe') body = <RecipeView r={view.recipe} onBack={back} />;
  else if (view.v === 'lib') body = <LibRecipeView id={view.id} onBack={back} />;
  else if (view.v === 'days') body = <View style={{ flex: 1 }}><View style={{ paddingHorizontal: 20 }}><SubHeader onBack={back} backLabel="Food" title="All meals" /></View><Meals onEdit={(meal) => setView({ v: 'meal', meal })} /></View>;
  else body = (
    <View style={{ flex: 1 }}>
      <Header />
      <View style={{ paddingHorizontal: 20, paddingBottom: space.md }}><Segmented options={[['today', 'Today'], ['scan', 'Scan'], ['recipes', 'Recipes'], ['learn', 'Learn']]} value={tab} onChange={setTab} /></View>
      {tab === 'today' && <Today onScan={openScan} onLabel={() => setView({ v: 'label' })} onPlate={(source) => setView({ v: 'plate', source })} onAdd={() => setView({ v: 'meal', meal: null })} onEdit={(meal) => setView({ v: 'meal', meal })} onDays={() => setView({ v: 'days' })} />}
      {tab === 'scan' && <Lookup autoScan={scanNow} onOpen={(food, from) => setView({ v: 'food', food, from })} onLabel={() => setView({ v: 'label' })} />}
      {tab === 'recipes' && <Recipes onOpen={(recipe) => setView({ v: 'recipe', recipe })} onOpenLib={(id) => setView({ v: 'lib', id })} />}
      {tab === 'learn' && <Learn onOpen={(id) => setView({ v: 'topic', id })} />}
    </View>
  );
  return <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>{body}</SafeAreaView></Screen>;
}

function Header() {
  const nav = useNavigation<any>();
  const { data } = useStore();
  return (
    <View style={s.header}>
      <Text style={[type.display, { flex: 1 }]}>Food</Text>
      <Pressable onPress={() => nav.navigate('Profile')} accessibilityRole="button" accessibilityLabel="Open your profile" hitSlop={6}>
        <Avatar value={data.avatar} name={data.username} size={40} ring={colors.purple} />
      </Pressable>
    </View>
  );
}

/* ---------------- Today ---------------- */
function Today({ onScan, onLabel, onPlate, onAdd, onEdit, onDays }: { onScan: () => void; onLabel: () => void; onPlate: (s: 'camera' | 'library') => void; onAdd: () => void; onEdit: (m: Meal) => void; onDays: () => void }) {
  const { data, set } = useStore();
  const today = ymd(Date.now());
  const age = ageFrom(data.birthDate, today) ?? (Number(data.age) || null);
  const range = calorieRange({ age, sex: data.sex, heightCm: Number(data.heightCm), weightKg: Number(data.weightKg), days: data.days, minutes: data.duration });
  const t = dayTotals(data.meals ?? [], today);
  const meals = (data.meals ?? []).filter((m) => m.date === today);
  const [h, setH] = useState(data.heightCm); const [w, setW] = useState(data.weightKg);
  return (
    <ScrollView contentContainerStyle={s.page}>
      {range ? <RangeCard kcal={t.kcal} protein={t.protein} range={range} proteinGoal={proteinTarget(Number(data.weightKg), range.focus)} /> : (
        <GameCard>
          <Text style={{ fontFamily: font.display, fontSize: 22, color: game.text }}>Your daily range</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim, marginTop: 4 }}>Add your height and weight to see how much to eat each day, a minimum and a maximum. Private, only on your phone.</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={{ flex: 1 }}><DarkInput label="Height (cm)" value={h} onChange={setH} /></View>
            <View style={{ flex: 1 }}><DarkInput label="Weight (kg)" value={w} onChange={setW} /></View>
          </View>
          <View style={{ marginTop: 12 }}><Button label="Show my range" variant="primary" onPress={Number(h) >= 120 && Number(h) <= 230 && Number(w) >= 25 && Number(w) <= 300 ? () => set({ heightCm: String(Math.round(Number(h))), weightKg: String(Math.round(Number(w))) }) : undefined} /></View>
        </GameCard>
      )}

      <View style={s.tiles}>
        <Tile icon="barcode-outline" title="Scan barcode" sub="Works offline" onPress={onScan} tint="#5B3DF5" />
        <Tile icon="scan-outline" title="Check ingredients" sub="Halal from a photo" onPress={onLabel} tint="#0E9F6E" />
        <Tile icon="camera-outline" title="Photo of plate" sub="AI counts it" onPress={() => onPlate('camera')} tint="#E0891B" />
        <Tile icon="add" title="Add food" sub="Type it in" onPress={onAdd} tint="#3B82F6" />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: space.lg, marginBottom: 8 }}>
        <Text style={[type.title, { flex: 1 }]}>Today's meals</Text>
        <Pressable onPress={onDays} hitSlop={8} accessibilityRole="button"><Text style={[type.label, { color: colors.purpleBright }]}>All days</Text></Pressable>
      </View>
      {meals.length ? <Group>{meals.map((m) => <Row key={m.id} title={SLOT_LABEL[m.slot]} subtitle={m.foods.map((f) => f.name).join(', ') || m.note} value={mealKcal(m) ? `${mealKcal(m)} kcal` : undefined} onPress={() => onEdit(m)} />)}</Group>
        : <Text style={type.caption}>Nothing yet today. Scan a barcode, snap your plate or type it in.</Text>}
      <Text style={[type.small, { marginTop: space.lg }]}>The range is an estimate from your age, body, height, weight and training. It never goes below what your body needs. Growing teens get extra. If you have a medical condition, a doctor or dietitian knows best.</Text>
    </ScrollView>
  );
}

function DarkInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View>
      <Text style={{ fontFamily: font.medium, fontSize: 12, color: game.dim, marginBottom: 4 }}>{label}</Text>
      <TextInput value={value} onChangeText={(v) => onChange(v.replace(/[^\d.]/g, ''))} keyboardType="number-pad" maxLength={5} accessibilityLabel={label}
        style={{ height: 46, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontFamily: font.semibold, fontSize: 18 }} />
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
/** The big ring: fills toward your maximum, with a mark at your minimum. Counts up when it appears. */
function RangeCard({ kcal, protein, range, proteinGoal }: { kcal: number; protein: number; range: NonNullable<ReturnType<typeof calorieRange>>; proteinGoal: number }) {
  const size = 132, stroke = 12, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const fill = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  const target = Math.min(1, kcal / range.max);
  useEffect(() => {
    Animated.timing(fill, { toValue: target, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    const id = fill.addListener(({ value }) => setShown(Math.round((value / (target || 1)) * kcal)));
    return () => fill.removeListener(id);
  }, [kcal, range.max]);
  const inRange = kcal >= range.min && kcal <= range.max;
  const ringColor = kcal > range.max ? '#F5B85A' : inRange ? '#3DD68C' : '#8B7CFF';
  const minAngle = (range.min / range.max) * 360 - 90;
  const mx = size / 2 + r * Math.cos((minAngle * Math.PI) / 180), my = size / 2 + r * Math.sin((minAngle * Math.PI) / 180);
  return (
    <GameCard style={{ paddingBottom: 18 }}>
      <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.35)', 'rgba(14,159,110,0.12)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ width: size, height: size }} accessibilityLabel={`${kcal} kcal eaten today. Your range is ${range.min} to ${range.max} kcal.`}>
          <Svg width={size} height={size}>
            <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} fill="none" />
            <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={ringColor} strokeWidth={stroke} fill="none" strokeLinecap="round"
              strokeDasharray={`${c} ${c}`} strokeDashoffset={fill.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
            <Circle cx={mx} cy={my} r={5} fill="#FFFFFF" />
          </Svg>
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ fontFamily: font.display, fontSize: 30, color: game.text, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{shown.toLocaleString()}</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 12, color: game.dim }}>kcal today</Text>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 12, color: '#B9AEFF' }}>{FOCUS_TITLE[range.focus]}</Text>
          <Text style={{ fontFamily: font.display, fontSize: 21, color: game.text, letterSpacing: -0.4, marginTop: 2 }}>{range.min.toLocaleString()}–{range.max.toLocaleString()}</Text>
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: game.dim }}>kcal a day{range.estimate ? ' (estimate)' : ''}</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 13.5, color: game.text, marginTop: 8 }}>{intakeLine(kcal, range, new Date().getHours())}</Text>
        </View>
      </View>
      <View style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 13, color: game.text }}>Protein</Text>
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: game.dim }}>{protein} / {proteinGoal} g</Text>
        </View>
        <Bar value={protein / Math.max(1, proteinGoal)} />
      </View>
      <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: game.dim, marginTop: 12 }}>{FOCUS_LINE[range.focus]}</Text>
    </GameCard>
  );
}
function Bar({ value }: { value: number }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(a, { toValue: Math.min(1, value), duration: 900, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [value]);
  return <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 6, overflow: 'hidden' }}>
    <Animated.View style={{ height: 8, borderRadius: 4, backgroundColor: '#3DD68C', width: a.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
  </View>;
}
function Tile({ icon, title, sub, onPress, tint }: { icon: any; title: string; sub: string; onPress: () => void; tint: string }) {
  const sc = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(sc, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 8 }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => to(0.95)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={{ width: '48.5%' }}>
      <Animated.View style={[s.tile, { transform: [{ scale: sc }] }]}>
        <View style={[s.tileIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={20} color="#FFFFFF" /></View>
        <Text style={[type.label, { marginTop: 10 }]}>{title}</Text>
        <Text style={type.small}>{sub}</Text>
      </Animated.View>
    </Pressable>
  );
}

/* ---------------- Halal result ---------------- */
const HALAL_LOOK: Record<HalalLevel, { icon: any; color: string; bg: [string, string] }> = {
  certified: { icon: 'shield-checkmark', color: '#0E9F6E', bg: ['#0E9F6E', '#0B6E4F'] },
  halal: { icon: 'checkmark-circle', color: '#0E9F6E', bg: ['#16A37A', '#0B6E4F'] },
  differ: { icon: 'git-compare', color: '#B7791F', bg: ['#D69E2E', '#975A16'] },
  doubtful: { icon: 'help-circle', color: '#C05621', bg: ['#DD6B20', '#9C4221'] },
  haram: { icon: 'close-circle', color: '#C53030', bg: ['#E53E3E', '#9B2C2C'] },
  unknown: { icon: 'scan-circle', color: '#4A5568', bg: ['#4A5568', '#2D3748'] },
};
const LEVEL_TAG = { haram: 'Not halal', doubtful: 'Doubtful', differ: 'Scholars differ' } as const;
/** The halal verdict, big and coloured, with the reasons underneath. Pops in when it appears. */
export function HalalHero({ h, onLabel }: { h: HalalResult; onLabel?: () => void }) {
  const look = HALAL_LOOK[h.status];
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => { pop.setValue(0); Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }).start(); }, [h.status]);
  return (
    <View style={{ marginTop: space.md }}>
      <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }], opacity: pop }}>
        <LinearGradient colors={look.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero} accessible accessibilityLabel={`${HALAL_TITLE[h.status]}. ${HALAL_SUB[h.status]}`}>
          <Ionicons name={look.icon} size={44} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>Hanafi ruling</Text>
            <Text style={{ fontFamily: font.display, fontSize: 26, color: '#FFFFFF', letterSpacing: -0.6 }}>{HALAL_TITLE[h.status]}</Text>
            <Text style={{ fontFamily: font.regular, fontSize: 13.5, color: 'rgba(255,255,255,0.92)', marginTop: 2 }}>{HALAL_SUB[h.status]}</Text>
          </View>
        </LinearGradient>
      </Animated.View>
      {h.reasons.length > 0 && <Group style={{ marginTop: 10 }}>{h.reasons.map((r) => (
        <View key={r.what} style={s.reason}>
          <View style={[s.tag, { backgroundColor: HALAL_LOOK[r.level === 'haram' ? 'haram' : r.level === 'doubtful' ? 'doubtful' : 'differ'].color }]}><Text style={s.tagText}>{LEVEL_TAG[r.level]}</Text></View>
          <View style={{ flex: 1 }}><Text style={type.label}>{r.what[0].toUpperCase() + r.what.slice(1)}</Text><Text style={type.caption}>{r.why}</Text></View>
        </View>))}</Group>}
      {h.status === 'unknown' && onLabel && <View style={{ marginTop: 10 }}><Button label="Photograph the ingredients" icon="scan-outline" variant="primary" onPress={onLabel} /></View>}
      <Text style={[type.small, { marginTop: 8 }]}>{HALAL_DISCLAIMER}</Text>
    </View>
  );
}

/* ---------------- One product ---------------- */
function FoodView({ f, from, onBack, onLabel, onAdded }: { f: Food; from?: 'offline' | 'online'; onBack: () => void; onLabel: () => void; onAdded: () => void }) {
  const { mealAction } = useStore();
  const servingG = f.servingSize ? Number(f.servingSize.replace(/[^\d.]/g, '')) || undefined : undefined;
  const [grams, setGrams] = useState(String(servingG ?? 100));
  const [done, setDone] = useState('');
  const g = Math.max(0, Math.min(3000, Number(grams) || 0));
  const p = portion(f.per100g, g);
  const add = () => {
    const slot = slotNow(new Date().getHours());
    const r = mealAction((l) => addFoods(l, ymd(Date.now()), slot, [{ name: f.brand ? `${f.name} (${f.brand})` : f.name, code: f.code, amount: `${g} g`, ...p, source: 'barcode' }], Date.now()));
    if (r.ok) { setDone(`Added to ${SLOT_LABEL[slot].toLowerCase()}${p.kcal !== undefined ? `: ${p.kcal} kcal` : ''}.`); setTimeout(onAdded, 900); }
  };
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onBack} backLabel="Scan" />
      <Text style={type.display}>{f.name}</Text>
      <Text style={[type.caption, { marginTop: 4 }]}>{[f.brand, f.quantity, f.code ? `Barcode ${f.code}` : undefined].filter(Boolean).join('  |  ')}</Text>
      {from === 'offline' && <View style={{ marginTop: 8, flexDirection: 'row' }}><Pill label="From your phone, offline" tone="neutral" /></View>}
      <HalalHero h={f.halal} onLabel={onLabel} />

      <Heading title="Add to today" style={{ marginTop: space.lg }} />
      <View style={s.addBox}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {servingG ? <Chip label={`1 serving (${servingG} g)`} on={g === servingG} onPress={() => setGrams(String(servingG))} /> : null}
          {[50, 100, 200].filter((x) => x !== servingG).map((x) => <Chip key={x} label={`${x} g`} on={g === x} onPress={() => setGrams(String(x))} />)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 10 }}>
          <View style={{ width: 120 }}><Field label="Grams" value={grams} onChangeText={(v) => setGrams(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} /></View>
          <View style={{ flex: 1, paddingBottom: 18 }}>
            <Text style={{ fontFamily: font.display, fontSize: 26, color: colors.text, letterSpacing: -0.8 }}>{p.kcal !== undefined ? `${p.kcal} kcal` : 'kcal not listed'}</Text>
            {p.protein !== undefined && <Text style={type.caption}>{p.protein} g protein</Text>}
          </View>
        </View>
        {done ? <Notice text={done} tone="accent" icon="checkmark-circle" /> : <PrimaryButton label="Add to today" icon="add" onPress={g > 0 ? add : undefined} />}
      </View>

      <View style={s.table}>
        <View style={s.tRow}><Text style={[type.small, { flex: 1.4 }]}>Nutrition</Text><Text style={[type.small, s.tCell]}>Per 100 g</Text>{f.perServing && <Text style={[type.small, s.tCell]} numberOfLines={1}>Per serving</Text>}</View>
        {NUTRIENT_ROWS.filter((r) => f.per100g[r.key] !== undefined || f.perServing?.[r.key] !== undefined).map((r) => (
          <View key={r.key} style={s.tRow}>
            <Text style={[type.body, { flex: 1.4 }]}>{r.label}</Text>
            <Text style={s.tVal}>{fmtNutrient(f.per100g[r.key], r.unit)}</Text>
            {f.perServing && <Text style={s.tVal}>{fmtNutrient(f.perServing[r.key], r.unit)}</Text>}
          </View>))}
      </View>
      {f.notes.length > 0 && <Text style={[type.small, { marginTop: space.md }]}>{f.notes.join(' ')}</Text>}
      {f.allergens.length > 0 && <><Heading title="Allergens" style={{ marginTop: space.lg }} /><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{f.allergens.map((a) => <Pill key={a} label={a} tone="warning" />)}</View></>}
      {f.ingredients && <><Heading title="Ingredients" style={{ marginTop: space.lg }} /><Text style={[type.body, { color: colors.textDim }]}>{f.ingredients}</Text></>}
      <Text style={[type.small, { marginTop: space.md }]}>Product data from Open Food Facts (ODbL). Check the pack: recipes change.</Text>
    </ScrollView>
  );
}

/* ---------------- Ingredients photo (offline) ---------------- */
function LabelCheck({ onBack }: { onBack: () => void }) {
  const [stage, setStage] = useState<'idle' | 'reading' | 'done' | 'type'>('idle');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const result = useMemo(() => (text.trim() ? halalCheck(/\b(halal certified|certified halal|afic|iccv|fianz)\b/i.test(text) ? ['en:halal'] : [], text) : null), [text]);
  const shoot = async () => {
    setErr('');
    try {
      const ImagePicker = require('expo-image-picker');
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { setErr('FITSMEN needs the camera to read the ingredients. You can also type them below.'); setStage('type'); return; }
      const shot = await ImagePicker.launchCameraAsync({ quality: 0.8 });
      if (shot.canceled || !shot.assets?.[0]?.uri) return;
      setStage('reading');
      const r = await readIngredients(shot.assets[0].uri);
      if (!r) { setErr('Reading text from photos is not in this build. Type the ingredients below instead.'); setStage('type'); return; }
      if (!r.text) { setErr('No text found. Fill the photo with the ingredients list, in good light, and try again.'); setStage('idle'); return; }
      setText(r.text); setStage('done');
    } catch { setErr('The photo could not be read. Try again, or type the ingredients.'); setStage('type'); }
  };
  useEffect(() => { shoot(); }, []);
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onBack} backLabel="Food" title="Check ingredients" />
      <Text style={type.caption}>Take a photo of the ingredients list. FITSMEN reads it on your phone (no internet) and checks it against Hanafi rulings. Works for any product, from any shop.</Text>
      {stage === 'reading' && <View style={{ paddingVertical: space.lg, alignItems: 'center' }}><ActivityIndicator color={colors.ink} /><Text style={[type.caption, { marginTop: 8 }]}>Reading the ingredients…</Text></View>}
      {err ? <View style={{ marginTop: space.md }}><Notice text={err} /></View> : null}
      {result && <HalalHero h={result} />}
      <View style={{ marginTop: space.lg }}>
        <Field label="Ingredients (fix anything the camera misread)" value={text} onChangeText={setText} multiline maxLength={3000} placeholder="Sugar, wheat flour, gelatine, colour (120)…" />
      </View>
      <Button label={stage === 'done' ? 'Take another photo' : 'Take a photo'} icon="camera-outline" variant="primary" onPress={shoot} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginTop: space.md },
  tile: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 112 },
  tileIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: radius.lg },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, marginTop: 1 },
  tagText: { fontFamily: font.semibold, fontSize: 11, color: '#FFFFFF' },
  addBox: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  table: { marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 4 },
  tRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderStrong },
  tCell: { flex: 1, textAlign: 'right' },
  tVal: { flex: 1, textAlign: 'right', fontFamily: font.semibold, fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
});
