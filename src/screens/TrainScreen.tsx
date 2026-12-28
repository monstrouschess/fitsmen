import React, { useEffect, useRef, useState } from 'react';
import { useAwake } from '../lib/awake';
import { ShareCard } from '../components/ShareCard';
import { Image, ScrollView, View, Text, StyleSheet, Pressable, Modal, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, PrimaryButton, Chip, Button, IconButton, Group, Row, Meter, Notice, Empty, Stat, useHardwareBack, GameCard, RankBadge, Pill } from '../components/ui';
import { tierFor } from '../lib/ranks';
import { colors, font, game, radius, space, type } from '../theme';
import { exercises as allExercises } from '../data/exercises';
import { MiniDemo } from '../components/DemoVideo';
import { POSTERS } from '../data/videos';
import { amountOf } from '../lib/holds';
import { useStore, SaveResult, SetLog } from '../store';
import { ACHIEVEMENTS, rankFor, rankNumber, levelInfo, xpTotal } from '../lib/progress';
import { speak, stopSpeaking } from '../lib/speak';
import { clean, lineFor } from '../lib/voice';
import { fmtValue, recordsIn } from '../lib/records';
import { useReminders } from '../store/reminders';
import { loadCameraCounter } from '../lib/loadCamera';
import { cameraKind } from '../lib/repCounter';
import { useTapGuard } from '../lib/tapGuard';
import ExerciseDetail from './ExerciseDetail';
import ExerciseLibrary from './ExerciseLibrary';
import { DayPassCard, ShorterPlanCard } from './TodayCards';
import CoachAvatar from '../components/CoachAvatar';
import { setWorkoutFocus } from '../lib/workoutFocus';
import { postWorkout } from '../lib/friendsApi';
import { Mobility, WARMUP, WARMUP_TEXT, WARMUP_MINUTES } from '../components/Mobility';
import { swapOptions, swapTo } from '../lib/swap';
import { focusOf } from '../lib/plan';
import { FOCUS_TITLE } from '../lib/calories';

type Phase = 'idle' | 'work' | 'rest' | 'switch' | 'done';
const defaultList = allExercises.filter((e) => !e.more);   // the starter session, when there is no programme yet
const SWITCH_SECS = 5;   // time to change to the other leg or side

