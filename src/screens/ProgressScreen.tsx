import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, Chip } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore, WorkoutRecord } from '../store';
import HabitsHub from './HabitsHub';
import ToolsHost, { type Tool } from './Tools';
import { ACHIEVEMENTS, bests, dateStr, describeRecord, levelInfo, rankFor, stats, xpTotal, xpBreakdown, weekActivity, weekStart, weeklyCounts } from '../lib/progress';

const L = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function Bars({ values, labels, max }: { values: number[]; labels: string[]; max: number }) {
  return (
    <View style={s.bars}>{values.map((v, i) => (
      <View key={i} style={{ alignItems: 'center', flex: 1 }}>
        <Text style={type.caption}>{v || ''}</Text>
        <View style={s.track}><View style={[s.fill, { height: `${Math.max(v / Math.max(max, 1), v ? 0.06 : 0.02) * 100}%`, opacity: v ? 1 : 0.2 }]} /></View>
        <Text style={[type.caption, { marginTop: 6 }]}>{labels[i]}</Text>
      </View>))}
    </View>
  );
}

function Detail({ r, back }: { r: WorkoutRecord; back: () => void }) {
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 130 }}>
      <Chip label="Back to progress" onPress={back} />
      <Text style={[type.display, { marginTop: space.md }]}>{r.name}</Text>
      <Text style={type.caption}>{nice(r.date)}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: space.md, flexWrap: 'wrap' }}>
        <Pill label={r.status === 'completed' ? 'Completed' : 'Partial'} tone={r.status === 'completed' ? 'success' : 'purple'} />
        <Pill label={`+${r.xp} XP`} /><Pill label={`${Math.max(1, Math.round(r.durationSec / 60))} min`} />
      </View>
      <Text style={type.caption}>{r.setsCompleted} of {r.plannedSets} planned sets done</Text>
      {r.prs.length > 0 && <Card style={{ marginTop: 10 }}><Text style={type.body}>Personal record on {r.exercises.filter((e) => r.prs.includes(e.id)).map((e) => e.name).join(', ')}</Text></Card>}
      {r.exercises.map((e) => (
        <Card key={e.id} style={{ marginTop: 10 }}>
          <Text style={type.title}>{e.name}</Text>
          {e.sets.map((x) => <Text key={x.set} style={[type.caption, { marginTop: 4 }]}>Set {x.set}: {x.reps !== undefined ? `${x.reps} reps` : `${x.seconds} seconds`}</Text>)}
        </Card>))}
    </ScrollView>
  );
}

