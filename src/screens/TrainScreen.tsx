import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable, Modal, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, PrimaryButton, Chip } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { exercises as defaultList } from '../data/exercises';
import { useStore, SaveResult, SetLog } from '../store';
import { ACHIEVEMENTS, rankFor } from '../lib/progress';
import { speak, stopSpeaking } from '../lib/speak';
import { clean, lineFor } from '../lib/voice';
import { fmtValue, recordsIn } from '../lib/records';
import { useReminders } from '../store/reminders';
import { loadCameraCounter } from '../lib/loadCamera';
import { isCameraExercise } from '../lib/repCounter';
import ExerciseDetail from './ExerciseDetail';
import ExerciseLibrary from './ExerciseLibrary';

type Phase = 'idle' | 'work' | 'rest' | 'done';

export default function TrainScreen() {
  const { today, todayPlan, completeWorkout, data } = useStore();
  const list = today() ?? defaultList;
  const plan = todayPlan();
  const [phase, setPhase] = useState<Phase>('idle');
  const [ei, setEi] = useState(0);
  const [set, setSet] = useState(1);
  const [count, setCount] = useState(0);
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

  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  useEffect(() => () => { stopTimer(); stopSpeaking(); }, []);   // timers and speech never outlive this screen
  const vs = clean(data.voice);
  const tick = (secs: number, onEnd: () => void) => {
    stopTimer(); setLeft(secs);
    timer.current = setInterval(() => { setLeft((l) => { if (l <= 1) { stopTimer(); onEnd(); return 0; } return l - 1; }); }, 1000);
  };

  /** Saves the run once. Completed = every set finished. Partial = ended early (sets earn XP, no completion bonus). */
  const save = (status: 'completed' | 'partial') => {
    const r = run.current;
    if (r.saved || r.logs.length === 0) return null;
    r.saved = true;
    const exercises = list.map((e) => ({ id: e.id, name: e.name, sets: r.logs.filter((l) => l.id === e.id).map((l) => l.log) }));
    const res = completeWorkout({ id: r.id, startedAt: r.startedAt, endedAt: Date.now(), name: plan?.title ?? 'Starter session', status, plannedSets: list.reduce((a, e) => a + e.sets, 0), programmeDay: plan?.index, exercises });
    setResult(res);
    return res;
  };
  const start = () => { run.current = { id: `w-${Date.now()}`, startedAt: Date.now(), logs: [], saved: false }; setResult(null); setEi(0); setSet(1); setCount(0); setPhase('work'); };
  const leave = () => { stopTimer(); stopSpeaking(); setConfirmEnd(false); setPhase('idle'); };
  const endEarly = () => { stopTimer(); setConfirmEnd(false); if (save('partial')) setPhase('done'); else setPhase('idle'); };

  const finishSet = () => {
    run.current.logs.push({ id: ex.id, name: ex.name, log: { exerciseId: ex.id, set, ...(timed ? { seconds: ex.seconds } : { reps: ex.reps, source: camReps.current >= ex.reps! ? 'camera' as const : 'manual' as const }) } });
    camReps.current = 0;
    const lastSet = set >= ex.sets, lastEx = ei >= list.length - 1;
    if (lastSet && lastEx) {
      stopTimer(); const res = save('completed'); setPhase('done');
      if (vs.workoutLines) speak(lineFor(data.programme && data.programme.days[new Date().getDay() % 7] === null ? 'restDay' : 'workoutDone', data.coach), vs, data.coach);
      pop.setValue(0); Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 5 }).start();
      return res;
    }
    setPhase('rest');
    if (vs.workoutLines) speak(lineFor('setDone', data.coach), vs, data.coach);
    tick(ex.rest, () => {
      if (vs.workoutLines) speak(lineFor('restOver', data.coach), vs, data.coach); if (lastSet) { setEi((i) => i + 1); setSet(1); } else setSet((s) => s + 1); setCount(0); setPhase('work'); });
  };
  const rep = () => { const n = count + 1; setCount(n); if (!timed && n >= ex.reps!) finishSet(); };
  const startHold = () => tick(ex.seconds!, finishSet);
  const { flow, act } = useReminders();
  useEffect(() => { if (!flow.startRequested) return; if (phase === 'idle' && list.length) start(); act({ t: 'consumeStart' }); }, [flow.startRequested]);

  const guideModal = (
    <Modal visible={guideId !== null} animationType="slide" onRequestClose={() => setGuideId(null)}>
      {guideId && <ExerciseDetail id={guideId} onBack={() => setGuideId(null)} backLabel={phase === 'idle' ? 'Back' : 'Back to workout'} />}
    </Modal>
  );
  if (showLib) return <ExerciseLibrary onClose={() => setShowLib(false)} owned={data.equipment} />;
  if (!list.length) return (
    <Screen><SafeAreaView style={{ flex: 1, padding: space.md }} edges={['top']}>
      <Text style={type.display}>Rest day</Text>
      <Card style={{ marginTop: space.lg }}><Text style={type.body}>No workout today. Recovery is part of the plan.</Text></Card>
      <View style={{ marginTop: space.md, alignItems: 'flex-start' }}><Chip label="Exercise library" onPress={() => setShowLib(true)} /></View>
    </SafeAreaView></Screen>
  );

  if (phase === 'idle') return (
    <Screen><SafeAreaView style={{ flex: 1, padding: space.md }} edges={['top']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={type.display}>Train</Text><Chip label="Exercise library" onPress={() => setShowLib(true)} /></View>
      <Text style={[type.caption, { marginTop: 4 }]}>{plan?.title ?? 'Starter session'}</Text>
      <ScrollView style={{ marginTop: space.lg }} contentContainerStyle={{ paddingBottom: 130 }}>
        {list.map((e) => (
          <Pressable key={e.id} onPress={() => setGuideId(e.id)} accessibilityRole="button" accessibilityLabel={`${e.name}: open exercise guide`}>
            <Card style={{ marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View><Text style={type.title}>{e.name}</Text><Text style={type.caption}>{e.sets} sets · {e.reps ? `${e.reps} reps` : `${e.seconds}s hold`} · tap for guide</Text></View>
              {isCameraExercise(e.id) && <Pill label="Camera available" />}
            </Card>
          </Pressable>
        ))}
        <PrimaryButton label="Start workout" onPress={start} />
      </ScrollView>
      {guideModal}
    </SafeAreaView></Screen>
  );

  if (phase === 'done') {
    const rec = result?.record;
    const full = rec?.status === 'completed';
    return (
      <Screen><SafeAreaView style={{ flex: 1 }}><ScrollView contentContainerStyle={{ padding: space.lg, alignItems: 'center', paddingTop: 60, paddingBottom: 60 }}>
        <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }], opacity: pop }}>
          <Ionicons name={full ? 'checkmark-circle' : 'save'} size={96} color={full ? colors.success : colors.purple} />
        </Animated.View>
        <Text style={[type.display, { marginTop: space.md }]}>{full ? 'Workout complete' : 'Workout saved'}</Text>
        <Text style={[type.caption, { textAlign: 'center', marginVertical: space.md }]}>
          {full ? "Good job. You've completed today's workout. We'll see you tomorrow." : 'You ended early. Your completed sets are saved, with no completion bonus. That is completely fine.'}
        </Text>
        {rec ? <Pill label={`+${rec.xp} XP · ${rec.setsCompleted} sets saved`} tone="success" /> : <Text style={type.caption}>This workout was already saved.</Text>}
        {result && result.levelAfter > result.levelBefore && (
          <Card style={{ marginTop: space.lg, width: '100%', borderColor: colors.purple, alignItems: 'center' }}>
            <Text style={type.title}>Level up</Text><Text style={type.display}>Level {result.levelAfter}</Text><Text style={type.caption}>{rankFor(result.levelAfter)}</Text>
          </Card>
        )}
        {result?.newAchievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id)!; return (
          <Card key={id} style={{ marginTop: 10, width: '100%', flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Ionicons name={a.icon as any} size={26} color={colors.purple} /><View style={{ flex: 1 }}><Text style={type.title}>Achievement unlocked</Text><Text style={type.caption}>{a.name}</Text></View>
          </Card>); })}
        {rec ? recordsIn(rec, data.workouts).map((p) => <Card key={p.id} style={{ marginTop: 10, width: '100%', borderColor: colors.purple + '88' }}><Text style={type.title}>New personal record</Text><Text style={type.body}>{p.name}: {fmtValue(p.value, p.unit)}</Text><Text style={type.caption}>Up from {fmtValue(p.previous, p.unit)} · {p.source === 'camera' ? 'camera-counted' : 'counted by hand'}</Text></Card>) : null}
        <View style={{ width: '100%', marginTop: space.lg }}><PrimaryButton label="Back to Train" onPress={leave} /></View>
      </ScrollView></SafeAreaView></Screen>
    );
  }

  const target = timed ? ex.seconds! : ex.reps!;
  const progress = phase === 'rest' ? 0 : timed ? (left ? (target - left) / target : 0) : count / target;
  return (
    <Screen><SafeAreaView style={{ flex: 1, padding: space.md }} edges={['top']}>
      <View style={s.top}>
        <Pill label={`Exercise ${ei + 1} of ${list.length}`} />
        <Pressable onPress={() => (run.current.logs.length ? (stopTimer(), setConfirmEnd(true)) : leave())} accessibilityLabel="End workout" style={s.round}><Ionicons name="close" size={20} color={colors.text} /></Pressable>
      </View>
      <Text style={[type.display, { marginTop: space.md }]}>{ex.name}</Text>
      <Text style={type.caption}>Set {set} of {ex.sets} · target {timed ? `${target}s` : `${target} reps`}</Text>
      <View style={s.center}>
        <Text style={s.big}>{phase === 'rest' ? left : timed ? (left || target) : count}</Text>
        <Text style={type.caption}>{phase === 'rest' ? 'seconds rest' : timed ? 'seconds' : `of ${target}`}</Text>
      </View>
      <View style={s.track}><View style={[s.fill, { width: `${Math.min(progress, 1) * 100}%` }]} /></View>
      <Card style={{ marginTop: space.lg, minHeight: 64, justifyContent: 'center' }}>
        <Text style={[type.body, { textAlign: 'center' }]}>{phase === 'rest' ? 'Good job! Set completed. Take a breather.' : timed ? 'Tap Start hold, then keep steady.' : 'Tap +1 rep for every repetition. Or choose Camera counting for push-ups, squats and sit-ups.'}</Text>
      </Card>
      <View style={s.actions}>
        <Pressable style={s.round} onPress={() => setGuideId(ex.id)} accessibilityLabel="Exercise guide and video"><Ionicons name="help" size={22} color={colors.text} /></Pressable>
        <View style={{ flex: 1 }}>
          {phase === 'rest'
            ? <PrimaryButton label="Skip rest" onPress={() => { stopTimer(); if (set >= ex.sets) { setEi(ei + 1); setSet(1); } else setSet(set + 1); setCount(0); setPhase('work'); }} />
            : timed ? <PrimaryButton label={left ? 'Holding…' : 'Start hold'} onPress={left ? undefined : startHold} /> : <PrimaryButton label="+1 rep" onPress={rep} />}
        </View>
      </View>
      {!timed && phase === 'work' && isCameraExercise(ex.id) && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.md, justifyContent: 'center' }}>
          <Chip label="Manual counting" on={!camOpen} onPress={() => setCamOpen(false)} /><Chip label="Camera counting" on={camOpen} onPress={() => setCamOpen(true)} />
        </View>
      )}
      {camOpen && phase === 'work' && isCameraExercise(ex.id) && (CamC ? (
        <CamC exercise={ex.id} name={ex.name} set={set} sets={ex.sets} target={ex.reps!} startReps={count}
          onCount={(n: number) => { camReps.current += 1; setCount(n); }} onFinish={() => { setCamOpen(false); finishSet(); }} onManual={() => setCamOpen(false)} onExit={() => setCamOpen(false)} />
      ) : (
        <Card style={{ marginTop: space.md, borderColor: colors.warning + '88' }}><Text style={type.body}>Camera counting is not in this build. It needs the development build (see the README). Manual counting still works.</Text>
          <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Chip label="Use manual counting" onPress={() => setCamOpen(false)} /></View></Card>
      ))}
      {!timed && phase === 'work' && count > 0 && <Pressable onPress={() => { setCount(count - 1); camReps.current = Math.min(camReps.current, count - 1); }} style={{ alignSelf: 'center', marginTop: space.md }}><Text style={{ color: colors.textDim }}>Undo last rep</Text></Pressable>}

      {guideModal}
      <Modal visible={confirmEnd} transparent animationType="fade" onRequestClose={() => setConfirmEnd(false)}>
        <View style={s.overlay}><View style={s.sheet}>
          <Text style={type.title}>End workout here?</Text>
          <Text style={[type.caption, { marginVertical: 12 }]}>Your finished sets are saved as a partial workout and earn set XP. There is no completion bonus, and no pressure.</Text>
          <PrimaryButton label="End and save" onPress={endEarly} />
          <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Chip label="Keep going" onPress={() => setConfirmEnd(false)} /></View>
        </View></View>
      </Modal>
    </SafeAreaView></Screen>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', marginVertical: space.xl },
  big: { fontSize: 92, fontWeight: '700', color: colors.text },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.purple },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: space.lg },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surfaceHigh, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.border },
});
