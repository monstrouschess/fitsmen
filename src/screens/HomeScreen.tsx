import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Screen, Pill, PrimaryButton, Button, Heading, Chip, Group, Row, Meter, Avatar, Empty, RankCard } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { levelInfo, rankFor, rankNumber, xpTotal, dateStr, weekActivity, weekStart } from '../lib/progress';
import { useToday } from '../lib/useToday';
import { dayProgress, emptyDaily, habitState, routineState, setHabitDone, stepsDone, STARTER_HABITS, saveHabit } from '../lib/daily';
import { DAYS } from '../lib/plan';
import { dayInfos } from '../lib/notify';
import { doneOn } from '../lib/dayPass';
import { DayPassCard, ShorterPlanCard } from './TodayCards';
import { alarmStatus, workoutLockProblem } from '../lib/reminderFlow';
import { status as lockStatus, workoutLockAvailable, openUsageAccessSettings, openOverlaySettings } from '../lib/focusLock';
import { lockList } from '../lib/lockLogic';
import HabitsHub, { Check, type HubTab } from './HabitsHub';
import ToolsHost, { type Tool } from './Tools';
import { latestRecords, fmtValue } from '../lib/records';
import { ChallengeCard } from './Friends';
import { readCache, type Challenge } from '../lib/friendsApi';
import { useInvite } from '../lib/inviteLink';
import { BedtimeCard } from '../components/BedtimeCard';
import { LevelUpCard } from './LevelUpCard';
import { Mobility, MOBILITY_MINUTES } from '../components/Mobility';
import { GoalRing, weeklyGoal } from '../components/GoalRing';
import { RankUp } from '../components/RankUp';
import { RankCardLadder } from '../components/RankLadder';

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const short = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export default function HomeScreen() {
  const { data, today, todayPlan, dailyAction, session } = useStore();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [invite] = useInvite();
  useEffect(() => { if (invite) nav.navigate('Friends'); }, [invite]);
  const uid = session?.user.id;
  // Active challenge from the last Friends load (cached on the phone), so Home never waits on the network.
  useFocusEffect(useCallback(() => { if (!uid) { setChallenge(null); return; } readCache(uid).then((c) => setChallenge(c?.challenges.find((x) => x.active) ?? null)); }, [uid]));
  const [mobility, setMobility] = useState(false);
  const day = useToday(); const [tool, setTool] = useState<Tool | null>(null); const [hub, setHub] = useState<HubTab | null>(null); const [note, setNote] = useState('');
  const daily = data.daily ?? emptyDaily; const dp = dayProgress(daily, day, new Date().getHours());
  const anyHabits = daily.habits.some((h) => !h.deletedAt) || daily.routines.some((r) => !r.deletedAt);
  const tick = (fn: Parameters<typeof dailyAction>[0]) => { const r = dailyAction(fn); setNote(r.ok ? [r.xp > 0 ? `+${r.xp} XP` : '', r.levelUp && rankNumber(r.levelUp.to) > rankNumber(r.levelUp.to - 1) ? `New rank: ${rankFor(r.levelUp.to)}` : ''].filter(Boolean).join(', ') : ''); };
  const nav = useNavigation<any>();
  const h = new Date().getHours();
  const plan = todayPlan(); const list = today();
  const lv = levelInfo(xpTotal(data));
  const todayStr = dateStr(Date.now());
  const doneToday = doneOn(data, todayStr);
  const recent = [...data.workouts].sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  const week = weekActivity(data.workouts, weekStart(todayStr));
  const todayIdx = (new Date().getDay() + 6) % 7;
  const weekCount = week.reduce((a, d) => a + d.workouts, 0);
  const weekDone = week.filter((d) => doneOn(data, d.day)).length;
  const goal = weeklyGoal(weekDone, data.days);
  const pr = latestRecords(data.workouts, 1)[0];
  const ls = lockStatus();
  const alarm = alarmStatus(dayInfos(data), doneToday, new Date(), ls.active && ls.kind === 'workout');
  const lockIssue = alarm.kind === 'none' || alarm.kind === 'done' ? null : workoutLockProblem({ available: workoutLockAvailable(), usageAccess: ls.usageAccess, overlay: ls.overlay, apps: lockList(data.focus.apps).length });
  const restDay = list !== null && list.length === 0;
  const sets = (list ?? []).reduce((a, e) => a + e.sets, 0);

  return (
    <Screen>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={s.page}>
          <View style={s.top}>
            <View style={{ flex: 1 }}>
              <Text style={type.caption}>{h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}</Text>
              <Text style={[type.display, { marginTop: 2 }]} numberOfLines={1}>{data.name?.trim() || data.username || 'Welcome'}</Text>
            </View>
            <Pressable onPress={() => nav.navigate('Profile')} accessibilityRole="button" accessibilityLabel="Open your profile" hitSlop={6}>
              <Avatar value={data.avatar} name={data.username} size={48} ring={colors.purple} />
            </Pressable>
          </View>

          {/* Today: the one thing this screen is about */}
          <View style={s.today}>
            <View style={s.todayHead}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[type.label, { color: colors.textDim }]}>{DAYS[todayIdx]}</Text>
                {doneToday ? <Pill label="Done today" tone="success" /> : restDay ? <Pill label="Rest day" tone="neutral" /> : null}
                <Text style={type.small}>{goal.met ? 'Weekly goal met. Nice work.' : `Weekly goal: ${goal.goal} training days`}</Text>
              </View>
              <GoalRing done={weekDone} days={data.days} />
            </View>
            <View style={[s.alarm, alarm.kind === 'done' && { backgroundColor: 'rgba(61,220,132,0.14)' }]} accessibilityLabel={[alarm.title, alarm.detail].filter(Boolean).join('. ')}>
              <Ionicons name={alarm.kind === 'done' ? 'checkmark-circle' : alarm.kind === 'none' ? 'alarm-outline' : 'alarm'} size={22} color={alarm.kind === 'done' ? '#3DDC84' : colors.purple} />
              <View style={{ flex: 1 }}>
                <Text style={s.alarmTitle}>{alarm.title}</Text>
                {alarm.detail ? <Text style={type.small} numberOfLines={2}>{alarm.detail}</Text> : null}
              </View>
            </View>
            {lockIssue && <Pressable onPress={lockIssue.fix === 'usage' ? openUsageAccessSettings : lockIssue.fix === 'overlay' ? openOverlaySettings : lockIssue.fix === 'apps' ? () => nav.navigate('Profile') : undefined}
              style={s.lockIssue} accessibilityRole="button" accessibilityLabel={lockIssue.text}>
              <Ionicons name="warning" size={16} color="#B45309" /><Text style={[type.small, { flex: 1, color: '#92400E' }]}>{lockIssue.text}</Text>
              {lockIssue.fix !== 'update' && <Ionicons name="chevron-forward" size={16} color="#92400E" />}
            </Pressable>}
            <View style={s.weekStrip} accessibilityLabel={`This week: ${weekCount} workout${weekCount === 1 ? '' : 's'} done`}>
              {week.map((w, i) => { const rest = data.programme ? !data.programme.days[i] : false; const did = doneOn(data, w.day); const isToday = i === todayIdx;
                return (
                  <View key={w.day} style={{ alignItems: 'center', gap: 4 }}>
                    <View style={[s.wdot, did && { backgroundColor: colors.purple, borderColor: colors.purple }, !did && rest && { borderStyle: 'dashed' }, isToday && !did && { borderColor: colors.ink, borderWidth: 2 }]}>
                      {did ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : rest ? <Ionicons name="moon-outline" size={12} color={colors.textFaint} /> : null}
                    </View>
                    <Text style={[type.small, isToday && { color: colors.text }]}>{DAYS[i].slice(0, 1)}</Text>
                  </View>);
              })}
            </View>
            {restDay ? (<>
              <Text style={[type.hero, { marginTop: 6 }]}>Rest and recover</Text>
              <Text style={[type.caption, { marginTop: 6 }]}>No workout today. Recovery is part of the plan.</Text>
              <View style={{ marginTop: space.md, gap: 8 }}><PrimaryButton label={`${MOBILITY_MINUTES}-minute mobility (optional)`} icon="body-outline" onPress={() => setMobility(true)} /><Button label="Try a breathing session" icon="leaf-outline" onPress={() => setTool('breathing')} /></View>
            </>) : (<>
              <Text style={[type.hero, { marginTop: 6 }]} numberOfLines={2}>{plan?.title ?? 'Starter session'}</Text>
              <View style={s.meta}>
                <View><Text style={type.number}>{(list ?? []).length || 4}</Text><Text style={type.small}>exercises</Text></View>
                <View style={s.metaDivider} />
                <View><Text style={type.number}>{sets || 12}</Text><Text style={type.small}>sets</Text></View>
                <View style={s.metaDivider} />
                <View><Text style={type.number}>{data.duration}</Text><Text style={type.small}>min planned</Text></View>
              </View>
              {(list ?? []).length > 0 && <Text style={[type.caption, { marginBottom: space.md }]} numberOfLines={1}>{(list ?? []).map((e) => e.name).join(', ')}</Text>}
              {doneToday ? <Button label="Train again" icon="refresh" onPress={() => nav.navigate('Train')} /> : <PrimaryButton label="Start workout" icon="play" onPress={() => nav.navigate('Train')} />}
            </>)}
          </View>

          <View style={{ marginTop: space.md, gap: space.md }}><DayPassCard /><ShorterPlanCard /></View>
          <View style={{ marginTop: space.md }}><LevelUpCard /></View>
          <View style={{ marginTop: space.md }}><RankCardLadder xp={xpTotal(data)} /></View>
          <View style={{ marginTop: space.md }}><BedtimeCard /></View>

          <View style={s.tools}>
            {([['trophy-outline', 'Record', () => nav.navigate('Friends')], ['book-outline', 'Journal', () => setTool('journal')], ['nutrition-outline', 'Food', () => nav.navigate('Food')], ['leaf-outline', 'Breathe', () => setTool('breathing')]] as const).map(([icon, label, go]) => (
              <Pressable key={label} onPress={go} style={({ pressed }) => [s.tool, pressed && { backgroundColor: colors.surfaceHigh }]} accessibilityRole="button" accessibilityLabel={label === 'Record' ? 'Set a record with friends' : label}>
                <Ionicons name={icon as any} size={20} color={colors.purpleBright} />
                <Text style={[type.small, { color: colors.text, marginTop: 6 }]}>{label}</Text>
              </Pressable>))}
          </View>

          <Heading title="Habits & routines" action={anyHabits ? 'Open' : undefined} onAction={() => setHub('today')} style={{ marginTop: space.xl }} />
          {!anyHabits ? (
            <Empty icon="checkmark-done-outline" title="No habits yet" body="Small, gentle things you would like to do. Pick an idea to start, or skip this entirely.">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {STARTER_HABITS.slice(0, 3).map((x) => <Button size="sm" key={x.name} label={x.name} icon="add" onPress={() => tick((d) => saveHabit(d, { ...x, days: [0, 1, 2, 3, 4, 5, 6] }, Date.now()))} />)}
              </View>
              <Button label="Set up habits" size="sm" variant="ghost" onPress={() => setHub('habits')} style={{ marginTop: 8 }} />
            </Empty>
          ) : (
            <Group>
              <View style={{ padding: 16 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Text style={type.title}>{dp.total === 0 ? 'Nothing scheduled today' : dp.total - dp.skipped === 0 ? 'All skipped, and that is fine' : `${dp.done} of ${dp.total - dp.skipped} done`}</Text>
                  {note ? <Text style={[type.small, { color: colors.purpleBright }]}>{note}</Text> : null}
                </View>
                {dp.total - dp.skipped > 0 && <Meter value={dp.pct} tone={dp.pct >= 1 ? 'success' : 'accent'} style={{ marginTop: 10 }} />}
              </View>
              {dp.habits.map((x) => {
                const st = habitState(daily, x, day);
                return (<View key={x.id} style={s.hrow}>
                  <Check on={st === 'done'} label={`${x.name}, ${st === 'done' ? 'done' : 'not done'}`} onPress={() => tick((d) => setHabitDone(d, x.id, day, habitState(d, x, day) !== 'done', Date.now()))} />
                  <Text style={[type.body, { flex: 1 }, st === 'skipped' && { color: colors.textDim }]}>{x.name}</Text>
                  {st === 'skipped' && <Text style={type.small}>Skipped</Text>}
                </View>);
              })}
              {dp.routines.map((r) => (
                <Row key={r.id} icon={routineState(daily, r, day) === 'done' ? 'checkmark-circle' : 'list'} iconColor={routineState(daily, r, day) === 'done' ? colors.success : undefined}
                  title={r.name} value={`${stepsDone(daily, r, day).length} of ${r.steps.length}`} onPress={() => setHub('today')} />))}
            </Group>
          )}

          <Heading title="This week" style={{ marginTop: space.xl }} action="Progress" onAction={() => nav.navigate('Progress')} />
          <Group>
            <View style={{ padding: 16 }}>
              <View style={s.week}>
                {week.map((d, i) => {
                  const done = d.workouts > 0; const isToday = i === todayIdx;
                  return (<View key={i} style={{ alignItems: 'center', gap: 6 }}>
                    <View style={[s.dot, done && s.dotDone, isToday && !done && s.dotToday]}>
                      {done ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
                    </View>
                    <Text style={[type.small, isToday && { color: colors.text }]}>{WEEK[i]}</Text>
                  </View>);
                })}
              </View>
              <Text style={[type.caption, { marginTop: 12 }]}>{weekCount === 0 ? 'No workouts logged this week yet. Rest days count too.' : `${weekCount} workout${weekCount === 1 ? '' : 's'} this week.`}</Text>
            </View>
            {pr ? <Row icon="trophy-outline" title="Latest personal record" subtitle={`${pr.name}: ${fmtValue(pr.value, pr.unit)}`} onPress={() => setTool('records')} /> : null}
          </Group>

          {challenge && <>
            <Heading title="Challenge" style={{ marginTop: space.xl }} action="Friends" onAction={() => nav.navigate('Friends')} />
            <Pressable onPress={() => nav.navigate('Friends')} accessibilityRole="button" accessibilityLabel="Open the challenge in Friends"><ChallengeCard c={challenge} compact /></Pressable>
          </>}

          <Heading title="Recent activity" style={{ marginTop: space.xl }} />
          {recent.length === 0 ? <Empty icon="time-outline" title="Nothing logged yet" body="Your finished workouts will show up here." /> : (
            <Group>
              {recent.map((r) => (
                <Row key={r.id} icon={r.status === 'completed' ? 'checkmark-circle' : 'ellipse-outline'} iconColor={r.status === 'completed' ? colors.success : colors.textDim}
                  title={r.name} subtitle={`${short(r.date)}, ${r.setsCompleted} sets${r.status === 'completed' ? '' : ', partial'}`} value={`+${r.xp} XP`} onPress={() => nav.navigate('Progress')} />))}
            </Group>
          )}
        </ScrollView>
      </SafeAreaView>
      <ToolsHost tool={tool} onClose={() => setTool(null)} />
      <HabitsHub visible={hub !== null} initialTab={hub ?? 'today'} onClose={() => setHub(null)} />
      <Mobility visible={mobility} onClose={() => setMobility(false)} />
      <RankUp />
    </Screen>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  level: { marginTop: space.lg },
  levelRow: { flexDirection: 'row', alignItems: 'baseline' },
  levelNum: { fontFamily: font.display, fontSize: 17, letterSpacing: -0.3, color: colors.text },
  today: { marginTop: space.lg, borderRadius: 28, padding: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 300 },
  weekStrip: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, marginBottom: 6 },
  wdot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  alarm: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: space.md, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.surfaceHigher },
  lockIssue: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: '#FEF3C7' },
  alarmTitle: { fontFamily: font.semibold, fontSize: 15.5, color: colors.text },
  todayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: space.md, marginBottom: space.md },
  metaDivider: { width: 1, height: 28, backgroundColor: colors.borderStrong },
  tools: { flexDirection: 'row', gap: 8, marginTop: space.md },
  tool: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  hrow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 52 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.purple, borderColor: colors.purple },
  dotToday: { borderColor: colors.purpleBright, borderWidth: 1.5 },
});
