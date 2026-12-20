import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, Button, Group, Row, Meter, Empty, SubHeader, Heading, RankCard, RankBadge } from '../components/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { TIERS, xpForLevel } from '../lib/ranks';
import { LADDER } from '../lib/progress';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore, WorkoutRecord } from '../store';
import HabitsHub from './HabitsHub';
import ToolsHost, { type Tool } from './Tools';
import { ACHIEVEMENTS, bests, dateStr, describeRecord, levelInfo, rankFor, stats, xpTotal, xpBreakdown, weekActivity, weekStart, weeklyCounts } from '../lib/progress';

const L = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function Bars({ values, labels, max, highlight }: { values: number[]; labels: string[]; max: number; highlight?: number }) {
  return (
    <View style={s.bars}>{values.map((v, i) => (
      <View key={i} style={{ alignItems: 'center', flex: 1 }} accessibilityLabel={`${labels[i]}: ${v}`}>
        <Text style={[type.small, { color: v ? colors.text : 'transparent' }]}>{v || 0}</Text>
        <View style={s.track}><View style={[s.fill, { height: `${Math.max(v / Math.max(max, 1), v ? 0.08 : 0) * 100}%`, backgroundColor: i === highlight ? colors.purpleBright : colors.purple }]} /></View>
        <Text style={[type.small, { marginTop: 6 }, i === highlight && { color: colors.text }]}>{labels[i]}</Text>
      </View>))}
    </View>
  );
}

function Detail({ r, back }: { r: WorkoutRecord; back: () => void }) {
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={back} backLabel="Progress" title={r.name} />
      <Text style={type.caption}>{nice(r.date)}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: space.md, flexWrap: 'wrap' }}>
        <Pill label={r.status === 'completed' ? 'Completed' : 'Partial'} tone={r.status === 'completed' ? 'success' : 'neutral'} />
        <Pill label={`+${r.xp} XP`} /><Pill label={`${Math.max(1, Math.round(r.durationSec / 60))} min`} tone="neutral" />
      </View>
      <Text style={type.caption}>{r.setsCompleted} of {r.plannedSets} planned sets done</Text>
      {r.prs.length > 0 && <Card tone="accent" style={{ marginTop: 12 }}><Text style={type.body}>Personal record on {r.exercises.filter((e) => r.prs.includes(e.id)).map((e) => e.name).join(', ')}</Text></Card>}
      <Group style={{ marginTop: 12 }}>
        {r.exercises.map((e) => (
          <View key={e.id} style={{ padding: 16 }}>
            <Text style={type.title}>{e.name}</Text>
            {e.sets.map((x) => <Text key={x.set} style={[type.caption, { marginTop: 4 }]}>Set {x.set}: {x.reps !== undefined ? `${x.reps} reps` : `${x.seconds} seconds`}</Text>)}
          </View>))}
      </Group>
    </ScrollView>
  );
}

