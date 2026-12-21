import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Card, PrimaryButton, Field, Chip, Button, IconButton, Notice, useHardwareBack } from '../components/ui';
import { colors, space, type } from '../theme';
import { Data, Programme, useStore } from '../store';
import { userApproval } from '../lib/programmeGuard';
import { restDays, syncReminders, DAYS } from '../lib/plan';
import { scheduleFromData } from '../lib/notify';
import { STEPS, StepId, checkStep, lbToKg, kgToLb } from '../lib/onboardingSteps';
import Reminders from './Reminders';
import ProgrammeBuilder from './ProgrammeBuilder';
import { TimeStepper, SleepSummary, LockPermissions } from '../components/BedtimePicker';
import { AppPicker } from '../components/AppPicker';
import { ageFrom } from '../lib/calories';
import { ymd } from '../lib/daily';
import { useTapGuard } from '../lib/tapGuard';
import { DEFAULT_BEDTIME, BED_TIMES, WAKE_TIMES } from '../lib/lockLogic';

const GOALS = ['Build strength', 'Improve fitness', 'Improve stamina', 'Improve flexibility', 'Learn exercises', 'Improve consistency', 'Improve athletic performance', 'Build healthier routines'];
const EQUIP = ['Dumbbells', 'Treadmill', 'Parallettes', 'Dip bars', 'Pull-up bar', 'Weight bench', 'Barbell and weights', 'Resistance bands', 'Exercise mat', 'Stationary bike'];

