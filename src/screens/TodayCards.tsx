import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, PrimaryButton } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { dateStr } from '../lib/progress';
import { doneOn, passOffered } from '../lib/dayPass';
import { DAYS } from '../lib/plan';
import { dayLines, isLong, shortenPlan } from '../lib/shorten';
import { userApproval } from '../lib/programmeGuard';
import { workoutDone } from '../lib/focusLock';

/** Today only, for a day that was planned far too long: ticks the day and unlocks the apps. See lib/dayPass. */
export function DayPassCard() {
  const { data, set } = useStore(); const today = dateStr(Date.now());
  if (data.dayPass?.[today]) return <Card style={{ borderColor: colors.success }}><Text style={type.title}>Done for today</Text><Text style={[type.caption, { marginTop: 4 }]}>Your apps are unlocked. Rest up. Normal rules are back tomorrow.</Text></Card>;
  if (!passOffered(data, today)) return null;
  return (
    <Card style={{ borderColor: colors.purple, borderWidth: 2 }}>
      <Text style={type.title}>Today was way too long</Text>
      <Text style={[type.caption, { marginTop: 4, marginBottom: 12 }]}>One pass, just for today. It ticks the day and unlocks your apps.</Text>
      <PrimaryButton label="Finish today" icon="checkmark" onPress={() => { if (doneOn(data, today)) return; workoutDone(today); set({ dayPass: { ...(data.dayPass ?? {}), [today]: true } }); }} />
    </Card>
  );
}

/** Offers a shorter copy of a plan with very long days. The person sees every day first and approves it. */
export function ShorterPlanCard() {
  const { data, activateProgramme } = useStore(); const [open, setOpen] = useState(false); const [note, setNote] = useState('');
  if (note) return <Card style={{ borderColor: colors.success }}><Text style={type.body}>{note}</Text></Card>;
  if (!data.programme || !isLong(data.programme)) return null;
  const longest = Math.max(...data.programme.days.map((d) => d?.items.length ?? 0)); const { programme: next, leftOut } = shortenPlan(data.programme);
  return (<>
    <Card>
      <Text style={type.title}>Your days are very long</Text>
      <Text style={[type.caption, { marginTop: 4, marginBottom: 12 }]}>Up to {longest} exercises in one day. A shorter plan has 6 at most.</Text>
      <Button label="See a shorter plan" icon="cut-outline" onPress={() => setOpen(true)} />
    </Card>
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}><ScrollView contentContainerStyle={{ padding: 24 }}>
        <Text style={type.display}>A shorter plan</Text>
        <Text style={[type.caption, { marginTop: 6, marginBottom: space.md }]}>Same sets and reps, same rest days. Moves you had almost every day are spread over the week.</Text>
        {next.days.map((d, i) => <Card key={i} style={{ marginBottom: 10 }}><Text style={type.title}>{DAYS[i]}{d ? `, ${d.items.length} exercises` : ''}</Text>{d ? dayLines(d.items).map((l) => <Text key={l} style={[type.caption, { marginTop: 4 }]}>{l}</Text>) : <Text style={[type.caption, { marginTop: 4 }]}>Rest day</Text>}</Card>)}
        {leftOut.length > 0 && <Text style={[type.caption, { marginBottom: space.md }]}>Left out: {leftOut.join(', ')}.</Text>}
        <View style={{ gap: 10 }}>
          <PrimaryButton label="Use the shorter plan" onPress={() => { const r = activateProgramme(next, userApproval(true)); setOpen(false); setNote(r.ok ? 'Done. Your plan is shorter now. Your old one is kept in Profile, Restore previous plan.' : 'The plan could not be changed.'); }} />
          <Button label="Keep my current plan" onPress={() => setOpen(false)} />
        </View>
      </ScrollView></SafeAreaView>
    </Modal>
  </>);
}
