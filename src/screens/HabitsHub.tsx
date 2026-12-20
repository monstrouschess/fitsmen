import React, { useEffect, useState } from 'react';
import { rankFor } from '../lib/progress';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Field, Pill, PrimaryButton, Screen, Button, ModalBackProvider, useModalBackStack, useModalBack, IconButton, Segmented } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useToday } from '../lib/useToday';
import { DAY_LABELS, STARTER_HABITS, STARTER_ROUTINES, addDays, addStepTo, dayCell, dayEntries, dayProgress, daysText, deleteHabit, deleteRoutine, editStepIn, emptyDaily, habitState, makeId,
  monthDays, monthTotals, moveStepIn, removeStepFrom, resetRoutine, routineState, saveHabit, saveRoutine, setHabitDone, setHabitSkipped, setRoutineSkipped, stepsDone, toggleStep, ymd, MAX_BACKDAYS, MAX_STEPS,
  type Habit, type Out, type Routine, type Step, type Window } from '../lib/daily';

export type HubTab = 'today' | 'habits' | 'routines' | 'history';
const ERR: Record<string, string> = { name_required: 'Give it a name.', name_too_long: 'Keep the name under 40 characters.', description_too_long: 'Keep the description under 120 characters.', days_required: 'Pick at least one day.',
  duplicate: 'You already have one with that name.', too_many: 'That is the maximum for now. Remove one you no longer need.', too_many_steps: 'That is the most steps a routine can have.', step_too_long: 'Keep each step under 80 characters.',
  not_scheduled: 'That is not scheduled for this day.', future: 'That day has not happened yet.', too_old: `You can only change the last ${MAX_BACKDAYS} days.`, not_found: 'That no longer exists.', bad_window: 'Choose when it appears.' };
const WINDOWS: { w: Window; label: string }[] = [{ w: 'morning', label: 'Morning' }, { w: 'evening', label: 'Evening' }, { w: 'anytime', label: 'Any time' }];
const niceDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}><Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={30} color={on ? colors.success : colors.textDim} /></Pressable>;
}
function DayPicker({ value, onChange }: { value: number[]; onChange: (d: number[]) => void }) {
  const toggle = (i: number) => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i].sort());
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{DAY_LABELS.map((l, i) => <Chip key={l} label={l} on={value.includes(i)} onPress={() => toggle(i)} />)}</View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <Button size="sm" label="Every day" onPress={() => onChange([0, 1, 2, 3, 4, 5, 6])} /><Button size="sm" label="Weekdays" onPress={() => onChange([0, 1, 2, 3, 4])} /><Button size="sm" label="Weekends" onPress={() => onChange([5, 6])} />
      </View>
    </View>
  );
}

export default function HabitsHub({ visible, onClose, initialTab = 'today' }: { visible: boolean; onClose: () => void; initialTab?: HubTab }) {
  const { data, dailyAction } = useStore();
  const today = useToday();
  const daily = data.daily ?? emptyDaily;
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [back, setBack] = useState(0);                 // 0 = today, up to 7 days back
  const [note, setNote] = useState('');
  const date = addDays(today, -back);
  useEffect(() => { if (visible) { setTab(initialTab); setBack(0); setNote(''); } }, [visible, initialTab]);   // each opening starts fresh on the requested tab

  const act = (fn: (d: typeof daily) => Out): Out => {
    const r = dailyAction(fn);
    if (!r.ok) { setNote(ERR[r.error] ?? 'That did not work.'); return r; }
    const bits: string[] = []; if (r.xp > 0) bits.push(`+${r.xp} XP`); if (r.levelUp) bits.push(`New rank: ${rankFor(r.levelUp.to)}`);
    setNote(bits.join(' · ')); return r;
  };
  const now = () => Date.now();
  const backStack = useModalBackStack();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!backStack.run()) onClose(); }}>
      <ModalBackProvider value={backStack.ref}><Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={{ paddingHorizontal: 20, paddingTop: space.md }}>
          <View style={s.row}><Text style={type.display}>Habits & routines</Text><IconButton icon="close" label="Close" onPress={onClose} /></View>
          <View style={{ paddingVertical: 12 }}><Segmented options={[['today', 'Today'], ['habits', 'Habits'], ['routines', 'Routines'], ['history', 'History']] as [HubTab, string][]} value={tab} onChange={(k) => { setTab(k); setNote(''); }} /></View>
          {note ? <Text style={[type.caption, { color: colors.text, marginBottom: 8 }]} accessibilityLiveRegion="polite">{note}</Text> : null}
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 0, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {tab === 'today' && <TodayTab date={date} today={today} back={back} setBack={setBack} act={act} now={now} go={setTab} />}
          {tab === 'habits' && <HabitsTab act={act} now={now} />}
          {tab === 'routines' && <RoutinesTab act={act} now={now} />}
          {tab === 'history' && <HistoryTab today={today} jump={(d) => { const diff = Math.round((Date.parse(today + 'T12:00:00') - Date.parse(d + 'T12:00:00')) / 86400000); setBack(diff); setTab('today'); }} />}
        </ScrollView>
      </SafeAreaView></Screen></ModalBackProvider>
    </Modal>
  );
}
type Act = (fn: (d: ReturnType<typeof useStore>['data']['daily']) => Out) => Out;