/** A big tappable answer card for single-choice questions. */
function Choice({ label, sub, on, onPress }: { label: string; sub?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={sub ? `${label}. ${sub}` : label}>
      <Card style={{ borderColor: on ? colors.purple : colors.border, borderWidth: on ? 2 : 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={type.title}>{label}</Text>
          <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.purple : colors.borderStrong} />
        </View>
        {sub ? <Text style={[type.caption, { marginTop: 4 }]}>{sub}</Text> : null}
      </Card>
    </Pressable>
  );
}

/** One short question per screen. Optional screens can be skipped. */
/** only: run just these questions (for people who finished setup before they existed); the last one saves and returns to the app. */
export default function Onboarding({ only }: { only?: StepId[] } = {}) {
  const { data, set, activateProgramme } = useStore();
  const [d, setD] = useState<Data>(data);
  const [i, setI] = useState(0);
  const [err, setErr] = useState('');
  const [lb, setLb] = useState(false);
  const [lbText, setLbText] = useState(data.weightKg ? String(kgToLb(Number(data.weightKg))) : '');
  const steps = only ? STEPS.filter((s) => only.includes(s.id)) : STEPS;
  const step = steps[i];
  const bt = d.bedtime ?? DEFAULT_BEDTIME;
  const up = (p: Partial<Data>) => setD((x) => ({ ...x, ...p }));
  const toggle = (k: 'goals' | 'equipment', v: string) => up({ [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] });
  const maxRest = Math.min(2, 7 - d.days);

  const go = (n: number) => { setErr(''); setI(Math.max(0, Math.min(steps.length - 1, n))); };
  const stepTap = useTapGuard(i, 450);   // a double tap on Continue must not skip the next question
  const next = stepTap.guard(() => {
    if ((step.id === 'bedtime' || step.id === 'wake') && !d.bedtime) up({ bedtime: bt });
    const problem = checkStep(step.id, { ...d, bedtime: bt }); if (problem) return setErr(problem);
    if (only && i === steps.length - 1) { set({ bedtime: bt, focus: d.focus, ...(d.birthDate ? { birthDate: d.birthDate, age: d.age } : {}), ...(d.sex ? { sex: d.sex } : {}) }); return; }   // done: back into the app
    go(i + 1);
  });
  const skip = (clear: Partial<Data>) => { up(clear); go(i + 1); };
  const setDays = (n: number) => up({ days: n, restDays: d.restDays.slice(0, Math.min(2, 7 - n)), reminders: syncReminders(n, d.restDays.slice(0, Math.min(2, 7 - n)), d.reminders) });
  const toggleRest = (x: number) => {
    const r = d.restDays.includes(x) ? d.restDays.filter((y) => y !== x) : d.restDays.length < maxRest ? [...d.restDays, x] : d.restDays;
    up({ restDays: r, reminders: syncReminders(d.days, r, d.reminders) });
  };
  const finish = async (programme: Programme) => {
    const { programme: _p, programmeBackup: _b, ...rest } = d;
    set({ ...rest, name: rest.name.trim(), username: rest.username.trim(), onboarded: true });
    const r = activateProgramme(programme, userApproval());      // the plan the user just approved; also sets matching days and reminders
    if (r.ok) scheduleFromData(r.data, true);
  };
  useHardwareBack(() => go(i - 1), i > 0);

  const big = { fontSize: 22, minHeight: 60 } as const;
  // Birthdate typed as DD/MM/YYYY (slashes added as you type); saved as YYYY-MM-DD, and age follows it.
  const [bd, setBd] = useState(() => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.birthDate ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; });
  const typeBirth = (v: string) => {
    const dg = v.replace(/\D/g, '').slice(0, 8);
    const txt = dg.length > 4 ? `${dg.slice(0, 2)}/${dg.slice(2, 4)}/${dg.slice(4)}` : dg.length > 2 ? `${dg.slice(0, 2)}/${dg.slice(2)}` : dg;
    setBd(txt);
    if (dg.length === 8) { const iso = `${dg.slice(4)}-${dg.slice(2, 4)}-${dg.slice(0, 2)}`; const a = ageFrom(iso, ymd(Date.now())); up({ birthDate: iso, ...(a !== null ? { age: String(a) } : {}) }); }
    else up({ birthDate: undefined });
  };
  const ageNow = ageFrom(d.birthDate, ymd(Date.now()));
  const body: Record<StepId, React.ReactNode> = {
    welcome: <View>
      <Text style={[type.body, { fontSize: 18, lineHeight: 26 }]}>A few quick questions so your coach can build a plan that fits you. Most take one tap.</Text>
      <Text style={[type.caption, { marginTop: 14 }]}>Be honest, there's no judgement here. Your answers are never shown publicly, and you can change them later in Profile.</Text>
    </View>,
    name: <Field label="First name or nickname" value={d.name} onChangeText={(v) => up({ name: v })} autoFocus maxLength={30} autoCapitalize="words" returnKeyType="next" onSubmitEditing={next} style={big} hint="Your coach will call you this." />,
    username: <Field label="Username" value={d.username} onChangeText={(v) => up({ username: v.replace(/\s/g, '') })} autoFocus autoCapitalize="none" autoCorrect={false} maxLength={20} returnKeyType="next" onSubmitEditing={next} style={big} hint="Friends see this. You can change it later." />,
    age: <Field label="Birthdate (DD/MM/YYYY)" value={bd} onChangeText={typeBirth} autoFocus keyboardType="number-pad" maxLength={10} returnKeyType="next" onSubmitEditing={next} style={big} placeholder="14/03/2009"
      hint={ageNow !== null ? `You are ${ageNow}. FITSMEN is for ages 13 and up.` : 'So training and food are right for your age. FITSMEN is for ages 13 and up.'} />,
    sex: <View style={{ gap: 10 }}>{([['male', 'Male'], ['female', 'Female']] as const).map(([x, label]) => <Choice key={x} label={label} on={d.sex === x} onPress={() => up({ sex: x })} />)}</View>,
    height: <Field label="Height in cm" value={d.heightCm} onChangeText={(v) => up({ heightCm: v.replace(/\D/g, '') })} autoFocus keyboardType="number-pad" maxLength={3} returnKeyType="next" onSubmitEditing={next} style={big} hint="Optional. Helps with exercise suggestions." />,
    weight: <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Chip label="kg" on={!lb} onPress={() => setLb(false)} /><Chip label="lb" on={lb} onPress={() => { setLb(true); setLbText(d.weightKg ? String(kgToLb(Number(d.weightKg))) : ''); }} />
      </View>
      {lb
        ? <Field label="Weight in lb" value={lbText} onChangeText={(v) => { const t = v.replace(/[^\d]/g, ''); setLbText(t); up({ weightKg: t ? String(lbToKg(Number(t))) : '' }); }} autoFocus keyboardType="number-pad" maxLength={3} returnKeyType="next" onSubmitEditing={next} style={big} />
        : <Field label="Weight in kg" value={d.weightKg} onChangeText={(v) => up({ weightKg: v.replace(/[^\d]/g, '') })} autoFocus keyboardType="number-pad" maxLength={3} returnKeyType="next" onSubmitEditing={next} style={big} />}
      <Text style={type.caption}>Optional. Only used so the coach can suggest sensible starting weights. Never shown to anyone, and FITSMEN never sets weight goals.</Text>
    </View>,
    experience: <View style={{ gap: 10 }}>{([['beginner', 'New to training, or coming back after a long break'], ['intermediate', 'Training regularly for a few months or more'], ['advanced', 'Training consistently for years']] as const).map(([x, why]) => (
      <Choice key={x} label={x[0].toUpperCase() + x.slice(1)} sub={why} on={d.experience === x} onPress={() => up({ experience: x })} />))}</View>,
    limitations: <Field label="Injuries, limitations or accessibility needs" value={d.limitations} onChangeText={(v) => up({ limitations: v })} multiline autoFocus hint="Optional. We ask so your plan can be safer." />,
    goals: <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{GOALS.map((g) => <Chip key={g} label={g} on={d.goals.includes(g)} onPress={() => toggle('goals', g)} />)}</View>
      <View style={{ marginTop: space.md }}><Field label="Your own goal (optional)" value={d.customGoal} onChangeText={(v) => up({ customGoal: v })} /></View>
    </View>,
    place: <View style={{ gap: 10 }}>
      <Choice label="Home" sub="Bodyweight and whatever you have at home" on={d.env === 'home'} onPress={() => up({ env: 'home' })} />
      <Choice label="Gym" sub="Machines, racks and free weights" on={d.env === 'gym'} onPress={() => up({ env: 'gym' })} />
    </View>,
    equipment: <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Chip label="No equipment" on={d.equipment.length === 0} onPress={() => up({ equipment: [] })} />
      {EQUIP.map((g) => <Chip key={g} label={g} on={d.equipment.includes(g)} onPress={() => toggle('equipment', g)} />)}
    </View>,
    days: <View>
      <View style={{ gap: 10 }}>{[5, 6, 7].map((n) => <Choice key={n} label={`${n} days`} sub={n === 7 ? 'Sunday is a gentle recovery day' : `${7 - n} rest day${7 - n > 1 ? 's' : ''}`} on={d.days === n} onPress={() => setDays(n)} />)}</View>
      <Text style={[type.caption, { marginTop: 12 }]}>Rest and recovery are built in, whichever you pick.</Text>
    </View>,
    rest: maxRest > 0 ? <View>
      <Text style={[type.caption, { marginBottom: 12 }]}>Pick up to {maxRest}. We fill any others so you always recover.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{DAYS.map((n, x) => <Chip key={n} label={n.slice(0, 3)} on={d.restDays.includes(x)} onPress={() => toggleRest(x)} disabled={!d.restDays.includes(x) && d.restDays.length >= maxRest} />)}</View>
      <Text style={[type.caption, { marginTop: 14 }]}>Rest days: {restDays(d.days, d.restDays).map((x) => DAYS[x].slice(0, 3)).join(', ')}</Text>
    </View> : <Card><Text style={type.caption}>With 7 days, Sunday becomes a gentle recovery and mobility session instead of a hard workout.</Text></Card>,
    length: <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[20, 30, 40, 60].map((n) => <Chip key={n} label={`${n} min`} on={d.duration === n} onPress={() => up({ duration: n })} />)}</View>,
    likes: <Field label="Exercises you love, or want to avoid" value={d.preferences} onChangeText={(v) => up({ preferences: v })} multiline autoFocus hint="Optional." />,
    reminders: <View>
      <Text style={[type.caption, { marginBottom: 12 }]}>A time for each workout day. Rest days get no reminder.</Text>
      <Reminders days={d.days} pref={d.restDays} value={syncReminders(d.days, d.restDays, d.reminders)} onChange={(v) => up({ reminders: v })} />
    </View>,
    bedtime: <TimeStepper value={bt.bed} options={BED_TIMES} onChange={(bed) => up({ bedtime: { ...bt, bed } })} hint="12:00 am at the latest" />,
    wake: <View><TimeStepper value={bt.wake} options={WAKE_TIMES} onChange={(wake) => up({ bedtime: { ...bt, wake } })} hint="6:00 am at the earliest" /><SleepSummary value={bt} /><LockPermissions /></View>,
    apps: <AppPicker apps={d.focus.apps} onChange={(apps) => up({ focus: { ...d.focus, apps } })} />,
    programme: <ProgrammeBuilder data={d} onActivate={finish} />,
  };
  const title = step.id === 'name' ? 'What should your coach call you?' : step.id === 'experience' && d.name.trim() ? `How experienced are you, ${d.name.trim().split(' ')[0]}?` : step.title;
  const last = !only && i === steps.length - 1;

  return (
    <Screen><SafeAreaView style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: space.md }}>
        {i > 0 ? <IconButton icon="chevron-back" label="Back to the previous question" size={40} onPress={() => go(i - 1)} /> : <View style={{ width: 40, height: 40 }} />}
        <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: steps.length, now: i + 1 }}>
          <View style={{ width: `${((i + 1) / steps.length) * 100}%`, height: 4, backgroundColor: colors.purple }} />
        </View>
        <Text style={[type.small, { width: 44, textAlign: 'right' }]}>{i + 1}/{steps.length}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: space.lg, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
        <Text style={[type.hero, { fontSize: 32, lineHeight: 37, marginBottom: step.sub ? 8 : space.lg }]} accessibilityRole="header">{title}</Text>
        {step.sub ? <Text style={[type.caption, { marginBottom: space.lg }]}>{step.sub}</Text> : null}
        <View key={step.id}>{body[step.id]}</View>
        {err ? <View style={{ marginTop: 12 }}><Notice text={err} /></View> : null}
        {!last && <View style={{ marginTop: space.lg }}>
          <PrimaryButton label={only && i === steps.length - 1 ? 'Done' : i === 0 && !only ? "Let's go" : 'Continue'} onPress={next} />
          {step.skip && <View style={{ marginTop: 8, alignItems: 'center' }}><Button variant="ghost" size="sm" label="Skip" onPress={() => skip(step.skip!)} /></View>}
        </View>}
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