export default function TrainScreen() {
  const { today, todayPlan, completeWorkout, data } = useStore();
  const base = today() ?? defaultList;
  // Swaps last for this session only: the programme is never changed.
  const [swaps, setSwaps] = useState<Record<number, (typeof base)[number]>>({});
  const list = base.map((e, i) => swaps[i] ?? e);
  const [warm, setWarm] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const plan = todayPlan();
  const [phase, setPhase] = useState<Phase>('idle');
  const [ei, setEi] = useState(0);
  const [set, setSet] = useState(1);
  const [count, setCountState] = useState(0);
  // The live rep count. Taps read this, not the last render, so quick taps are never lost and a set can't finish twice.
  const countRef = useRef(0);
  const setCount = (n: number) => { countRef.current = n; setCountState(n); };
  const [side, setSideState] = useState(1);        // 1 or 2 for moves done once per leg, side or arm
  const sideRef = useRef(1); const setSide = (n: number) => { sideRef.current = n; setSideState(n); };
  const finished = useRef('');   // "exercise-set" of the last finished set: a second finishSet for it is ignored
  const [running, setRunning] = useState(false);   // a countdown is ticking (so a stopped hold can be started again)
  const [left, setLeft] = useState(0);
  const [guideId, setGuideId] = useState<string | null>(null);
  const [showLib, setShowLib] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const camReps = useRef(0);
  const CamC = camOpen ? loadCameraCounter() : null;
  const [result, setResult] = useState<SaveResult | null>(null);
  const ex = list[ei];
  const timed = ex?.seconds !== undefined;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const run = useRef({ id: '', startedAt: 0, logs: [] as { id: string; name: string; log: SetLog }[], saved: false });
  const pop = useRef(new Animated.Value(0)).current;

  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setRunning(false); };
  useEffect(() => () => { stopTimer(); stopSpeaking(); }, []);   // timers and speech never outlive this screen
  const vs = clean(data.voice);
  /** Counts toward a fixed end time, so the countdown stays right even if the phone sleeps or the app is backgrounded. */
  const tick = (secs: number, onEnd: () => void) => {
    stopTimer(); setLeft(secs); setRunning(true);
    const endAt = Date.now() + secs * 1000;
    timer.current = setInterval(() => {
      const l = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setLeft(l);
      if (l <= 0) { stopTimer(); onEnd(); }
    }, 250);
  };

  /** Saves the run once. Completed = every set finished. Partial = ended early (sets earn XP, no completion bonus). */
  const save = (status: 'completed' | 'partial') => {
    const r = run.current;
    if (r.saved || r.logs.length === 0) return null;
    r.saved = true;
    const exercises = list.map((e) => ({ id: e.id, name: e.name, sets: r.logs.filter((l) => l.id === e.id).map((l) => l.log) }));
    const res = completeWorkout({ id: r.id, startedAt: r.startedAt, endedAt: Date.now(), name: plan?.title ?? 'Starter session', status, plannedSets: list.reduce((a, e) => a + e.sets, 0), programmeDay: plan?.index, exercises });
    setResult(res);
    if (status === 'completed') void postWorkout(plan?.title ?? 'Starter session');   // the friends feed; only if Workouts is shared
    return res;
  };
  const start = () => { setWarm(false); setSwaps({}); run.current = { id: `w-${Date.now()}`, startedAt: Date.now(), logs: [], saved: false }; finished.current = ''; setResult(null); setEi(0); setSet(1); setSide(1); setCount(0); setPhase('work'); };
  const leave = () => { stopTimer(); stopSpeaking(); setConfirmEnd(false); setPhase('idle'); };
  const endEarly = () => { stopTimer(); setConfirmEnd(false); if (save('partial')) setPhase('done'); else setPhase('idle'); };

  const finishSet = () => {
    const key = `${ei}-${set}-${sideRef.current}`;
    if (finished.current === key) return;   // a double tap on the last rep, or the camera and a tap together
    finished.current = key;
    if (ex.sides && sideRef.current === 1) {   // first leg or side done: change over, then the other one. The set counts once both are done
      setSide(2); setCount(0); setPhase('switch'); tick(SWITCH_SECS, otherSide); return;
    }
    run.current.logs.push({ id: ex.id, name: ex.name, log: { exerciseId: ex.id, set, ...(timed ? { seconds: ex.seconds } : { reps: ex.reps, source: camReps.current >= ex.reps! ? 'camera' as const : 'manual' as const }) } });
    camReps.current = 0;
    const lastSet = set >= ex.sets, lastEx = ei >= list.length - 1;
    if (lastSet && lastEx) {
      stopTimer(); setConfirmEnd(false); const res = save('completed'); setPhase('done');
      if (vs.workoutLines) speak(lineFor(data.programme && data.programme.days[new Date().getDay() % 7] === null ? 'restDay' : 'workoutDone', data.coach), vs, data.coach);
      pop.setValue(0); Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 5 }).start();
      return res;
    }
    setPhase('rest');
    if (vs.workoutLines) speak(lineFor('setDone', data.coach), vs, data.coach);
    tick(ex.rest, () => {
      if (vs.workoutLines) speak(lineFor('restOver', data.coach), vs, data.coach); if (lastSet) { setEi((i) => i + 1); setSet(1); } else setSet((s) => s + 1); setSide(1); setCount(0); setPhase('work'); });
  };
  /** Starts the second leg or side; a hold starts by itself, so you do not have to reach for the phone. */
  const otherSide = () => { stopTimer(); setLeft(0); setPhase('work'); if (timed) tick(ex.seconds!, finishSet); };
  const rep = () => { if (finished.current === `${ei}-${set}-${sideRef.current}`) return; const n = countRef.current + 1; setCount(n); if (!timed && n >= ex.reps!) finishSet(); };
  const startHold = () => tick(ex.seconds!, finishSet);
  const { flow, act } = useReminders();
  useEffect(() => { if (!flow.startRequested) return; if (phase === 'idle' && list.length) setWarm(true); act({ t: 'consumeStart' }); }, [flow.startRequested]);

  // The bottom button changes in place (+1 rep -> Skip rest -> +1 rep): ignore taps for a moment after each change.
  const bottom = useTapGuard(`${phase}-${ei}-${set}-${side}`, 1200);
  const inWorkout = phase === 'work' || phase === 'rest' || phase === 'switch';
  useAwake(inWorkout || warm);   // screen stays on through the warm-up, sets and rests
  useEffect(() => { setWorkoutFocus(inWorkout); }, [inWorkout]);
  useEffect(() => () => setWorkoutFocus(false), []);   // never leave the tab bar hidden
  // Android Back during a workout asks first instead of dropping the session.
  useHardwareBack(() => { if (run.current.logs.length) setConfirmEnd(true); else leave(); }, inWorkout && !confirmEnd && guideId === null && !camOpen);

  const guideModal = (
    <Modal visible={guideId !== null} animationType="slide" onRequestClose={() => setGuideId(null)}>
      {guideId && <ExerciseDetail id={guideId} closeFor={list.find((e) => e.close && e.guide === guideId && (phase === 'idle' || e.id === ex?.id))?.name} onBack={() => setGuideId(null)} backLabel={phase === 'idle' ? 'Back' : 'Back to workout'} />}
    </Modal>
  );
  if (showLib) return <ExerciseLibrary onClose={() => setShowLib(false)} owned={data.equipment} />;
  if (!list.length) return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}><View style={s.page}>
      <Text style={type.display}>Train</Text>
      <View style={{ marginTop: space.lg }}>
        <Empty icon="moon-outline" title="Rest day" body="No workout today. Recovery is part of the plan, and it is where progress settles in.">
          <Button label="Browse the exercise library" icon="library-outline" onPress={() => setShowLib(true)} />
        </Empty>
      </View>
    </View></SafeAreaView></Screen>
  );

  if (phase === 'idle') {
    const totalSets = list.reduce((a, e) => a + e.sets, 0);
    return (
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={[s.page, { paddingBottom: 120 }]}>
          <View style={s.headRow}>
            <Text style={type.display}>Train</Text>
            <Button label="Library" icon="library-outline" size="sm" onPress={() => setShowLib(true)} />
          </View>
          <View style={{ marginTop: space.md, gap: space.md }}><DayPassCard /><ShorterPlanCard /></View>
          <Text style={[type.caption, { marginTop: space.lg }]}>Today's session</Text>
          <Text style={[type.hero, { marginTop: 2 }]}>{plan?.title ?? 'Starter session'}</Text>
          {focusOf(data) && <View style={{ flexDirection: 'row', marginTop: 8 }}><Pill label={`Focus: ${FOCUS_TITLE[focusOf(data)!]}`} tone="purple" /></View>}
          <Text style={[type.caption, { marginTop: 6, marginBottom: space.lg }]}>{list.length} exercises, {totalSets} sets. Tap an exercise for its guide and 3D video.</Text>
          <Group>
            {list.map((e, i) => (
              <Pressable key={e.id} onPress={() => setGuideId(e.guide ?? e.id)} accessibilityRole="button" accessibilityLabel={`${e.name}: open exercise guide`} style={({ pressed }) => [s.exRow, pressed && { backgroundColor: colors.surfaceHigher }]}>
                {POSTERS[e.guide ?? e.id] ? <Image source={POSTERS[e.guide ?? e.id]} style={s.thumb} /> : <View style={[s.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Text style={s.exIndex}>{i + 1}</Text></View>}
                <View style={{ flex: 1 }}>
                  <Text style={type.body}>{e.name}</Text>
                  <Text style={type.caption}>{e.sets} set{e.sets === 1 ? '' : 's'} of {amountOf(e)}</Text>
                </View>
                {cameraKind(e.id, e.name) && <Ionicons name="videocam-outline" size={18} color={colors.purpleBright} accessibilityLabel="Camera counting available" />}
                <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
              </Pressable>
            ))}
          </Group>
          <Text style={[type.small, { marginTop: 10 }]}>Camera counting is available where you see the camera icon.</Text>
        </ScrollView>
        <View style={s.footer}><PrimaryButton label="Start workout" icon="play" onPress={() => setWarm(true)} /><Text style={[type.small, { textAlign: 'center', marginTop: 6 }]}>Starts with a {WARMUP_MINUTES}-minute warm-up you can skip.</Text></View>
        {guideModal}
        <Mobility visible={warm} moves={WARMUP} text={WARMUP_TEXT} onClose={() => setWarm(false)} onDone={start} />
      </SafeAreaView></Screen>
    );
  }

  if (phase === 'done') {
    const rec = result?.record;
    const full = rec?.status === 'completed';
    return (
      <Screen><SafeAreaView style={{ flex: 1 }}><ScrollView contentContainerStyle={[s.page, { paddingTop: 56 }]}>
        <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }], opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [full ? 0 : 1, 1] }) }}>
          <View style={[s.doneIcon, { backgroundColor: full ? 'rgba(10,115,64,0.1)' : colors.purpleSoft }]}>
            <Ionicons name={full ? 'checkmark' : 'bookmark'} size={44} color={full ? colors.success : colors.purpleBright} />
          </View>
        </Animated.View>
        <Text style={[type.hero, { marginTop: space.lg }]}>{full ? 'Workout complete' : 'Workout saved'}</Text>
        <Text style={[type.body, { color: colors.textDim, marginTop: 8 }]}>
          {full ? "Good job. You've completed today's workout. We'll see you tomorrow." : 'You ended early. Your completed sets are saved, with no completion bonus. That is completely fine.'}
        </Text>
        {rec ? (
          <View style={s.doneStats}>
            <Stat value={`+${rec.xp}`} label="XP earned" />
            <View style={s.statDivider} />
            <Stat value={rec.setsCompleted} label="sets saved" />
            <View style={s.statDivider} />
            <Stat value={Math.max(1, Math.round(rec.durationSec / 60))} label="minutes" />
          </View>
        ) : <Text style={[type.caption, { marginTop: space.md }]}>This workout was already saved.</Text>}
        {result && rankNumber(result.levelAfter) > rankNumber(result.levelBefore) && (
          <GameCard style={{ marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <RankBadge level={result.levelAfter} size={64} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.semibold, fontSize: 13, color: tierFor(result.levelAfter).ink }}>Rank up</Text>
              <Text style={{ fontFamily: font.display, fontSize: 26, color: game.text, letterSpacing: -0.6 }}>{rankFor(result.levelAfter)}</Text>
              <Text style={{ fontFamily: font.medium, fontSize: 14, color: game.dim }}>Rank {rankNumber(result.levelAfter)} of 20, {tierFor(result.levelAfter).tier} tier{tierFor(result.levelAfter).tier !== tierFor(result.levelBefore).tier ? ' (new tier)' : ''}</Text>
            </View>
          </GameCard>
        )}
        {(result?.newAchievements.length || (rec && recordsIn(rec, data.workouts).length)) ? (
          <Group style={{ marginTop: space.md }}>
            {result?.newAchievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id)!; return <Row key={id} icon={a.icon as any} title="Achievement unlocked" subtitle={a.name} />; })}
            {rec ? recordsIn(rec, data.workouts).map((p) => <Row key={p.id} icon="trophy" title="New personal record" subtitle={`${p.name}: ${fmtValue(p.value, p.unit)}. Up from ${fmtValue(p.previous, p.unit)}, ${p.source === 'camera' ? 'camera-counted' : 'counted by hand'}`} />) : null}
          </Group>
        ) : null}
        {rec && rec.setsCompleted > 0 ? <ShareCard name={rec.name} date={rec.date} sets={rec.setsCompleted} minutes={Math.max(1, Math.round(rec.durationSec / 60))} xp={rec.xp} level={result?.levelAfter ?? levelInfo(xpTotal(data)).level} username={data.username} /> : null}
        <View style={{ marginTop: space.xl }}><PrimaryButton label="Back to Train" onPress={leave} /></View>
      </ScrollView></SafeAreaView></Screen>
    );
  }

  const target = timed ? ex.seconds! : ex.reps!;
  const progress = phase === 'rest' || phase === 'switch' ? 0 : timed ? (left ? (target - left) / target : 0) : count / target;
  const switching = phase === 'switch';
  const resting = phase === 'rest' || switching;
  const shown = phase === 'rest' && set >= ex.sets ? list[ei + 1] ?? ex : ex;   // while resting, preview what comes next
  return (
    <Screen glow={false}><SafeAreaView style={{ flex: 1 }} edges={['top']}><View style={[s.page, { flex: 1 }]}>
      <View style={s.headRow}>
        <IconButton icon="close" label="End workout" onPress={() => (run.current.logs.length ? setConfirmEnd(true) : leave())} />
        <Text style={[type.label, { color: colors.textDim }]}>Exercise {ei + 1} of {list.length}</Text>
        <IconButton icon="help" label="Exercise guide and video" onPress={() => setGuideId(ex.guide ?? ex.id)} />
      </View>
      <View style={s.segments}>{list.map((_, i) => <View key={i} style={[s.segment, i < ei && { backgroundColor: colors.purple }, i === ei && { backgroundColor: colors.purpleBright }]} />)}</View>

      <Text style={[type.display, { marginTop: space.lg }]} numberOfLines={2}>{switching ? 'Switch sides' : resting ? 'Rest' : ex.name}</Text>
      <Text style={type.caption}>{switching ? `Now the other ${ex.sides}: ${ex.name}` : resting ? `Next: ${set >= ex.sets ? list[ei + 1]?.name ?? 'finish' : `${ex.name}, set ${set + 1}`}` : `Set ${set} of ${ex.sets}, ${amountOf(ex)}${ex.sides ? `, ${side === 1 ? 'first' : 'second'} ${ex.sides}` : ''}`}</Text>
      {!resting && set === 1 && side === 1 && count === 0 && !running && !camOpen && <Button label="Swap exercise" icon="swap-horizontal" size="sm" variant="ghost" onPress={() => setSwapOpen(true)} style={{ alignSelf: 'flex-start', marginTop: 6 }} />}

      <View style={s.stage}>
      {!camOpen && <MiniDemo id={shown.guide ?? shown.id} close={shown.close} onPress={() => setGuideId(shown.guide ?? shown.id)} />}
      <View style={[s.center, { flex: 1 }]}>
        <Text style={[s.big, (timed || resting ? left || target : count) > 99 && { fontSize: 76 }, resting && { color: colors.purpleBright }]} accessibilityLiveRegion="polite">{resting ? left : timed ? (left || target) : count}</Text>
        <Text style={[type.label, { color: colors.textDim }]}>{switching ? 'get ready' : resting ? 'seconds rest' : timed ? 'seconds' : `of ${target} reps`}</Text>
      </View></View>
      {!resting && <Meter value={progress} height={6} />}
      <View style={s.coachRow}>
        <CoachAvatar size={44} personality={data.coach} cheer={resting} />
        <View style={s.bubble}><Text style={type.label}>
          {switching ? `Good. Same again on the other ${ex.sides}.` : resting ? lineFor('setDone', data.coach) : timed ? 'Tap Start hold, then keep steady.' : 'Tap +1 rep for every repetition, or use camera counting where it is available.'}
        </Text></View>
      </View>

      {!timed && phase === 'work' && cameraKind(ex.id, ex.name) && (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 4 }}>
          <Chip label="Manual" on={!camOpen} onPress={() => setCamOpen(false)} /><Chip label="Camera counting" icon="videocam-outline" on={camOpen} onPress={() => setCamOpen(true)} />
        </View>
      )}
      {camOpen && phase === 'work' && cameraKind(ex.id, ex.name) && (CamC ? (
        <CamC exercise={cameraKind(ex.id, ex.name)} name={ex.name} set={set} sets={ex.sets} target={ex.reps!} startReps={count} voice={vs} personality={data.coach}
          onCount={(n: number) => { camReps.current += 1; setCount(n); }} onFinish={() => { setCamOpen(false); finishSet(); }} onManual={() => setCamOpen(false)} onExit={() => setCamOpen(false)} />
      ) : (
        <View style={{ marginTop: space.md }}><Notice text="Camera counting is not in this build. It needs the development build (see the README). Manual counting still works.">
          <Button label="Use manual counting" size="sm" variant="ghost" onPress={() => setCamOpen(false)} style={{ marginTop: 6 }} />
        </Notice></View>
      ))}

      <View style={{ flex: 1 }} />
      {!timed && phase === 'work' && count > 0 && <Pressable onPress={() => { const n = Math.max(0, countRef.current - 1); setCount(n); camReps.current = Math.min(camReps.current, n); }} style={{ alignSelf: 'center', marginBottom: space.md, padding: 8 }} accessibilityRole="button"><Text style={[type.label, { color: colors.textDim }]}>Undo last rep</Text></Pressable>}
      <View style={{ paddingBottom: space.md }}>
        {resting
          ? switching ? <Button label="I'm ready" icon="play" disabled={bottom.locked} onPress={bottom.guard(otherSide)} />
          : <Button label="Skip rest" icon="play-skip-forward" disabled={bottom.locked} onPress={bottom.guard(() => { stopTimer(); setSide(1); if (set >= ex.sets) { setEi(ei + 1); setSet(1); } else setSet(set + 1); setCount(0); setPhase('work'); })} />
          : timed ? <PrimaryButton label={running ? 'Holding…' : 'Start hold'} icon={running ? 'hourglass-outline' : 'play'} onPress={running ? undefined : bottom.guard(startHold)} />
          : <PrimaryButton label="+1 rep" icon="add" onPress={bottom.guard(rep)} />}
      </View>

      {guideModal}
      <Modal visible={swapOpen} transparent animationType="fade" onRequestClose={() => setSwapOpen(false)}>
        <View style={s.overlay}><View style={s.sheet}>
          <Text style={type.display}>Swap {ex.name}</Text>
          <Text style={[type.body, { color: colors.textDim, marginVertical: 12 }]}>For today only. Your programme stays the same.</Text>
          {(() => { const opts = swapOptions(base[ei], data.equipment, list.map((e) => e.id)).filter((o) => o.id !== ex.id); return opts.length ? (
            <Group>{opts.map((o) => <Row key={o.id} title={o.name} subtitle={o.muscles.primary.slice(0, 2).join(', ')} onPress={() => { setSwaps((m) => ({ ...m, [ei]: swapTo(base[ei], o) })); setCount(0); setSwapOpen(false); }} />)}</Group>
          ) : <Text style={type.caption}>No other exercise fits your equipment right now.</Text>; })()}
          {swaps[ei] && <Button label={`Back to ${base[ei].name}`} icon="arrow-undo" onPress={() => { setSwaps((m) => { const n = { ...m }; delete n[ei]; return n; }); setSwapOpen(false); }} style={{ marginTop: space.md }} />}
          <Button label="Cancel" variant="ghost" onPress={() => setSwapOpen(false)} style={{ marginTop: 8 }} />
        </View></View>
      </Modal>
      <Modal visible={confirmEnd} transparent animationType="fade" onRequestClose={() => setConfirmEnd(false)}>
        <View style={s.overlay}><View style={s.sheet}>
          <Text style={type.display}>End workout here?</Text>
          <Text style={[type.body, { color: colors.textDim, marginVertical: 12 }]}>Your finished sets are saved as a partial workout and earn set XP. There is no completion bonus, and no pressure.</Text>
          <PrimaryButton label="End and save" onPress={endEarly} />
          <View style={{ marginTop: 10 }}><Button label="Keep going" onPress={() => setConfirmEnd(false)} /></View>
        </View></View>
      </Modal>
    </View></SafeAreaView></Screen>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  exRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 64, paddingVertical: 10 },
  exIndex: { width: 22, fontFamily: font.displayMedium, fontSize: 17, color: colors.textFaint, fontVariant: ['tabular-nums'] },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  coachRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space.md },
  bubble: { flex: 1, backgroundColor: colors.surface, borderRadius: 16, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.border },
  segments: { flexDirection: 'row', gap: 4, marginTop: space.md },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong },
  thumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: '#0C0A14' },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: space.lg },
  center: { alignItems: 'center' },
  big: { fontFamily: font.display, fontSize: 112, lineHeight: 120, letterSpacing: -5, color: colors.text, fontVariant: ['tabular-nums'] },
  doneIcon: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  doneStats: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  statDivider: { width: 1, height: 30, backgroundColor: colors.borderStrong },
  overlay: { flex: 1, backgroundColor: 'rgba(12,12,20,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, paddingBottom: space.xl, borderWidth: 1, borderColor: colors.border },
});