export default function ProgressScreen() {
  const { data } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [mo, setMo] = useState(0);
  const [hub, setHub] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const w = data.workouts;
  const rec = w.find((r) => r.id === open);
  if (rec) return <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}><Detail r={rec} back={() => setOpen(null)} /></SafeAreaView></Screen>;

  const now = new Date(); const today = dateStr(now.getTime());
  const xp = xpTotal(data); const lv = levelInfo(xp); const st = stats(w);
  const week = weekActivity(w, weekStart(today));
  const weeks = weeklyCounts(w, today, 8);
  const pbs = bests(w).sort((a, b) => a.name.localeCompare(b.name));
  const first = new Date(now.getFullYear(), now.getMonth() + mo, 1);
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const mark = (d: number) => { const k = dateStr(new Date(first.getFullYear(), first.getMonth(), d).getTime()); const rs = w.filter((r) => r.date === k); return rs.some((r) => r.status === 'completed') ? 'done' : rs.length ? 'part' : ''; };

  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 130 }}>
        <Text style={type.display}>Progress</Text>
        <Card style={{ marginTop: space.lg }}>
          <Text style={type.title}>Level {lv.level} · {rankFor(lv.level)}</Text>
          <View style={s.xp}><View style={[s.xpFill, { width: `${lv.pct * 100}%` }]} /></View>
          <Text style={type.caption}>{lv.into} / {lv.needed} XP to level {lv.level + 1} · {xp} XP total</Text>
        </Card>

        <Card style={{ marginTop: 12 }}>
          <Text style={type.title}>Where your XP comes from</Text>
          {(() => { const b = xpBreakdown(data); return (<View>
            <View style={s.row}><Text style={[type.body, { marginTop: 6 }]}>Workouts</Text><Text style={[type.body, { marginTop: 6 }]}>{b.workouts} XP</Text></View>
            <View style={s.row}><Text style={type.body}>Habits</Text><Text style={type.body}>{b.habits} XP</Text></View>
            <View style={s.row}><Text style={type.body}>Routines</Text><Text style={type.body}>{b.routines} XP</Text></View>
          </View>); })()}
          <View style={{ marginTop: 10, alignItems: 'flex-start' }}><View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Chip label="Habit history" onPress={() => setHub(true)} /><Chip label="Personal records" onPress={() => setTool('records')} /></View></View>
        </Card>

        {w.length === 0 ? (
          <Card style={{ marginTop: 12 }}>
            <Text style={type.title}>No workouts yet</Text>
            <Text style={[type.caption, { marginTop: 6 }]}>Finish a session in the Train tab and your history, weekly activity, records and XP will appear here. Rest days and breaks never count against you.</Text>
          </Card>
        ) : (<View>
          <Card style={{ marginTop: 12 }}>
            <Text style={type.title}>This week</Text>
            <Bars values={week.map((d) => d.sets)} labels={L} max={Math.max(...week.map((d) => d.sets))} />
            <Text style={type.caption}>Sets completed per day · {week.reduce((a, d) => a + d.workouts, 0)} workout{week.reduce((a, d) => a + d.workouts, 0) === 1 ? '' : 's'} this week</Text>
          </Card>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {[[st.completed, 'Completed'], [st.sets, 'Sets'], [st.minutes, 'Minutes'], [st.weeksTrained, 'Weeks']].map(([n, l]) => (
              <Card key={l as string} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6 }}><Text style={type.title}>{n}</Text><Text style={type.caption}>{l}</Text></Card>))}
          </View>
          <Card style={{ marginTop: 12 }}>
            <Text style={type.title}>Consistency, last 8 weeks</Text>
            <Bars values={weeks.map((x) => x.count)} labels={weeks.map((x) => x.start.slice(5).replace('-', '/'))} max={Math.max(...weeks.map((x) => x.count))} />
            <Text style={type.caption}>Completed workouts per week. Quiet weeks are normal.</Text>
          </Card>
          <Card style={{ marginTop: 12 }}>
            <View style={s.row}><Pressable onPress={() => setMo(mo - 1)} accessibilityLabel="Previous month" hitSlop={10}><Ionicons name="chevron-back" size={22} color={colors.text} /></Pressable>
              <Text style={type.title}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
              <Pressable onPress={() => mo < 0 && setMo(mo + 1)} accessibilityLabel="Next month" hitSlop={10}><Ionicons name="chevron-forward" size={22} color={mo < 0 ? colors.text : colors.border} /></Pressable></View>
            <View style={s.grid}>{L.map((x, i) => <Text key={i} style={[s.cell, type.caption]}>{x}</Text>)}{cells.map((d, i) => { const m = d ? mark(d) : '';
              return <View key={i} style={s.cell}>{d ? <View style={[s.day, m === 'done' && { backgroundColor: colors.purple }, m === 'part' && { borderWidth: 1, borderColor: colors.purple }]}><Text style={{ color: colors.text, fontSize: 12 }}>{d}</Text></View> : null}</View>; })}</View>
            <Text style={type.caption}>Filled = completed workout · outlined = partial</Text>
          </Card>
          {pbs.length > 0 && <Card style={{ marginTop: 12 }}>
            <Text style={type.title}>Best recorded set</Text>
            {pbs.map((b) => <View key={b.id} style={[s.row, { marginTop: 8 }]}><Text style={type.body}>{b.name}</Text><Text style={type.caption}>{b.value} {b.unit} · {nice(b.date)}</Text></View>)}
          </Card>}
        </View>)}

        <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Achievements ({Object.keys(data.achievements).length} of {ACHIEVEMENTS.length})</Text>
        {ACHIEVEMENTS.map((a) => { const got = data.achievements[a.id]; return (
          <Card key={a.id} style={{ marginBottom: 8, flexDirection: 'row', gap: 12, alignItems: 'center', opacity: got ? 1 : 0.5, borderColor: got ? colors.purple + '88' : colors.border }}>
            <Ionicons name={(got ? a.icon : 'lock-closed') as any} size={24} color={got ? colors.purple : colors.textDim} />
            <View style={{ flex: 1 }}><Text style={type.body}>{a.name}</Text><Text style={type.caption}>{got ? `Unlocked ${nice(got)}` : a.desc}</Text></View>
          </Card>); })}

        {w.length > 0 && <View>
          <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Workout history</Text>
          {[...w].sort((a, b) => b.startedAt - a.startedAt).map((r) => (
            <Pressable key={r.id} onPress={() => setOpen(r.id)} accessibilityRole="button" accessibilityLabel={`Open ${r.name}, ${nice(r.date)}`}>
              <Card style={{ marginBottom: 8 }}>
                <View style={s.row}><Text style={type.title}>{r.name}</Text><Pill label={`+${r.xp} XP`} /></View>
                <Text style={type.caption}>{nice(r.date)} · {r.status === 'completed' ? 'Completed' : 'Partial'} · {r.setsCompleted} sets</Text>
                <Text style={[type.caption, { marginTop: 4 }]} numberOfLines={2}>{describeRecord(r)}</Text>
              </Card>
            </Pressable>))}
        </View>}
      </ScrollView>
    </SafeAreaView><HabitsHub visible={hub} initialTab="history" onClose={() => setHub(false)} /><ToolsHost tool={tool} onClose={() => setTool(null)} /></Screen>
  );
}
const s = StyleSheet.create({
  bars: { flexDirection: 'row', height: 130, marginVertical: 12, gap: 4 },
  track: { width: 24, flex: 1, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.06)', justifyContent: 'flex-end', overflow: 'hidden', marginTop: 2 },
  fill: { backgroundColor: colors.purple, borderRadius: 8 },
  xp: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 12, overflow: 'hidden' },
  xpFill: { height: 8, backgroundColor: colors.purple },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 10 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, textAlign: 'center' },
  day: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