/** The seven tiers in a row: reached ones in colour, the rest faded, so the path ahead is visible. */
function TierLadder({ level }: { level: number }) {
  return (
    <View style={s.ladder} accessibilityLabel="Rank tiers">
      {TIERS.map((t) => { const reached = level - 1 >= t.fromRank; return (
        <View key={t.tier} style={{ alignItems: 'center', opacity: reached ? 1 : 0.35, width: 40 }} accessibilityLabel={`${t.tier} tier, from rank ${t.fromRank} ${LADDER[t.fromRank]}, ${reached ? 'reached' : `at ${xpForLevel(t.fromRank + 1)} XP`}`}>
          <RankBadge level={t.fromRank + 1} size={32} />
          <Text style={[type.small, { marginTop: 2, fontSize: 11 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t.tier}</Text>
        </View>); })}
    </View>
  );
}

export default function ProgressScreen() {
  const { data } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [mo, setMo] = useState(0);
  const [hub, setHub] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [allHistory, setAllHistory] = useState(false);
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
  const b = xpBreakdown(data);
  const history = [...w].sort((a, z) => z.startedAt - a.startedAt);
  const shown = allHistory ? history : history.slice(0, 20);
  const unlocked = Object.keys(data.achievements).length;
  const todayIdx = (now.getDay() + 6) % 7;

  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={s.page}>
        <Text style={type.display}>Progress</Text>

        <View style={{ marginTop: space.md }}><RankCard xp={xp} /></View>
        <TierLadder level={lv.level} />

        <Heading title="Where your XP comes from" style={{ marginTop: space.lg }} />
        <Group>
          <View style={s.xpRow}><View style={s.icon}><Ionicons name="barbell-outline" size={18} color={colors.purpleBright} /></View><Text style={[type.body, { flex: 1 }]}>Workouts</Text><Text style={type.label}>{b.workouts} XP</Text></View>
          <View style={s.xpRow}><View style={s.icon}><Ionicons name="checkmark-done-outline" size={18} color={colors.purpleBright} /></View><Text style={[type.body, { flex: 1 }]}>Habits</Text><Text style={type.label}>{b.habits} XP</Text></View>
          <View style={s.xpRow}><View style={s.icon}><Ionicons name="list-outline" size={18} color={colors.purpleBright} /></View><Text style={[type.body, { flex: 1 }]}>Routines</Text><Text style={type.label}>{b.routines} XP</Text></View>
          <Row icon="calendar-outline" title="Habit history" onPress={() => setHub(true)} />
          <Row icon="trophy-outline" title="Personal records" onPress={() => setTool('records')} />
        </Group>

        {w.length === 0 ? (
          <View style={{ marginTop: space.lg }}>
            <Empty icon="stats-chart-outline" title="No workouts yet" body="Finish a session in the Train tab and your history, weekly activity, records and XP will appear here. Rest days and breaks never count against you." />
          </View>
        ) : (<View>
          <View style={s.stats}>
            {[[st.completed, 'completed'], [st.sets, 'sets'], [st.minutes, 'minutes'], [st.weeksTrained, 'weeks active']].map(([n, l], i) => (
              <View key={l as string} style={[{ flex: 1 }, i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 12 }]}>
                <Text style={type.number}>{n}</Text><Text style={type.small}>{l}</Text>
              </View>))}
          </View>

          <Heading title="This week" style={{ marginTop: space.lg }} />
          <Card>
            <Bars values={week.map((d) => d.sets)} labels={L} max={Math.max(...week.map((d) => d.sets))} highlight={todayIdx} />
            <Text style={type.caption}>Sets completed per day. {week.reduce((a, d) => a + d.workouts, 0)} workout{week.reduce((a, d) => a + d.workouts, 0) === 1 ? '' : 's'} this week.</Text>
          </Card>

          <Heading title="Last 8 weeks" style={{ marginTop: space.lg }} />
          <Card>
            <Bars values={weeks.map((x) => x.count)} labels={weeks.map((x) => x.start.slice(5).replace('-', '/'))} max={Math.max(...weeks.map((x) => x.count))} highlight={7} />
            <Text style={type.caption}>Completed workouts per week. Quiet weeks are normal.</Text>
          </Card>

          <Card style={{ marginTop: space.lg }}>
            <View style={s.monthRow}>
              <Pressable onPress={() => setMo(mo - 1)} accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={10} style={s.monthBtn}><Ionicons name="chevron-back" size={20} color={colors.text} /></Pressable>
              <Text style={type.title}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
              <Pressable onPress={() => mo < 0 && setMo(mo + 1)} disabled={mo >= 0} accessibilityRole="button" accessibilityLabel="Next month" hitSlop={10} style={[s.monthBtn, mo >= 0 && { opacity: 0.3 }]}><Ionicons name="chevron-forward" size={20} color={colors.text} /></Pressable>
            </View>
            <View style={s.grid}>{L.map((x, i) => <Text key={i} style={[s.cell, type.small]}>{x}</Text>)}{cells.map((d, i) => { const m = d ? mark(d) : '';
              return <View key={i} style={s.cell}>{d ? <View style={[s.day, m === 'done' && { backgroundColor: colors.purple }, m === 'part' && { borderWidth: 1.5, borderColor: colors.purple }]}><Text style={{ color: m ? colors.text : colors.textDim, fontSize: 13, fontFamily: font.medium }}>{d}</Text></View> : null}</View>; })}</View>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <View style={s.legend}><View style={[s.legendDot, { backgroundColor: colors.purple }]} /><Text style={type.small}>Completed</Text></View>
              <View style={s.legend}><View style={[s.legendDot, { borderWidth: 1.5, borderColor: colors.purple }]} /><Text style={type.small}>Partial</Text></View>
            </View>
          </Card>

          {pbs.length > 0 && <>
            <Heading title="Best recorded set" style={{ marginTop: space.lg }} />
            <Group>{pbs.map((p) => <Row key={p.id} title={p.name} subtitle={nice(p.date)} value={`${p.value} ${p.unit}`} />)}</Group>
          </>}
        </View>)}

        <Heading title={`Badges, ${unlocked} of ${ACHIEVEMENTS.length}`} style={{ marginTop: space.lg }} />
        <View style={s.badges}>
          {ACHIEVEMENTS.map((a) => { const got = data.achievements[a.id]; return (
            <View key={a.id} style={[s.badge, got && s.badgeGot]} accessibilityLabel={`${a.name}, ${got ? 'unlocked' : 'locked'}. ${a.desc}`}>
              {got ? <LinearGradient colors={['#5B3DF5', '#B58CFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.badgeIcon}><Ionicons name={a.icon as any} size={20} color="#FFFFFF" /></LinearGradient>
                : <View style={s.badgeIcon}><Ionicons name="lock-closed-outline" size={18} color={colors.textFaint} /></View>}
              <Text style={[type.label, { marginTop: 8 }, got ? { color: game.text } : { color: colors.textDim }]} numberOfLines={2}>{a.name}</Text>
              <Text style={[type.small, { marginTop: 2 }, got && { color: game.dim }]} numberOfLines={3}>{got ? `Unlocked ${nice(got)}` : a.desc}</Text>
            </View>); })}
        </View>

        {w.length > 0 && <View>
          <Heading title="Workout history" style={{ marginTop: space.lg }} />
          <Group>
            {shown.map((r) => (
              <Row key={r.id} title={r.name} subtitle={`${nice(r.date)}, ${r.status === 'completed' ? 'completed' : 'partial'}, ${r.setsCompleted} sets`} value={`+${r.xp} XP`} onPress={() => setOpen(r.id)} />))}
          </Group>
          {history.length > 20 && !allHistory && <Button label={`Show all ${history.length} workouts`} size="sm" variant="ghost" onPress={() => setAllHistory(true)} style={{ marginTop: 8 }} />}
        </View>}
      </ScrollView>
    </SafeAreaView><HabitsHub visible={hub} initialTab="history" onClose={() => setHub(false)} /><ToolsHost tool={tool} onClose={() => setTool(null)} /></Screen>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl },
  levelBlock: { marginTop: space.md },
  levelBig: { fontFamily: font.display, fontSize: 84, lineHeight: 88, letterSpacing: -4, color: colors.text, fontVariant: ['tabular-nums'] },
  xpRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 },
  icon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', marginTop: space.lg, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  bars: { flexDirection: 'row', height: 140, marginBottom: 12, gap: 6 },
  track: { width: '70%', maxWidth: 26, flex: 1, borderRadius: 6, backgroundColor: 'rgba(12,12,20,0.05)', justifyContent: 'flex-end', overflow: 'hidden', marginTop: 4 },
  fill: { borderRadius: 6 },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 12 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, textAlign: 'center' },
  day: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { width: '31.4%', padding: 12, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  badgeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh },
  badgeGot: { backgroundColor: game.bg, borderColor: game.bg },
  ladder: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md, paddingHorizontal: 4 },
});
