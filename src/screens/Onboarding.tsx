import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Card, PrimaryButton, Field, Chip, Button, IconButton, Notice, useHardwareBack } from '../components/ui';
import { colors, space, type } from '../theme';
import { Data, Programme, useStore } from '../store';
import { userApproval } from '../lib/programmeGuard';
import { restDays, syncReminders, DAYS } from '../lib/plan';
import { scheduleFromData } from '../lib/notify';
import Reminders from './Reminders';
import ProgrammeBuilder from './ProgrammeBuilder';

const GOALS = ['Build strength', 'Improve fitness', 'Improve stamina', 'Improve flexibility', 'Learn exercises', 'Improve consistency', 'Improve athletic performance', 'Build healthier routines'];
const EQUIP = ['Dumbbells', 'Treadmill', 'Parallettes', 'Dip bars', 'Pull-up bar', 'Weight bench', 'Barbell and weights', 'Resistance bands', 'Exercise mat', 'Stationary bike'];
const HONEST = "Be honest. There's no judgement here. Your answers help us create a programme that works for you.";
const TITLES = ['Welcome', 'About you', 'Your goals', 'Where you train', 'Training days', 'Your sessions', 'Reminder times', 'Your programme'];

export default function Onboarding() {
  const { data, set, activateProgramme } = useStore();
  const [d, setD] = useState<Data>(data);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const up = (p: Partial<Data>) => setD((x) => ({ ...x, ...p }));
  const toggle = (k: 'goals' | 'equipment', v: string) => up({ [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] });
  const maxRest = Math.min(2, 7 - d.days);

  const next = () => {
    const age = Number(d.age);
    if (step === 1 && (d.username.trim().length < 2)) return setErr('Choose a username with at least 2 characters.');
    if (step === 1 && !(age >= 13 && age <= 100)) return setErr('Enter an age between 13 and 100.');
    if (step === 2 && d.goals.length + (d.customGoal.trim() ? 1 : 0) === 0) return setErr('Pick at least one goal.');
    setErr(''); setStep(step + 1);
  };
  const setDays = (n: number) => up({ days: n, restDays: d.restDays.slice(0, Math.min(2, 7 - n)), reminders: syncReminders(n, d.restDays.slice(0, Math.min(2, 7 - n)), d.reminders) });
  const toggleRest = (i: number) => {
    const r = d.restDays.includes(i) ? d.restDays.filter((x) => x !== i) : d.restDays.length < maxRest ? [...d.restDays, i] : d.restDays;
    up({ restDays: r, reminders: syncReminders(d.days, r, d.reminders) });
  };
  const finish = async (programme: Programme) => {
    const { programme: _p, programmeBackup: _b, ...rest } = d;
    set({ ...rest, onboarded: true });
    const r = activateProgramme(programme, userApproval());      // the plan the user just approved; also sets matching days and reminders
    if (r.ok) scheduleFromData(r.data, true);
  };
  const pad = { paddingHorizontal: 24, paddingTop: space.md, paddingBottom: space.xl };
  // Android Back goes to the previous step instead of closing the app mid-setup.
  useHardwareBack(() => { setErr(''); setStep(step - 1); }, step > 0);

  return (
    <Screen><SafeAreaView style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: space.md }}>
        {step > 0 ? <IconButton icon="chevron-back" label="Back to the previous step" size={40} onPress={() => { setErr(''); setStep(step - 1); }} /> : <View style={{ width: 40, height: 40 }} />}
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {TITLES.map((_, i) => <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < step ? colors.purple : i === step ? colors.purpleBright : 'rgba(255,255,255,0.1)' }} />)}
        </View>
        <Text style={[type.small, { width: 40, textAlign: 'right' }]}>{step + 1}/{TITLES.length}</Text>
      </View>
      <ScrollView contentContainerStyle={pad} keyboardShouldPersistTaps="handled">
        <Text style={[type.hero, { marginTop: space.md, marginBottom: space.md }]} accessibilityRole="header">{TITLES[step]}</Text>

        {step === 0 && <View><Text style={[type.body, { fontSize: 18, lineHeight: 26 }]}>{HONEST}</Text><Text style={[type.caption, { marginTop: 14 }]}>We only ask for what we need. Your answers are never shown publicly, and you can review and change them in your profile.</Text></View>}

        {step === 1 && <View>
          <Text style={[type.caption, { marginBottom: 12 }]}>{HONEST}</Text>
          <Field label="Username" value={d.username} onChangeText={(v) => up({ username: v })} autoCapitalize="none" maxLength={20} />
          <Field label="Age" value={d.age} onChangeText={(v) => up({ age: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={3} />
          <Field label="Height in cm (optional, helps with exercise suggestions)" value={d.heightCm} onChangeText={(v) => up({ heightCm: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={3} />
          <Text style={[type.caption, { marginBottom: 8 }]}>Fitness experience</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>{(['beginner', 'intermediate', 'advanced'] as const).map((x) => <Chip key={x} label={x[0].toUpperCase() + x.slice(1)} on={d.experience === x} onPress={() => up({ experience: x })} />)}</View>
          <Field label="Injuries, limitations or accessibility needs (optional). We ask so your plan can be safer." value={d.limitations} onChangeText={(v) => up({ limitations: v })} multiline />
        </View>}

        {step === 2 && <View>
          <Text style={[type.caption, { marginBottom: 12 }]}>Choose as many as you like.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{GOALS.map((g) => <Chip key={g} label={g} on={d.goals.includes(g)} onPress={() => toggle('goals', g)} />)}</View>
          <View style={{ marginTop: space.md }}><Field label="Your own goal (optional)" value={d.customGoal} onChangeText={(v) => up({ customGoal: v })} /></View>
        </View>}

        {step === 3 && <View>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: space.md }}><Chip label="Home" on={d.env === 'home'} onPress={() => up({ env: 'home' })} /><Chip label="Gym" on={d.env === 'gym'} onPress={() => up({ env: 'gym' })} /></View>
          <Text style={[type.caption, { marginBottom: 8 }]}>Equipment you can use. Leave everything off for no equipment.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {EQUIP.map((g) => <Chip key={g} label={g} on={d.equipment.includes(g)} onPress={() => toggle('equipment', g)} />)}
            <Chip label="No equipment" on={d.equipment.length === 0} onPress={() => up({ equipment: [] })} />
          </View>
        </View>}

        {step === 4 && <View>
          <Text style={[type.caption, { marginBottom: 10 }]}>How many days a week do you want to train?</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>{[5, 6, 7].map((n) => <Chip key={n} label={`${n} days`} on={d.days === n} onPress={() => setDays(n)} />)}</View>
          {maxRest > 0 ? <View>
            <Text style={[type.caption, { marginVertical: 12 }]}>Pick up to {maxRest} preferred rest day{maxRest > 1 ? 's' : ''}. We fill any others for you so you always recover.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{DAYS.map((n, i) => <Chip key={n} label={n.slice(0, 3)} on={d.restDays.includes(i)} onPress={() => toggleRest(i)} disabled={!d.restDays.includes(i) && d.restDays.length >= maxRest} />)}</View>
          </View> : <Card style={{ marginTop: 12 }}><Text style={type.caption}>With 7 days, Sunday becomes a gentle recovery and mobility session instead of a hard workout.</Text></Card>}
          <Text style={[type.caption, { marginTop: 14 }]}>Rest days this week: {restDays(d.days, d.restDays).map((i) => DAYS[i].slice(0, 3)).join(', ') || 'none (Sunday is recovery)'}</Text>
        </View>}

        {step === 5 && <View>
          <Text style={[type.caption, { marginBottom: 8 }]}>Preferred session length</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>{[20, 30, 40, 60].map((n) => <Chip key={n} label={`${n} min`} on={d.duration === n} onPress={() => up({ duration: n })} />)}</View>
          <Field label="Exercises you love, or want to avoid (optional)" value={d.preferences} onChangeText={(v) => up({ preferences: v })} multiline />
        </View>}

        {step === 6 && <View>
          <Text style={[type.caption, { marginBottom: 12 }]}>Set a time for each workout day. These are separate from which days you train, and rest days get no reminder.</Text>
          <Reminders days={d.days} pref={d.restDays} value={syncReminders(d.days, d.restDays, d.reminders)} onChange={(v) => up({ reminders: v })} />
        </View>}

        {step === 7 && <ProgrammeBuilder data={d} onActivate={finish} />}

        {err ? <View style={{ marginTop: 12 }}><Notice text={err} /></View> : null}
        {step < 7 && <View style={{ marginTop: space.lg }}><PrimaryButton label="Continue" onPress={next} /></View>}
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