/* ---------------- Today ---------------- */
function TodayTab({ date, today, back, setBack, act, now, go }: { date: string; today: string; back: number; setBack: (n: number) => void; act: Act; now: () => number; go: (t: HubTab) => void }) {
  const { data } = useStore(); const daily = data.daily ?? emptyDaily;
  const p = dayProgress(daily, date);
  const anything = daily.habits.some((h) => !h.deletedAt) || daily.routines.some((r) => !r.deletedAt);
  return (
    <View>
      <View style={[s.row, { marginBottom: 12 }]}>
        <Pressable onPress={() => setBack(Math.min(MAX_BACKDAYS, back + 1))} disabled={back >= MAX_BACKDAYS} accessibilityLabel="Previous day" hitSlop={10}><Ionicons name="chevron-back" size={24} color={back >= MAX_BACKDAYS ? colors.border : colors.text} /></Pressable>
        <View style={{ alignItems: 'center' }}><Text style={type.title}>{back === 0 ? 'Today' : niceDate(date)}</Text>{back === 0 ? <Text style={type.caption}>{niceDate(date)}</Text> : null}</View>
        <Pressable onPress={() => setBack(Math.max(0, back - 1))} disabled={back === 0} accessibilityLabel="Next day" hitSlop={10}><Ionicons name="chevron-forward" size={24} color={back === 0 ? colors.border : colors.text} /></Pressable>
      </View>
      {back > 0 && <Card style={{ marginBottom: 10 }}><Text style={type.caption}>You are looking at a past day. You can still tick things off, but past days do not earn XP.</Text></Card>}

      {!anything ? <Empty act={act} now={now} go={go} /> : (<View>
        <Card style={{ marginBottom: 12 }}>
          <Text style={type.title}>{p.total === 0 ? 'Nothing scheduled' : p.total - p.skipped === 0 ? 'All skipped, and that is fine' : `${p.done} of ${p.total - p.skipped} done`}</Text>
          <View style={s.track}><View style={[s.fill, { width: `${p.pct * 100}%` }]} /></View>
          <Text style={type.caption}>{p.total === 0 ? 'Nothing is planned for this day. Enjoy it.' : p.remaining === 0 ? 'Everything is sorted for this day.' : `${p.remaining} left. Whatever you do not get to is okay.`}</Text>
        </Card>
        {p.habits.length > 0 && <Text style={[type.title, { marginBottom: 8 }]}>Habits</Text>}
        {p.habits.map((h) => { const st = habitState(daily, h, date); return (
          <Card key={h.id} style={{ ...s.item, ...(st === 'skipped' ? { opacity: 0.6 } : {}) }}>
            <Check on={st === 'done'} label={`${h.name}, ${st === 'done' ? 'done' : 'not done'}`} onPress={() => act((d) => setHabitDone(d, h.id, date, st !== 'done', now()))} />
            <View style={{ flex: 1 }}><Text style={type.body}>{h.name}</Text>{h.description ? <Text style={type.caption}>{h.description}</Text> : null}</View>
            {st === 'skipped' ? <Button size="sm" label="Undo skip" onPress={() => act((d) => setHabitSkipped(d, h.id, date, false, now()))} /> : st !== 'done' ? <Button size="sm" label="Skip" onPress={() => act((d) => setHabitSkipped(d, h.id, date, true, now()))} /> : null}
          </Card>); })}
        {p.routines.length > 0 && <Text style={[type.title, { marginVertical: 8 }]}>Routines</Text>}
        {p.routines.map((r) => <RoutineCard key={r.id} r={r} date={date} act={act} now={now} />)}
        <Text style={[type.caption, { marginTop: 12 }]}>All optional. Habits and routines earn a little XP the first time you finish them today. Skipped or unmarked days are completely fine.</Text>
      </View>)}
    </View>
  );
}
function RoutineCard({ r, date, act, now }: { r: Routine; date: string; act: Act; now: () => number }) {
  const { data } = useStore(); const daily = data.daily ?? emptyDaily;
  const st = routineState(daily, r, date); const done = stepsDone(daily, r, date);
  return (
    <Card style={{ marginBottom: 10, opacity: st === 'skipped' ? 0.6 : 1 }}>
      <View style={s.row}><Text style={type.title}>{r.name}</Text><Pill label={st === 'done' ? 'Done' : `${done.length} of ${r.steps.length} steps`} tone={st === 'done' ? 'success' : 'purple'} /></View>
      {r.steps.length === 0 && <Text style={[type.caption, { marginTop: 6 }]}>No steps yet. Add some in the Routines tab.</Text>}
      {r.steps.map((stp) => (
        <View key={stp.id} style={[s.item, { paddingVertical: 8 }]}>
          <Check on={done.includes(stp.id)} label={`${stp.text}, ${done.includes(stp.id) ? 'done' : 'not done'}`} onPress={() => act((d) => toggleStep(d, r.id, stp.id, date, now()))} />
          <Text style={[type.body, { flex: 1 }, done.includes(stp.id) && { color: colors.textDim }]}>{stp.text}</Text>
        </View>))}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        {st === 'skipped' ? <Button size="sm" label="Undo skip" onPress={() => act((d) => setRoutineSkipped(d, r.id, date, false, now()))} /> : st !== 'done' && <Button size="sm" label="Skip today" onPress={() => act((d) => setRoutineSkipped(d, r.id, date, true, now()))} />}
        {done.length > 0 && <Button size="sm" label="Reset checklist" onPress={() => act((d) => resetRoutine(d, r.id, date, now()))} />}
      </View>
    </Card>
  );
}
function Empty({ act, now, go }: { act: Act; now: () => number; go: (t: HubTab) => void }) {
  return (
    <Card>
      <Text style={type.title}>Nothing here yet</Text>
      <Text style={[type.caption, { marginVertical: 8 }]}>Habits are small things you would like to do now and then. Start with one, or none. Pick an idea to add it, then change it any time.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{STARTER_HABITS.slice(0, 5).map((h) => <Button size="sm" key={h.name} label={h.name} onPress={() => act((d) => saveHabit(d, { ...h, days: [0, 1, 2, 3, 4, 5, 6] }, now()))} />)}</View>
      <View style={{ marginTop: 12, flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Button size="sm" label="Write my own" onPress={() => go('habits')} /><Button size="sm" label="Make a routine" onPress={() => go('routines')} /></View>
    </Card>
  );
}

/* ---------------- Habits ---------------- */
function HabitsTab({ act, now }: { act: Act; now: () => number }) {
  const { data } = useStore(); const daily = data.daily ?? emptyDaily;
  const list = daily.habits.filter((h) => !h.deletedAt);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  useModalBack(() => { setEditing(null); setConfirm(null); }, editing !== null || confirm !== null);
  if (editing) return <HabitForm initial={editing === 'new' ? undefined : editing} act={act} now={now} done={() => setEditing(null)} />;
  const ideas = STARTER_HABITS.filter((s2) => !list.some((h) => h.name.toLowerCase() === s2.name.toLowerCase()));
  return (
    <View>
      <PrimaryButton label="Add a habit" onPress={() => setEditing('new')} />
      {list.length === 0 && <Text style={[type.caption, { marginTop: 12 }]}>No habits yet.</Text>}
      <View style={{ marginTop: 12 }}>{list.map((h) => (
        <Card key={h.id} style={{ marginBottom: 10 }}>
          <Text style={type.title}>{h.name}</Text>{h.description ? <Text style={type.caption}>{h.description}</Text> : null}
          <Text style={[type.caption, { marginTop: 4 }]}>{daysText(h.days)}</Text>
          {confirm === h.id ? (<View style={{ marginTop: 10 }}>
            <Text style={type.caption}>Delete this habit? It disappears from your lists. Your history and any XP you earned stay.</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Delete" onPress={() => { act((d) => deleteHabit(d, h.id, now())); setConfirm(null); }} /><Button size="sm" label="Keep it" onPress={() => setConfirm(null)} /></View>
          </View>) : <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Button size="sm" label="Edit" onPress={() => setEditing(h)} /><Button size="sm" variant="danger" label="Delete" onPress={() => setConfirm(h.id)} /></View>}
        </Card>))}</View>
      {ideas.length > 0 && (<View style={{ marginTop: 8 }}>
        <Text style={[type.title, { marginBottom: 8 }]}>Ideas</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{ideas.map((h) => <Button size="sm" key={h.name} label={`+ ${h.name}`} onPress={() => act((d) => saveHabit(d, { ...h, days: [0, 1, 2, 3, 4, 5, 6] }, now()))} />)}</View>
        <Text style={[type.caption, { marginTop: 8 }]}>These start as every day. Edit one to pick your own days. There are no targets, because small and gentle is fine.</Text>
      </View>)}
    </View>
  );
}
function HabitForm({ initial, act, now, done }: { initial?: Habit; act: Act; now: () => number; done: () => void }) {
  const [name, setName] = useState(initial?.name ?? ''); const [desc, setDesc] = useState(initial?.description ?? ''); const [days, setDays] = useState(initial?.days ?? [0, 1, 2, 3, 4, 5, 6]); const [err, setErr] = useState('');
  return (
    <View>
      <Text style={[type.title, { marginBottom: 12 }]}>{initial ? 'Edit habit' : 'New habit'}</Text>
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} placeholder="For example: Read" />
      <Field label="Description (optional)" value={desc} onChangeText={setDesc} maxLength={120} />
      <Text style={[type.caption, { marginBottom: 8 }]}>Which days?</Text><DayPicker value={days} onChange={setDays} />
      {err ? <Text style={{ color: colors.warning, marginTop: 10 }}>{err}</Text> : null}
      <View style={{ marginTop: space.lg }}><PrimaryButton label="Save" onPress={() => { const r = act((d) => saveHabit(d, { id: initial?.id, name, description: desc, days }, now())); if (r.ok) done(); else setErr(ERR[r.error] ?? 'Could not save.'); }} /></View>
      <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button size="sm" label="Cancel" onPress={done} /></View>
    </View>
  );
}

/* ---------------- Routines ---------------- */
function RoutinesTab({ act, now }: { act: Act; now: () => number }) {
  const { data } = useStore(); const daily = data.daily ?? emptyDaily;
  const list = daily.routines.filter((r) => !r.deletedAt);
  const [editing, setEditing] = useState<Routine | 'new' | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  useModalBack(() => { setEditing(null); setConfirm(null); }, editing !== null || confirm !== null);
  if (editing) return <RoutineForm initial={editing === 'new' ? undefined : editing} act={act} now={now} done={() => setEditing(null)} />;
  return (
    <View>
      <PrimaryButton label="Add a routine" onPress={() => setEditing('new')} />
      {list.length === 0 && <Text style={[type.caption, { marginTop: 12 }]}>No routines yet. A routine is an ordered checklist, like a morning or evening wind-down, that resets every day.</Text>}
      <View style={{ marginTop: 12 }}>{list.map((r) => (
        <Card key={r.id} style={{ marginBottom: 10 }}>
          <View style={s.row}><Text style={type.title}>{r.name}</Text><Pill label={WINDOWS.find((w) => w.w === r.window)!.label} /></View>
          <Text style={[type.caption, { marginTop: 4 }]}>{daysText(r.days)} · {r.steps.length} step{r.steps.length === 1 ? '' : 's'}</Text>
          {confirm === r.id ? (<View style={{ marginTop: 10 }}>
            <Text style={type.caption}>Delete this routine? It disappears from your lists. Your history and any XP you earned stay.</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Delete" onPress={() => { act((d) => deleteRoutine(d, r.id, now())); setConfirm(null); }} /><Button size="sm" label="Keep it" onPress={() => setConfirm(null)} /></View>
          </View>) : <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Button size="sm" label="Edit" onPress={() => setEditing(r)} /><Button size="sm" variant="danger" label="Delete" onPress={() => setConfirm(r.id)} /></View>}
        </Card>))}</View>
    </View>
  );
}
function RoutineForm({ initial, act, now, done }: { initial?: Routine; act: Act; now: () => number; done: () => void }) {
  const [name, setName] = useState(initial?.name ?? ''); const [win, setWin] = useState<Window>(initial?.window ?? 'morning'); const [days, setDays] = useState(initial?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [steps, setSteps] = useState<Step[]>(initial?.steps ?? []); const [nextText, setNextText] = useState(''); const [err, setErr] = useState('');
  const addStep = () => { setSteps(addStepTo(steps, nextText)); setNextText(''); };
  return (
    <View>
      <Text style={[type.title, { marginBottom: 12 }]}>{initial ? 'Edit routine' : 'New routine'}</Text>
      {!initial && steps.length === 0 && name === '' && (<View style={{ marginBottom: 12 }}><Text style={[type.caption, { marginBottom: 8 }]}>Start from an idea, or build your own:</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{STARTER_ROUTINES.map((t) => <Button size="sm" key={t.name} label={t.name} onPress={() => { setName(t.name); setWin(t.window); setSteps(t.steps.map((x) => ({ id: makeId(), text: x }))); }} />)}</View></View>)}
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} placeholder="For example: Morning routine" />
      <Text style={[type.caption, { marginBottom: 8 }]}>When does it appear?</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>{WINDOWS.map((w) => <Chip key={w.w} label={w.label} on={win === w.w} onPress={() => setWin(w.w)} />)}</View>
      <Text style={[type.caption, { marginBottom: 8 }]}>Which days?</Text><DayPicker value={days} onChange={setDays} />
      <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Steps, in order</Text>
      {steps.length === 0 && <Text style={type.caption}>No steps yet.</Text>}
      {steps.map((st, i) => (
        <View key={st.id} style={[s.item, { marginBottom: 8 }]}>
          <Text style={[type.caption, { width: 18 }]}>{i + 1}</Text>
          <TextInput value={st.text} onChangeText={(t) => setSteps(editStepIn(steps, st.id, t))} maxLength={80} accessibilityLabel={`Step ${i + 1}`} placeholderTextColor={colors.textFaint}
            style={{ flex: 1, color: colors.text, backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 }} />
          <Pressable onPress={() => setSteps(moveStepIn(steps, st.id, -1))} disabled={i === 0} accessibilityLabel={`Move step ${i + 1} up`} hitSlop={6}><Ionicons name="arrow-up" size={20} color={i === 0 ? colors.border : colors.text} /></Pressable>
          <Pressable onPress={() => setSteps(moveStepIn(steps, st.id, 1))} disabled={i === steps.length - 1} accessibilityLabel={`Move step ${i + 1} down`} hitSlop={6}><Ionicons name="arrow-down" size={20} color={i === steps.length - 1 ? colors.border : colors.text} /></Pressable>
          <Pressable onPress={() => setSteps(removeStepFrom(steps, st.id))} accessibilityLabel={`Delete step ${i + 1}`} hitSlop={6}><Ionicons name="trash-outline" size={20} color={colors.textDim} /></Pressable>
        </View>))}
      {steps.length < MAX_STEPS && (<View style={{ marginTop: 6 }}><Field label="Add a step" value={nextText} onChangeText={setNextText} maxLength={80} onSubmitEditing={addStep} returnKeyType="done" /><Button size="sm" label="Add step" onPress={addStep} /></View>)}
      {err ? <Text style={{ color: colors.warning, marginTop: 10 }}>{err}</Text> : null}
      <View style={{ marginTop: space.lg }}><PrimaryButton label="Save" onPress={() => { const r = act((d) => saveRoutine(d, { id: initial?.id, name, window: win, days, steps }, now())); if (r.ok) done(); else setErr(ERR[r.error] ?? 'Could not save.'); }} /></View>
      <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button size="sm" label="Cancel" onPress={done} /></View>
    </View>
  );
}

/* ---------------- History ---------------- */
const SECTIONS: { state: string; label: string }[] = [{ state: 'done', label: 'Completed' }, { state: 'partial', label: 'Partly done' }, { state: 'skipped', label: 'Skipped' }, { state: 'open', label: 'Not marked' }, { state: 'off', label: 'Not scheduled' }];
function HistoryTab({ today, jump }: { today: string; jump: (d: string) => void }) {
  const { data } = useStore(); const daily = data.daily ?? emptyDaily;
  const [mo, setMo] = useState(0); const [sel, setSel] = useState(today);
  const [ty, tm] = today.split('-').map(Number); const first = new Date(ty, tm - 1 + mo, 1); const y = first.getFullYear(), m0 = first.getMonth();
  const days = monthDays(y, m0); const lead = (first.getDay() + 6) % 7;
  const totals = monthTotals(daily, y, m0); const entries = dayEntries(daily, sel);
  const xpThatDay = Object.values(daily.xp).filter((e) => e.date === sel).reduce((a, e) => a + e.xp, 0);
  const workoutXp = data.workouts.filter((w) => w.date === sel).reduce((a, w) => a + w.xp, 0);
  const within = sel <= today && sel >= addDays(today, -MAX_BACKDAYS);
  return (
    <View>
      <Card>
        <View style={s.row}>
          <Pressable onPress={() => setMo(mo - 1)} accessibilityLabel="Previous month" hitSlop={10}><Ionicons name="chevron-back" size={22} color={colors.text} /></Pressable>
          <Text style={type.title}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Pressable onPress={() => mo < 0 && setMo(mo + 1)} accessibilityLabel="Next month" hitSlop={10}><Ionicons name="chevron-forward" size={22} color={mo < 0 ? colors.text : colors.border} /></Pressable>
        </View>
        <View style={s.grid}>
          {DAY_LABELS.map((l) => <Text key={l} style={[s.cell, type.caption]}>{l[0]}</Text>)}
          {[...Array(lead).fill(null), ...days].map((dt: string | null, i) => {
            if (!dt) return <View key={i} style={s.cell} />;
            const c = dayCell(daily, dt, Date.now()).cell; const isSel = dt === sel;
            const style = c === 'complete' ? { backgroundColor: colors.purple } : c === 'some' ? { backgroundColor: colors.purpleSoft, borderWidth: 1, borderColor: colors.purple } : c === 'skipped' ? { borderWidth: 1, borderColor: colors.purple, borderStyle: 'dashed' as const } : c === 'open' ? { borderWidth: 1, borderColor: colors.border } : {};
            return <Pressable key={i} style={s.cell} onPress={() => setSel(dt)} accessibilityRole="button" accessibilityLabel={`${niceDate(dt)}: ${c === 'none' ? 'nothing scheduled' : c === 'future' ? 'upcoming' : c === 'open' ? 'nothing marked' : c}`}>
              <View style={[s.day, style, isSel && { borderWidth: 2, borderColor: colors.text, borderStyle: 'solid' }]}><Text style={{ color: c === 'none' || c === 'future' ? colors.textDim : colors.text, fontSize: 12 }}>{Number(dt.slice(8))}</Text></View></Pressable>;
          })}
        </View>
        <Text style={type.caption}>Filled: completed · tinted: partly done · dashed: skipped · thin ring: scheduled, not marked · plain: nothing scheduled</Text>
        <Text style={[type.caption, { marginTop: 8, color: colors.text }]}>This month: {totals.habitCheckIns} habit check-in{totals.habitCheckIns === 1 ? '' : 's'} · {totals.routinesDone} routine{totals.routinesDone === 1 ? '' : 's'} finished{totals.skipped ? ` · ${totals.skipped} skipped` : ''}</Text>
      </Card>
      <Text style={[type.title, { marginTop: space.lg, marginBottom: 4 }]}>{niceDate(sel)}</Text>
      {(xpThatDay > 0 || workoutXp > 0) && <Text style={[type.caption, { marginBottom: 8 }]}>{xpThatDay > 0 ? `Habit and routine XP: +${xpThatDay}` : ''}{xpThatDay > 0 && workoutXp > 0 ? ' · ' : ''}{workoutXp > 0 ? `Workout XP: +${workoutXp}` : ''}</Text>}
      {entries.length === 0 && <Text style={type.caption}>Nothing was set up on this day.</Text>}
      {SECTIONS.map(({ state, label }) => { const rows = entries.filter((e) => e.state === state); if (!rows.length) return null; return (
        <View key={state} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.purple, fontWeight: '600', marginBottom: 6 }}>{label}</Text>
          {rows.map((e) => <Card key={e.kind + e.id} style={{ marginBottom: 6, opacity: state === 'off' ? 0.5 : 1 }}><View style={s.row}><Text style={type.body}>{e.name}{e.removed ? ' (removed)' : ''}</Text><Text style={type.caption}>{e.kind === 'routine' && e.steps && state !== 'off' ? e.steps : e.kind === 'routine' ? 'Routine' : 'Habit'}</Text></View></Card>)}
        </View>); })}
      {within && entries.some((e) => e.state !== 'off' && !e.removed) && <View style={{ marginTop: 12, alignItems: 'flex-start' }}><Button size="sm" label="Mark things for this day" onPress={() => jump(sel)} /></View>}
      <Text style={[type.caption, { marginTop: 16 }]}>Days with nothing marked are not failures. They are just days. Skipping is always okay.</Text>
    </View>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.borderStrong, marginVertical: 10, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.purple },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 10 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, textAlign: 'center' },
  day: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
