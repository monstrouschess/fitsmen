import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { Screen, Card, Pill, PrimaryButton, Heading, Chip } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { useStore } from '../store';
import { levelInfo, rankFor, xpTotal, dateStr, describeRecord } from '../lib/progress';
import { useToday } from '../lib/useToday';
import { dayProgress, emptyDaily, habitState, routineState, setHabitDone, stepsDone, STARTER_HABITS, saveHabit } from '../lib/daily';
import HabitsHub, { Check, type HubTab } from './HabitsHub';
import ToolsHost, { type Tool } from './Tools';
import { latestRecords, fmtValue } from '../lib/records';

export default function HomeScreen() {
  const { data, today, todayPlan, dailyAction } = useStore();
  const day = useToday(); const [tool, setTool] = useState<Tool | null>(null); const [hub, setHub] = useState<HubTab | null>(null); const [note, setNote] = useState('');
  const daily = data.daily ?? emptyDaily; const dp = dayProgress(daily, day, new Date().getHours());
  const anyHabits = daily.habits.some((h) => !h.deletedAt) || daily.routines.some((r) => !r.deletedAt);
  const tick = (fn: Parameters<typeof dailyAction>[0]) => { const r = dailyAction(fn); setNote(r.ok ? [r.xp > 0 ? `+${r.xp} XP` : '', r.levelUp ? `Level ${r.levelUp.to}` : ''].filter(Boolean).join(' · ') : ''); };
  const nav = useNavigation<any>();
  const h = new Date().getHours();
  const plan = todayPlan(); const list = today();
  const lv = levelInfo(xpTotal(data));
  const doneToday = data.workouts.some((r) => r.status === 'completed' && r.date === dateStr(Date.now()));
  const recent = [...data.workouts].sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 120 }}>
          <View style={s.top}>
            <View style={s.avatar}><Text style={{ fontSize: 26 }}>{data.avatar}</Text></View>
            <Text style={[type.caption, { flex: 1, marginLeft: 12 }]}>{h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}</Text>
          </View>
          <Text style={[type.display, { marginTop: space.lg }]}>Hey, {data.username || 'there'}</Text>
          <Text style={[type.caption, { marginTop: 4 }]}>Level {lv.level} · {rankFor(lv.level)} · {lv.into}/{lv.needed} XP</Text>

          <Pressable style={s.ask} onPress={() => nav.navigate('Coach')} accessibilityRole="button" accessibilityLabel="Ask your AI coach">
            <Ionicons name="sparkles" size={18} color={colors.textDim} />
            <Text style={[type.caption, { flex: 1, marginLeft: 10 }]}>Ask your AI coach…</Text>
          </Pressable>

          <LinearGradient colors={['rgba(139,92,246,0.35)', 'rgba(20,10,40,0.6)']} style={s.hero}>
            {list && list.length === 0 ? (<View><Pill label="Today" /><Text style={[type.display, { fontSize: 26, marginTop: 10 }]}>Rest day</Text><Text style={[type.caption, { marginTop: 4 }]}>Recovery is part of the plan.</Text></View>)
              : (<View>
                <Pill label={doneToday ? 'Done today' : "Today's workout"} tone={doneToday ? 'success' : 'purple'} />
                <Text style={[type.display, { fontSize: 26, marginTop: 10 }]}>{plan?.title ?? 'Starter session'}</Text>
                <Text style={[type.caption, { marginVertical: 8 }]}>{(list ?? []).length || 4} exercises</Text>
                <PrimaryButton label={doneToday ? 'Train again' : 'Start workout'} onPress={() => nav.navigate('Train')} />
              </View>)}
          </LinearGradient>

          <View style={{ marginTop: space.lg }}>
            <Heading title="Habits & routines" action={anyHabits ? 'Open' : undefined} />
            {!anyHabits ? (
              <Card>
                <Text style={type.body}>No habits yet.</Text>
                <Text style={[type.caption, { marginVertical: 6 }]}>Small, gentle things you would like to do. Pick an idea to start, or skip this entirely.</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{STARTER_HABITS.slice(0, 3).map((h) => <Chip key={h.name} label={`+ ${h.name}`} onPress={() => tick((d) => saveHabit(d, { ...h, days: [0, 1, 2, 3, 4, 5, 6] }, Date.now()))} />)}<Chip label="Set up" onPress={() => setHub('habits')} /></View>
              </Card>
            ) : (
              <Card>
                <Text style={type.title}>{dp.total === 0 ? 'Nothing scheduled today' : dp.total - dp.skipped === 0 ? 'All skipped, and that is fine' : `${dp.done} of ${dp.total - dp.skipped} done`}</Text>
                <View style={s.track}><View style={[s.fill, { width: `${dp.pct * 100}%` }]} /></View>
                {dp.habits.map((h) => (<View key={h.id} style={s.hrow}>
                  <Check on={habitState(daily, h, day) === 'done'} label={`${h.name}, ${habitState(daily, h, day) === 'done' ? 'done' : 'not done'}`} onPress={() => tick((d) => setHabitDone(d, h.id, day, habitState(d, h, day) !== 'done', Date.now()))} />
                  <Text style={[type.body, { flex: 1 }, habitState(daily, h, day) === 'skipped' && { color: colors.textDim }]}>{h.name}</Text></View>))}
                {dp.routines.map((r) => (<Pressable key={r.id} style={s.hrow} onPress={() => setHub('today')} accessibilityRole="button" accessibilityLabel={`${r.name} routine, open checklist`}>
                  <Ionicons name={routineState(daily, r, day) === 'done' ? 'checkmark-circle' : 'list-circle-outline'} size={30} color={routineState(daily, r, day) === 'done' ? colors.success : colors.textDim} />
                  <Text style={[type.body, { flex: 1 }]}>{r.name}</Text><Text style={type.caption}>{stepsDone(daily, r, day).length} of {r.steps.length}</Text></Pressable>))}
                {note ? <Text style={[type.caption, { color: colors.text, marginTop: 4 }]}>{note}</Text> : null}
                <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Chip label="Open habits & routines" onPress={() => setHub('today')} /></View>
              </Card>
            )}
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: space.md, flexWrap: 'wrap' }}>
            <Chip label="Journal" onPress={() => setTool('journal')} /><Chip label="Breathe" onPress={() => setTool('breathing')} /><Chip label="Records" onPress={() => setTool('records')} />
          </View>
          {(() => { const pr = latestRecords(data.workouts, 1)[0]; return pr ? <Card style={{ marginTop: space.md }}><Text style={type.caption}>Latest personal record</Text><Text style={type.title}>{pr.name}: {fmtValue(pr.value, pr.unit)}</Text></Card> : null; })()}
          <View style={{ marginTop: space.lg }}>
            <Heading title="Recent activity" />
            {recent.length === 0 ? <Card><Text style={type.caption}>Nothing logged yet. Your finished workouts will show up here.</Text></Card> : recent.map((r) => (
              <Card key={r.id} style={{ marginBottom: 10 }}>
                <View style={s.row}><Text style={type.title}>{r.name}</Text><Pill label={r.status === 'completed' ? 'Done' : 'Partial'} tone={r.status === 'completed' ? 'success' : 'purple'} /></View>
                <Text style={type.caption}>{r.date} · +{r.xp} XP</Text>
                <Text style={[type.caption, { marginTop: 4 }]} numberOfLines={1}>{describeRecord(r)}</Text>
              </Card>))}
          </View>
        </ScrollView>
      </SafeAreaView>
      <ToolsHost tool={tool} onClose={() => setTool(null)} />
      <HabitsHub visible={hub !== null} initialTab={hub ?? 'today'} onClose={() => setHub(null)} />
    </Screen>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.purpleSoft, borderWidth: 2, borderColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  ask: { flexDirection: 'row', alignItems: 'center', marginTop: space.lg, padding: 14, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 10, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.purple },
  hrow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  hero: { marginTop: space.lg, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)' },
});
