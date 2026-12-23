import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useAwake } from '../lib/awake';
import { AppState, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import { Delegate, MediapipeCamera, RunningMode, usePoseDetection, type PoseDetectionResultBundle, type ViewCoordinator } from 'react-native-mediapipe-posedetection';
import Svg, { Circle, Line } from 'react-native-svg';
import { Card, Chip, Pill, PrimaryButton, Button } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { camReduce, camStart, cameraOn } from '../lib/cameraFlow';
import { createCounter, step, formScore, formLines, type Counter, type ExId, type Landmark, type Tone } from '../lib/repCounter';
import CoachAvatar from '../components/CoachAvatar';
import { speak, stopSpeaking } from '../lib/speak';
import { repCue, positionCue, type VoiceSettings } from '../lib/voice';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ErrorBoundary from '../components/ErrorBoundary';
import { cameraSession, readLastError, clearLastError, saveError, setArea, type LastError } from '../lib/crashLog';

// Crash guard. A native crash (camera or pose model) closes the app before any code can catch it. So a flag is saved
// while the camera starts and cleared once poses arrive or the screen closes. If the flag is still there on the next
// visit, the last start crashed: say so, and after two crashes turn camera counting off on this phone.
export const CRASH_FLAG = 'fitsmen:camera:starting';
export const CRASH_COUNT = 'fitsmen:camera:crashes';
export const CRASH_LIMIT = 2;

const MODEL = 'pose_landmarker_lite.task';
const PLACE: Record<ExId, string> = {
  pushup: 'Prop your phone on the floor or a low shelf about 2 m away, so it sees you from the SIDE with your whole body in view.',
  squat: 'Prop your phone at hip height about 2 m away. Stand side-on or facing it with your whole body, head to feet, in view. It checks your knees bend and your back stays straight.',
  situp: 'Prop your phone on the floor about 2 m away. Lie side-on to it, or with your feet towards it, knees bent, with your shoulders, hips and knees in view.',
  plank: 'Prop your phone on the floor about 2 m away, side-on to you or in front of your head, so it sees your shoulders, hips and feet. The clock only runs while your back and legs are straight.',
};
const STATUS: Record<Counter['status'], { label: string; tone: 'purple' | 'success' | 'warning' }> = {
  no_body: { label: 'Can’t see you', tone: 'warning' }, low_confidence: { label: 'Unclear view', tone: 'warning' }, reposition: { label: 'Adjust position', tone: 'warning' },
  ready: { label: 'Ready', tone: 'success' }, tracking: { label: 'Tracking', tone: 'purple' }, reached: { label: 'Target reached', tone: 'success' },
};

/** Only mounted while the camera session is active, so unmounting this component switches the camera and pose model off. */
/** Frames with no person are dropped by the pose library, so silence is fed to the counter as "no body". */
export const SILENCE_MS = 1200;
/** Still no pose this long after the CPU retry: say plainly that counting may not work here. */
export const GIVE_UP_MS = 20000;
export const SILENT_CUE = 'I still can’t see you. If you are in view, tap Manual to count by hand.';

/** Only mounted while the camera session is active, so unmounting this component switches the camera and pose model off.
 *  The handlers given to the pose library never change: the library rebuilds its camera frame processor whenever they
 *  do, and rebuilding it many times a second while frames are in flight crashed the app (form lines redraw ~12 times a
 *  second once a body is in view). Memoised too, so the counter's redraws do not re-render the camera at all. */
const PoseCamera = React.memo(PoseCameraInner);
function PoseCameraInner({ facing, onFrame, onError, onSilent }: { facing: 'front' | 'back'; onFrame: (lm: Landmark[] | null, w: number, h: number) => void; onError: (m: string) => void; onSilent: () => void }) {
  const device = useCameraDevice(facing);
  // CPU, not GPU: the GPU path crashes the whole app on some phones (a native crash cannot be caught). CPU is fast enough at 15 fps.
  const [delegate, setDelegate] = useState(Delegate.CPU);
  const last = useRef({ at: Date.now(), any: false, w: 0, h: 0 });
  const box = useRef({ w: 0, h: 0 });   // the camera view on screen
  const cb = useRef({ onFrame, onSilent, onError }); cb.current = { onFrame, onSilent, onError };   // always the latest handlers
  const onResults = useCallback((r: PoseDetectionResultBundle, vc: ViewCoordinator) => {
      if (!last.current.any) AsyncStorage.removeItem(CRASH_FLAG).catch(() => {});
      // The camera's frames can be turned 90 degrees from what you see. Convert every point to the screen (the library's
      // own helper also handles the mirrored front camera and the cropped preview), so "level" and "upright" are real.
      const raw = r.results[0]?.landmarks[0] ?? null, { w, h } = box.current;
      let lm: Landmark[] | null = raw;
      try { if (raw && vc && w > 0 && h > 0) { const fd = vc.getFrameDims(r); lm = raw.map((q) => { const v = vc.convertPoint(fd, { x: q.x, y: q.y }); return { x: v.x / w, y: v.y / h, visibility: q.visibility }; }); } }
      catch { lm = raw; }   // never let a conversion problem close the app: fall back to the raw points
      const fw = lm === raw ? r.inputImageWidth : w, fh = lm === raw ? r.inputImageHeight : h;
      last.current = { at: Date.now(), any: true, w: fw, h: fh };
      cb.current.onFrame(lm, fw, fh);
    }, []);
  const onDetectError = useCallback((e: unknown) => { cb.current.onError(String((e as any)?.message ?? 'Pose detection failed.')); }, []);
  const handlers = React.useMemo(() => ({ onResults, onError: onDetectError }), [onResults, onDetectError]);
  const solution = usePoseDetection(handlers, RunningMode.LIVE_STREAM, MODEL, { numPoses: 1, delegate, fpsMode: 15, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3, minTrackingConfidence: 0.3 });   // lower bars: works in dimmer rooms
  useEffect(() => { if (!device) cb.current.onError(facing === 'front' ? 'No front camera was found. Try the back camera, or count by hand.' : 'No back camera was found. Try the front camera, or count by hand.'); }, [device, facing]);
  // Watchdog: silence becomes "can't see you"; a pose model that never answers gets one CPU retry, then a clear message.
  useEffect(() => {
    if (!device) return;
    const since = Date.now(); let warned = false;
    const id = setInterval(() => {
      const now = Date.now(), l = last.current;
      if (now - l.at > SILENCE_MS) cb.current.onFrame(null, l.w, l.h);
      if (!l.any && !warned && now - since > GIVE_UP_MS) { warned = true; cb.current.onSilent(); }
      if (now - since > 8000) AsyncStorage.removeItem(CRASH_FLAG).catch(() => {});   // ran 8 s without crashing
    }, 500);
    return () => clearInterval(id);
  }, [device, delegate]);
  if (!device) return null;   // the library would show a bare "Loading..." here
  return <View style={StyleSheet.absoluteFillObject} onLayout={(e) => { box.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
    <MediapipeCamera style={StyleSheet.absoluteFillObject} solution={solution} activeCamera={facing} resizeMode="cover" />
  </View>;
}

type Props = { exercise: ExId; name: string; set: number; sets: number; target: number; startReps: number; voice?: VoiceSettings; personality?: number;
  onCount: (reps: number) => void; onFinish: () => void; onManual: () => void; onExit: () => void;
  /** Record attempt: no set target, a Save button as soon as one rep counts, and the best score to beat. */
  record?: { toBeat: number | null } };

/** The camera screen, guarded: a JavaScript error inside it shows a message (and is saved) instead of closing the app. */
export default function CameraCounterSafe(p: Props) {
  return (
    <ErrorBoundary where="camera" fallback={(message) => (
      <Modal visible animationType="fade" onRequestClose={p.onExit}>
        <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24, justifyContent: 'center' }}>
          <Text style={type.display}>The camera hit a problem</Text>
          <Text style={[type.body, { marginTop: 10 }]}>It was stopped so the app keeps running. Please send a screenshot of this screen.</Text>
          <Text selectable style={[type.small, { marginTop: 12, fontFamily: 'monospace' }]}>{message}</Text>
          <View style={{ marginTop: 20, gap: 8 }}>
            {!p.record && <PrimaryButton label="Count by hand" onPress={p.onManual} />}
            <Button label="Close" onPress={p.onExit} />
          </View>
        </View>
      </Modal>
    )}><CameraCounter {...p} /></ErrorBoundary>
  );
}

function CameraCounter(p: Props) {
  useAwake(true);   // the phone is propped up: never dim while counting
  const { hasPermission, requestPermission } = useCameraPermission();
  const [cam, dispatch] = useReducer(camReduce, camStart);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [error, setError] = useState('');
  const [view, setView] = useState<Counter>(() => createCounter(p.exercise, p.target, p.startReps));
  const counter = useRef(view);
  const attempts = useRef(0);
  const [crashes, setCrashes] = useState(0);
  useEffect(() => { (async () => {
    try {
      const flag = await AsyncStorage.getItem(CRASH_FLAG);
      let n = Number(await AsyncStorage.getItem(CRASH_COUNT)) || 0;
      if (flag) { n += 1; await AsyncStorage.setItem(CRASH_COUNT, String(n)); await AsyncStorage.removeItem(CRASH_FLAG); }
      setCrashes(n);
    } catch { /* storage unavailable: no guard */ }
  })(); }, []);
  const on = cameraOn(cam);
  useEffect(() => { if (on) AsyncStorage.setItem(CRASH_FLAG, String(Date.now())).catch(() => {}); else AsyncStorage.removeItem(CRASH_FLAG).catch(() => {}); }, [on]);
  useEffect(() => () => { AsyncStorage.removeItem(CRASH_FLAG).catch(() => {}); }, []);
  // Crash notes: the camera session flag (cleared on a normal close) and the last saved error, shown before starting.
  useEffect(() => { cameraSession(on); setArea(on ? 'camera' : 'app'); }, [on]);
  useEffect(() => () => { cameraSession(false); setArea('app'); }, []);
  const [lastErr, setLastErr] = useState<LastError | null>(null);
  useEffect(() => { readLastError().then(setLastErr); }, []);

  const [cue, setCue] = useState('');
  const [talking, setTalking] = useState(false);
  const lastCueAt = useRef(0);
  const statusSince = useRef({ status: '', at: 0 });
  // Form lines: the latest frame, redrawn about 12 times a second.
  const [draw, setDraw] = useState<{ lm: Landmark[] | null; w: number; h: number }>({ lm: null, w: 0, h: 0 });
  const lastDrawAt = useRef(0);
  const voice: VoiceSettings | undefined = p.voice;
  // The coach talks only if the user switched voice on; the speech bubble always shows.
  const say = (text: string) => { setCue(text); if (voice?.enabled) { setTalking(true); if (!speak(text, voice, p.personality ?? 0, () => setTalking(false))) setTalking(false); } };
  useEffect(() => () => { stopSpeaking(); }, []);
  const onFrame = useCallback((lm: Landmark[] | null, w: number, h: number) => { try { onFrameUnsafe(lm, w, h); } catch (e) { saveError(e, 'camera frame'); } }, [p.onCount, voice?.enabled]);
  const onFrameUnsafe = (lm: Landmark[] | null, w: number, h: number) => {
    const r = step(counter.current, { t: Date.now(), lm, w, h });
    if (Date.now() - lastDrawAt.current > 80) { lastDrawAt.current = Date.now(); setDraw({ lm, w, h }); }
    if (r.counter.status !== statusSince.current.status) statusSince.current = { status: r.counter.status, at: Date.now() };
    const prev = counter.current; counter.current = r.counter;
    // Trace for tuning (visible only over USB with adb logcat): time, angle, smoothed, body line, phase, status, reps.
    if (lm) console.log(`FSREP ${p.exercise} ${Date.now() % 100000} v=${r.counter.ema?.toFixed(0)} line=${(r.counter.minLine ?? -1).toFixed?.(0)} ph=${r.counter.phase} st=${r.counter.status} pk=${r.counter.peakHit ? 1 : 0} reps=${r.counter.reps} top=${r.counter.top?.toFixed?.(0)}`);
    if (r.counted) { p.onCount(r.counter.reps); if (p.exercise !== 'plank' || r.counter.reps % 10 === 0) { say(p.exercise === 'plank' ? `${r.counter.reps} seconds. Keep it straight.` : repCue(r.counter.reps, p.target, p.personality ?? 0)); lastCueAt.current = Date.now(); } }
    // Position tips only when a problem lasts (2.5 s), and at most every 12 s: a brief flicker is not worth nagging about.
    else if ((r.counter.status === 'no_body' || r.counter.status === 'low_confidence' || r.counter.status === 'reposition') && Date.now() - statusSince.current.at > 2500 && Date.now() - lastCueAt.current > 12000) { say(positionCue(r.counter.status, p.personality ?? 0)); lastCueAt.current = Date.now(); }
    if (r.counter.status !== prev.status || r.counter.message !== prev.message || r.counter.reps !== prev.reps) setView(r.counter);
  };

  // Stable handlers for the camera (see PoseCamera): they always call the latest versions through a ref.
  const latest = useRef({ onFrame, say }); latest.current = { onFrame, say };
  const onFrameStable = useCallback((lm: Landmark[] | null, w: number, h: number) => latest.current.onFrame(lm, w, h), []);
  const onPoseError = useCallback((m: string) => { setError(m); dispatch({ t: 'pause' }); }, []);
  const onSilentStable = useCallback(() => latest.current.say(SILENT_CUE), []);

  // No camera in the background: pause the moment the app leaves the foreground.
  useEffect(() => { const s = AppState.addEventListener('change', (st) => { if (st !== 'active') dispatch({ t: 'background' }); }); return () => s.remove(); }, []);
  // A paused or restarted camera starts from a clean "get into position" state, but keeps the reps already counted.
  useEffect(() => { if (cam.state === 'active') { counter.current = createCounter(p.exercise, p.target, counter.current.reps); setView(counter.current); } }, [cam.state]);

  const start = async () => {
    if (hasPermission) return dispatch({ t: 'continue', hasPermission: true });
    dispatch({ t: 'continue', hasPermission: false });
    const granted = await requestPermission(); attempts.current++;
    dispatch({ t: 'permission', granted, canAskAgain: attempts.current < 2 });
  };
  const rec = p.record;
  const reached = rec ? rec.toBeat !== null && view.reps > rec.toBeat : view.reps >= p.target;
  const st = STATUS[view.status];

  return (
    <Modal visible animationType="slide" onRequestClose={p.onExit}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {cameraOn(cam) && <PoseCamera facing={facing} onFrame={onFrameStable} onError={onPoseError} onSilent={onSilentStable} />}
        {cameraOn(cam) && draw.lm && draw.w > 0 && <FormOverlay ex={p.exercise} lm={draw.lm} w={draw.w} h={draw.h} />}
        <SafeAreaView style={{ flex: 1 }}>
          {(cam.state === 'explain' || cam.state === 'asking' || cam.state === 'denied') && (
            <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: 40 }}>
              <Text style={type.display}>Camera counting</Text>
              <Text style={[type.caption, { marginTop: 4 }]}>{rec ? `${p.name} · record attempt` : `${p.name} · set ${p.set} of ${p.sets} · target ${p.target}`}</Text>
              {crashes > 0 && <Card style={{ marginTop: space.lg, borderColor: colors.warning + '88' }}><Text style={type.title}>{crashes >= CRASH_LIMIT ? 'Camera counting is off on this phone' : 'The camera closed the app last time'}</Text>
                <Text style={[type.caption, { marginTop: 6 }]}>{crashes >= CRASH_LIMIT ? 'It closed the app twice, so FITSMEN will not start it again here. Count by hand instead. You can still try once more if you like.' : 'FITSMEN now starts it in a safer mode. If it closes the app again, it will be turned off on this phone.'}</Text>
                {crashes >= CRASH_LIMIT && <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button size="sm" label="Try once more" onPress={() => { AsyncStorage.setItem(CRASH_COUNT, String(CRASH_LIMIT - 1)).catch(() => {}); setCrashes(CRASH_LIMIT - 1); }} /></View>}</Card>}
              <Card style={{ marginTop: space.lg }}><Text style={type.title}>Where to put your phone</Text><Text style={[type.body, { marginTop: 6 }]}>{PLACE[p.exercise]}</Text></Card>
              <Card style={{ marginTop: 10 }}><Text style={type.title}>Your privacy</Text>
                <Text style={[type.caption, { marginTop: 6 }]}>FITSMEN needs the camera to see your body movement. The video is analysed on your phone and is never saved or uploaded. The camera turns off when you pause, leave this screen or switch apps.</Text></Card>
              <Card style={{ marginTop: 10 }}><Text style={type.caption}>{rec ? 'Records are counted by the camera only, so everyone is compared fairly. Counting can miss reps in poor light or from a bad angle. Stop if you feel any pain.' : 'Counting is an estimate and can miss or miscount reps, especially in poor light or from a bad angle. Stop if you feel any pain, and you never have to reach the target. You can switch to manual counting at any time.'}</Text></Card>
              {lastErr && <Card style={{ marginTop: 10, borderColor: colors.warning ?? '#F59E0B' }}>
                <Text style={type.label}>Last time the camera crashed</Text>
                <Text style={[type.small, { marginTop: 4 }]}>{new Date(lastErr.at).toLocaleString()} · update {lastErr.update} · {lastErr.where}</Text>
                <Text selectable style={[type.small, { marginTop: 6, fontFamily: 'monospace' }]}>{lastErr.message}</Text>
                <Text style={[type.small, { marginTop: 6 }]}>Please send a screenshot of this so it can be fixed.</Text>
                <Button label="Clear this note" size="sm" variant="ghost" onPress={() => { clearLastError(); setLastErr(null); }} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
              </Card>}
              {cam.state === 'denied' && <Card style={{ marginTop: 10, borderColor: colors.warning + '88' }}><Text style={type.body}>Camera permission was not given, so the camera can't be used.</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>{cam.canAskAgain ? <Button size="sm" label="Ask again" onPress={start} /> : <Button size="sm" label="Open phone settings" onPress={() => Linking.openSettings()} />}</View></Card>}
              <View style={{ marginTop: space.lg, gap: 10 }}>
                {cam.state !== 'denied' && crashes < CRASH_LIMIT && <PrimaryButton label={cam.state === 'asking' ? 'Waiting for permission…' : 'Start camera'} onPress={cam.state === 'asking' ? undefined : start} />}
                {!rec && <Button size="sm" label="Use manual counting instead" onPress={() => { dispatch({ t: 'manual' }); p.onManual(); }} />}
              </View>
            </ScrollView>
          )}

          {(cam.state === 'active' || cam.state === 'paused') && (
            <View style={{ flex: 1, padding: space.md }}>
              {/* Top: what this set is, and small solid buttons. */}
              <View style={s.top}>
                <View style={s.tag}><Text style={s.tagText} numberOfLines={1}>{rec ? (rec.toBeat ? `Record · ${rec.toBeat} to beat` : 'Record attempt') : `Set ${p.set} of ${p.sets}`}</Text></View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {cam.state === 'active' && <Pressable onPress={() => setFacing(facing === 'front' ? 'back' : 'front')} style={s.icon} accessibilityRole="button" accessibilityLabel={facing === 'front' ? 'Use back camera' : 'Use front camera'}><Ionicons name="camera-reverse-outline" size={20} color="#FFFFFF" /></Pressable>}
                  {cam.state === 'active' && <Pressable onPress={() => dispatch({ t: 'pause' })} style={s.icon} accessibilityRole="button" accessibilityLabel="Pause"><Ionicons name="pause" size={20} color="#FFFFFF" /></Pressable>}
                  {!rec && <Pressable onPress={() => { dispatch({ t: 'manual' }); p.onManual(); }} style={s.icon} accessibilityRole="button" accessibilityLabel="Count by hand"><Ionicons name="hand-left-outline" size={20} color="#FFFFFF" /></Pressable>}
                  <Pressable onPress={() => { dispatch({ t: 'exit' }); p.onExit(); }} style={s.icon} accessibilityRole="button" accessibilityLabel="Exit camera"><Ionicons name="close" size={22} color="#FFFFFF" /></Pressable>
                </View>
              </View>
              <View style={{ flex: 1 }} />
              {cam.state === 'paused' ? (
                <Card><Text style={type.title}>Camera paused</Text><Text style={[type.caption, { marginVertical: 8 }]}>The camera is off. {rec ? `${view.reps} reps` : `${view.reps} of ${p.target} reps`} counted so far.{error ? ` ${error}` : ''}</Text>
                  <PrimaryButton label="Resume camera" onPress={() => { setError(''); dispatch({ t: 'resume' }); }} />
                  {!rec && <View style={{ marginTop: 10, flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Button size="sm" label="Switch to manual" onPress={() => { dispatch({ t: 'manual' }); p.onManual(); }} /></View>}</Card>
              ) : (<>
                {(rec ? view.reps > 0 : reached) && <View style={{ marginBottom: 10 }}><PrimaryButton label={rec ? `Save ${view.reps}${p.exercise === 'plank' ? ' seconds' : ''} as my record` : 'Finish set'} onPress={() => { dispatch({ t: 'exit' }); p.onFinish(); }} /></View>}
                {/* Bottom: just the count and the coach, solid so it is always readable. */}
                <View style={s.hud}>
                  <View>
                  <View style={s.countBox}>
                    <View style={[s.dot, { backgroundColor: view.status === 'tracking' || view.status === 'ready' || view.status === 'reached' ? '#3DDC84' : '#FFC857' }]} />
                    <Text style={s.count} accessibilityLabel={`${view.reps} ${p.exercise === 'plank' ? 'seconds' : 'reps'}`}>{view.reps}</Text>
                    <Text style={s.countOf}>{p.exercise === 'plank' ? 'sec' : rec ? 'reps' : `/ ${p.target}`}</Text>
                  </View>
                  {formScore(view) && <Text style={[s.form, { color: formScore(view)!.score >= 85 ? '#3DDC84' : formScore(view)!.score >= 70 ? '#FFFFFF' : '#FFC857' }]}>{`Form ${formScore(view)!.score}%`}</Text>}
                  </View>
                  <View style={s.coach}>
                    <CoachAvatar size={40} personality={p.personality ?? 0} speaking={talking} cheer={reached} />
                    <Text style={s.coachText} numberOfLines={3}>{view.status === 'tracking' || view.status === 'reached' ? (cue || view.message) : view.message}</Text>
                  </View>
                </View>
                <Text style={s.safety}>{rec ? 'Stop when your form breaks or anything hurts. A record is never worth an injury.' : "Stop if anything hurts. You don't have to hit the target."}</Text>
              </>)}
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tag: { flexShrink: 1, backgroundColor: 'rgba(14,14,20,0.88)', paddingHorizontal: 12, height: 36, borderRadius: 18, justifyContent: 'center' },
  tagText: { fontFamily: font.semibold, fontSize: 14, color: '#FFFFFF' },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(14,14,20,0.88)', alignItems: 'center', justifyContent: 'center' },
  hud: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(14,14,20,0.94)', borderRadius: 22, padding: 12 },
  countBox: { flexDirection: 'row', alignItems: 'baseline', gap: 4, paddingHorizontal: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 4, alignSelf: 'center' },
  count: { fontFamily: font.display, fontSize: 56, lineHeight: 62, color: '#FFFFFF', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  countOf: { fontFamily: font.semibold, fontSize: 16, color: 'rgba(255,255,255,0.7)' },
  form: { fontFamily: font.semibold, fontSize: 13, paddingHorizontal: 6, marginTop: -2 },
  safety: { fontFamily: font.medium, fontSize: 12, color: '#FFFFFF', textAlign: 'center', marginTop: 6, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 4 },
  coach: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  coachText: { flex: 1, fontFamily: font.medium, fontSize: 14.5, lineHeight: 19, color: '#FFFFFF' },
  coachRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  bubble: { flex: 1, backgroundColor: colors.surfaceHigh, borderRadius: 14, borderTopLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 8 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  panel: { backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: colors.borderStrong },
  big: { fontFamily: font.display, fontSize: 60, lineHeight: 66, letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
});

const TONE: Record<Tone, string> = { good: '#3DDC84', bad: '#FF4D4F', plain: '#FFFFFF' };
/** The form lines over the camera: green when your form is right, red when it is off, a dashed guide to match. */
function FormOverlay({ ex, lm, w, h }: { ex: ExId; lm: Landmark[]; w: number; h: number }) {
  let d: ReturnType<typeof formLines>;
  try { d = formLines(ex, lm, w, h); } catch { return null; }   // drawing must never take the camera down
  if (!d.lines.length) return null;
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={w} height={h}>
      {d.lines.map((l, i) => (
        <Line key={i} x1={l.a[0] * w} y1={l.a[1] * h} x2={l.b[0] * w} y2={l.b[1] * h} stroke={TONE[l.tone]} strokeOpacity={l.guide ? 0.7 : 0.95}
          strokeWidth={l.guide ? 3 : 7} strokeDasharray={l.guide ? '10 10' : undefined} strokeLinecap="round" />
      ))}
      {d.joints.map((j, i) => <Circle key={'j' + i} cx={j.p[0] * w} cy={j.p[1] * h} r={9} fill="#FFFFFF" stroke="#5B3DF5" strokeWidth={3} />)}
    </Svg>
  );
}
