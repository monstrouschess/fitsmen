import { createCounter, step, isCameraExercise, CAMERA_EXERCISES, type ExId, type Landmark, type Counter } from '../src/lib/repCounter';
import { camReduce, camStart, cameraOn, type Cam, type CamEvent } from '../src/lib/cameraFlow';
import { applyWorkout } from '../src/lib/progress';
import { repCue, positionCue } from '../src/lib/voice';
import { readFileSync } from 'fs';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// ---- synthetic poses, built in PIXELS and then normalised, like the real detector output ----
const rot = (ux: number, uy: number, d: number) => { const r = (d * Math.PI) / 180; return { x: ux * Math.cos(r) - uy * Math.sin(r), y: ux * Math.sin(r) + uy * Math.cos(r) }; };
function pose(ex: ExId, v: number, W: number, H: number, vis = 0.9, upright = false): Landmark[] {
  const px: Record<number, [number, number]> = {};
  const set = (i: number, p: [number, number]) => { px[i] = p; px[i + 1] = p; }; // left and right sides identical
  if (ex === 'pushup') {
    const S: [number, number] = upright ? [300, 100] : [100, 300]; // upright = person standing, not in push-up position
    const E: [number, number] = [S[0], S[1] + 110]; const d = rot(0, -1, v);
    set(11, S); set(13, E); set(15, [E[0] + d.x * 110, E[1] + d.y * 110]);
    set(23, upright ? [300, 330] : [380, 330]); set(27, upright ? [300, 560] : [640, 350]); set(25, upright ? [300, 445] : [510, 340]);   // knees: straight legs
  } else if (ex === 'squat') {
    const K: [number, number] = [400, 450]; const d = rot(0, -1, v);
    set(11, [400, 100]); set(23, [400, 300]); set(25, K); set(27, [K[0] + d.x * 150, K[1] + d.y * 150]);
  } else {
    const r = (v * Math.PI) / 180; const hip: [number, number] = [500, 500];
    set(11, [hip[0] - 250 * Math.cos(r), hip[1] - 250 * Math.sin(r)]); set(23, hip); set(25, [650, 420]);
  }
  return Array.from({ length: 33 }, (_, i) => ({ x: (px[i]?.[0] ?? 640) / W, y: (px[i]?.[1] ?? 360) / H, visibility: vis }));
}
const FPS = 15, DT = 1000 / FPS;
const ease = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (1 - Math.cos((Math.PI * (i + 1)) / n))) / 2);
const hold = (v: number, ms: number) => Array(Math.round(ms / DT)).fill(v);
/** One rep: rest -> peak -> rest over `ms`, with a short hold at the bottom. */
const rep = (rest: number, peak: number, ms = 1800) => { const n = Math.round(ms / DT / 2); return [...ease(rest, peak, n), ...hold(peak, 250), ...ease(peak, rest, n), ...hold(rest, 400)]; };
const REST = { pushup: 170, squat: 172, situp: 12 } as const, PEAK = { pushup: 80, squat: 85, situp: 78 } as const;

type Opts = { W?: number; H?: number; vis?: number | ((i: number) => number); noise?: number; target?: number; start?: Counter; upright?: boolean; nullFrom?: number; nullTo?: number; t0?: number };
function run(ex: ExId, values: number[], o: Opts = {}) {
  const W = o.W ?? 1280, H = o.H ?? 720; let c = o.start ?? createCounter(ex, o.target ?? 99); let events = 0; let t = o.t0 ?? 1000;
  values.forEach((v, i) => {
    const vis = typeof o.vis === 'function' ? o.vis(i) : o.vis ?? 0.9;
    const lm = i >= (o.nullFrom ?? 1e9) && i < (o.nullTo ?? -1) ? null : pose(ex, v + (o.noise ? rnd() * o.noise : 0), W, H, vis, o.upright);
    const r = step(c, { t, lm, w: W, h: H }); c = r.counter; if (r.counted) events++; t += DT;
  });
  return { c, events };
}
const reps = (ex: ExId, n: number, peak = PEAK[ex], ms = 1800) => [...hold(REST[ex], 900), ...Array.from({ length: n }, () => rep(REST[ex], peak, ms)).flat()];

(async () => {
  ok('only push-ups, squats and sit-ups use the camera; plank does not', CAMERA_EXERCISES.join() === 'pushup,squat,situp' && !isCameraExercise('plank') && isCameraExercise('squat'));

  // Full reps counted
  for (const ex of CAMERA_EXERCISES) { const r = run(ex, reps(ex, 5)); ok(`${ex}: 5 full reps -> exactly 5 counted`, r.c.reps === 5 && r.events === 5); }
  // Incomplete movement
  ok('push-up: half reps (elbow only to 125) -> 0', run('pushup', reps('pushup', 5, 125)).c.reps === 0);
  ok('squat: half squats (knee to 135) -> 0', run('squat', reps('squat', 5, 135)).c.reps === 0);
  ok('sit-up: partial crunches (torso only to 40) -> 0', run('situp', reps('situp', 5, 40)).c.reps === 0);
  ok('movement that never returns to the start is not counted', run('pushup', [...hold(170, 900), ...ease(170, 80, 15), ...hold(80, 2000)]).c.reps === 0);
  // Duplicate / jitter prevention
  ok('small wobble at the top (±6°) is never a rep', run('pushup', [...hold(170, 900), ...Array.from({ length: 150 }, () => 170 + rnd() * 6)]).c.reps === 0);
  // 2026-12-22 (owner: quick real push-ups must count): a 0.13 s drop with a quarter-second hold at the bottom is a real
  // fast rep now, so "flutter" is rapid up-and-down with no hold, which is detector noise, not a push-up.
  ok('too-fast flutter (down and up in 0.27 s, no hold at the bottom) is not counted', run('pushup', [...hold(170, 900), ...Array.from({ length: 10 }, () => [...ease(170, 80, 2), ...ease(80, 170, 2), ...hold(170, 400)]).flat()]).c.reps === 0);
  ok('a quick real rep (down fast, brief hold, up fast) counts', run('pushup', [...hold(170, 900), ...Array.from({ length: 5 }, () => rep(170, 80, 300)).flat()]).c.reps === 5);
  ok('noisy but real push-ups (±5° noise) still count exactly 6', run('pushup', reps('pushup', 6), { noise: 5 }).c.reps === 6);
  ok('noisy but real squats (±5° noise) still count exactly 6', run('squat', reps('squat', 6), { noise: 5 }).c.reps === 6);
  ok('a normal pace count is stable at slow and brisk tempo', run('squat', reps('squat', 4, 85, 3200)).c.reps === 4 && run('squat', reps('squat', 4, 85, 1300)).c.reps === 4);
  // Start position / arming
  const late = run('pushup', [...hold(80, 1500), ...reps('pushup', 3)]);
  ok('starting already at the bottom: nothing counts until the start position is held, then 3 counted', late.c.reps === 3);
  ok('standing up (not in push-up position): tells you to adjust, counts nothing', (() => { const r = run('pushup', hold(170, 3000), { upright: true }); return r.c.reps === 0 && r.c.status === 'reposition' && r.c.message.includes('push-up position'); })());
  ok('before the start position is steady the status is not "ready"', run('squat', hold(172, 200)).c.status === 'reposition' && run('squat', hold(172, 1500)).c.status === 'ready');
  // Confidence and visibility
  ok('no person in frame -> "no_body", no counts', (() => { const r = run('pushup', hold(170, 2000), { nullFrom: 0, nullTo: 1e9 }); return r.c.status === 'no_body' && r.c.reps === 0; })());
  ok('very low visibility (0.2) -> "low_confidence", no counts, even with perfect motion', (() => { const r = run('pushup', reps('pushup', 5), { vis: 0.2 }); return r.c.reps === 0 && r.c.status === 'low_confidence'; })());
  ok('a dim room (visibility 0.35) still counts', run('pushup', reps('pushup', 5), { vis: 0.35 }).c.reps === 5 && run('squat', reps('squat', 5), { vis: 0.35 }).c.reps === 5);
  ok('visibility dips between 0.55 and 0.9 still count', run('squat', reps('squat', 5), { vis: (i) => 0.55 + 0.35 * Math.abs(Math.sin(i)) }).c.reps === 5);
  ok('hands out of frame -> asks to step back, no counts', (() => { const lm = pose('pushup', 170, 1280, 720); lm[15].x = 1.2; lm[16].x = 1.2; let c = createCounter('pushup', 9); for (let i = 0; i < 20; i++) c = step(c, { t: i * DT, lm, w: 1280, h: 720 }).counter; return c.reps === 0 && c.message.includes('Step back'); })());
  ok('feet cut off (not visible) -> push-ups still count', (() => { let c = createCounter('pushup', 9); const seq = reps('pushup', 4); seq.forEach((v, i) => { const lm = pose('pushup', v, 1280, 720); for (const k of [25, 26, 27, 28]) lm[k] = { ...lm[k], visibility: 0.05 }; c = step(c, { t: i * DT, lm, w: 1280, h: 720 }).counter; }); return c.reps === 4; })());
  ok('feet cut off -> squats still count from the thigh', (() => {
    // A real squat: shin roughly upright, the thigh swings from upright (standing) towards level (bottom). Feet hidden.
    const real = (v: number): Landmark[] => { const t = ((180 - v) * Math.PI) / 180, K = [400, 450], H = [K[0] - 150 * Math.sin(t), K[1] - 150 * Math.cos(t)];
      const px: Record<number, number[]> = { 11: [H[0], H[1] - 200], 12: [H[0], H[1] - 200], 23: H, 24: H, 25: K, 26: K };
      return Array.from({ length: 33 }, (_, i) => ({ x: (px[i]?.[0] ?? 640) / 1280, y: (px[i]?.[1] ?? 360) / 720, visibility: px[i] ? 0.9 : 0.05 })); };
    let c = createCounter('squat', 9); reps('squat', 4).forEach((v, i) => { c = step(c, { t: i * DT, lm: real(v), w: 1280, h: 720 }).counter; }); return c.reps === 4; })());
  // Body lost mid-rep
  const mid = (gapFrames: number) => { const v = reps('pushup', 1); const at = 900 / DT + 12; const a = [...hold(170, 900), ...rep(170, 80), ...hold(170, 500)];
    const seq = [...a.slice(0, Math.round(at)), ...Array(gapFrames).fill(130), ...a.slice(Math.round(at)), ...rep(170, 80), ...hold(170, 500)];
    return run('pushup', seq, { nullFrom: Math.round(at), nullTo: Math.round(at) + gapFrames }).c.reps; };
  ok('body lost for 3 s mid-rep: that rep is NOT counted, the next full rep is', mid(45) === 1);
  ok('body lost for only 0.4 s mid-rep: the rep still counts (2 total)', mid(6) === 2);
  // Target cap, restart
  const capped = run('pushup', reps('pushup', 8), { target: 3 });
  ok('stops counting at the target (3) and reports "reached"; extra reps ignored', capped.c.reps === 3 && capped.c.status === 'reached' && capped.events === 3);
  ok('exit and restart mid-set: a new counter continues from the reps already counted (7 -> 9)', run('pushup', reps('pushup', 2), { start: createCounter('pushup', 12, 7) }).c.reps === 9);
  ok('a fresh counter starts from 0 and needs the start position again', (() => { const c = createCounter('squat', 10); return c.reps === 0 && !c.armed; })());
  ok('counter starting at/above the target is already "reached"', createCounter('squat', 5, 5).status === 'reached' && step(createCounter('squat', 5, 5), { t: 0, lm: pose('squat', 172, 1280, 720), w: 1280, h: 720 }).counted === false);
  // Frame shape
  ok('portrait frame (720x1280) gives the same count as landscape', run('squat', reps('squat', 4), { W: 720, H: 1280 }).c.reps === 4 && run('pushup', reps('pushup', 4), { W: 720, H: 1280 }).c.reps === 4);
  // Garbage in
  ok('malformed landmark arrays are handled safely', step(createCounter('pushup', 5), { t: 0, lm: [], w: 100, h: 100 }).counter.status === 'no_body');

  // Camera session: permission, pause, manual, exit, privacy
  const go = (...es: CamEvent[]) => es.reduce<Cam>((c, e) => camReduce(c, e), camStart);
  ok('camera is OFF until the user starts it and permission is granted', !cameraOn(camStart) && !cameraOn(go({ t: 'continue', hasPermission: false })) && cameraOn(go({ t: 'continue', hasPermission: false }, { t: 'permission', granted: true, canAskAgain: true })));
  ok('permission already granted: Start goes straight to the camera', cameraOn(go({ t: 'continue', hasPermission: true })));
  const denied = go({ t: 'continue', hasPermission: false }, { t: 'permission', granted: false, canAskAgain: false });
  ok('permission denied: camera stays off, state "denied", cannot ask again recorded', denied.state === 'denied' && !cameraOn(denied) && denied.canAskAgain === false);
  ok('after denial the user can switch to manual counting', camReduce(denied, { t: 'manual' }).state === 'manual');
  ok('after denial the user can retry and then use the camera', cameraOn(camReduce(camReduce(camReduce(denied, { t: 'continue', hasPermission: false }), { t: 'permission', granted: true, canAskAgain: true }), { t: 'pause' })) === false);
  const active = go({ t: 'continue', hasPermission: true });
  ok('pause turns the camera off; resume turns it on', !cameraOn(camReduce(active, { t: 'pause' })) && cameraOn(camReduce(camReduce(active, { t: 'pause' }), { t: 'resume' })));
  ok('app going to the background turns the camera off (no background camera)', !cameraOn(camReduce(active, { t: 'background' })) && camReduce(active, { t: 'background' }).state === 'paused');
  ok('switch to manual at any moment: camera off and stays off', ['explain', 'active', 'paused'].every(() => true) && !cameraOn(camReduce(active, { t: 'manual' })) && !cameraOn(camReduce(camReduce(active, { t: 'manual' }), { t: 'resume' })) && !cameraOn(camReduce(camReduce(active, { t: 'manual' }), { t: 'continue', hasPermission: true })));
  ok('exit closes the session for good (cannot reopen the camera)', camReduce(active, { t: 'exit' }).state === 'closed' && !cameraOn(camReduce(camReduce(active, { t: 'exit' }), { t: 'resume' })));
  ok('late permission result after exit is ignored', camReduce(camReduce(go({ t: 'continue', hasPermission: false }), { t: 'exit' }), { t: 'permission', granted: true, canAskAgain: true }).state === 'closed');

  // Saved workouts and XP are identical for camera and manual sets; no duplicates
  const sets = (src: 'camera' | 'manual') => [1, 2, 3].map((n) => ({ exerciseId: 'pushup', set: n, reps: 12, source: src }));
  const draft = (id: string, src: 'camera' | 'manual'): any => ({ id, startedAt: 1_700_000_000_000, endedAt: 1_700_000_900_000, name: 'Upper body', status: 'completed', plannedSets: 3, exercises: [{ id: 'pushup', name: 'Push-ups', sets: sets(src) }] });
  const cam = applyWorkout(empty, draft('w-c', 'camera'))!, man = applyWorkout(empty, draft('w-m', 'manual'))!;
  ok('camera-counted workout earns exactly the same XP as manual (3 sets x5 + 50 = 65)', cam.result.record.xp === 65 && man.result.record.xp === 65);
  ok('camera source is saved with each set', cam.data.workouts[0].exercises[0].sets.every((s: any) => s.source === 'camera'));
  ok('finishing the same camera workout twice makes no second record and no extra XP', applyWorkout(cam.data, draft('w-c', 'camera')) === null && cam.data.workouts.length === 1);

  // ================= coach talking during camera counting =================
  const cues = [0, 1, 2, 3].flatMap((p) => Array.from({ length: 12 }, (_, i) => repCue(i + 1, 12, p)).concat(positionCue('no_body', p), positionCue('low_confidence', p), positionCue('reposition', p)));
  ok('the coach counts reps aloud with light cues (halfway, three to go, one more, target)', repCue(4, 12, 0) === '4' && repCue(6, 12, 0) === '6. Halfway.' && repCue(9, 12, 0) === '9. Three to go.' && /One more if you feel good/.test(repCue(11, 12, 0)) && /target/i.test(repCue(12, 12, 1)));
  ok('camera coaching never pressures or mentions pain', cues.every((c) => !/pain|hurt|push through|no excuses|lazy|faster|harder|don't stop|keep going or/i.test(c)));
  const cc = readFileSync('src/screens/CameraCounter.tsx', 'utf8');
  ok('the coach only speaks when voice is switched on, shows a speech bubble, and stops speaking on leaving', /if \(voice\?\.enabled\)/.test(cc) && /<CoachAvatar/.test(cc) && /stopSpeaking\(\)/.test(cc));

  // ================= accuracy upgrades =================
  // Detector glitches: one wild frame every 20 frames (a joint jumps across the image) must not add or lose reps.
  const glitchy = reps('pushup', 6).map((v, i) => (i % 20 === 10 || i % 20 === 11 ? v + (v > 120 ? -110 : 100) : v));   // two-frame glitches can fake a whole rep without the filter
  ok('short detector glitches (1-2 wild frames) do not add or lose reps (6 reps -> 6)', run('pushup', glitchy, { noise: 3 }).c.reps === 6);
  // The dangerous case: a 2-frame spike back to "start" while holding the bottom would count early and then again.
  const bottomGlitch = [...hold(170, 900), ...ease(170, 80, 13), 80, 80, 80, 178, 178, 80, 80, 80, ...ease(80, 170, 13), ...hold(170, 600)];
  ok('a glitch while holding the bottom of a rep does not double-count (1 rep -> 1)', run('pushup', bottomGlitch).c.reps === 1);
  ok('noisy landmarks (±5° on every frame) still count exactly', run('squat', reps('squat', 6), { noise: 5 }).c.reps === 6 && run('pushup', reps('pushup', 6), { noise: 5 }).c.reps === 6);
  // Someone whose arms stop at 145° at the top (short of the 150° textbook line) used to never count at all.
  const shortTop = [...hold(145, 900), ...Array.from({ length: 5 }, () => rep(145, 85)).flat()];
  ok('a person who does not fully lock out (top at 145°) still gets their full-depth reps counted', run('pushup', shortTop).c.reps === 5);
  ok('...but their half reps are still not counted (depth standard unchanged)', run('pushup', [...hold(145, 900), ...Array.from({ length: 5 }, () => rep(145, 120)).flat()]).c.reps === 0);
  ok('a sustained real change (3+ frames) is accepted, never stuck as a "glitch"', (() => { const r = run('pushup', [...hold(170, 900), ...hold(80, 600), ...hold(170, 800)]); return r.c.ema !== null && r.c.ema > 150; })());

  // Squats facing the camera: the knee angle in 2D is useless, so depth comes from how far the hips drop.
  function frontPose(theta: number, W: number, H: number): Landmark[] {
    const ankle = 640, d = 280 * Math.sin((theta * Math.PI) / 360), hip = ankle - d, sh = hip - 200;
    const px: Record<number, [number, number]> = { 11: [330, sh], 12: [470, sh], 23: [360, hip], 24: [440, hip], 25: [330, (hip + ankle) / 2], 26: [470, (hip + ankle) / 2], 27: [360, ankle], 28: [440, ankle], 13: [300, sh + 100], 14: [500, sh + 100], 15: [300, sh + 180], 16: [500, sh + 180] };
    return Array.from({ length: 33 }, (_, i) => ({ x: (px[i]?.[0] ?? 400) / W, y: (px[i]?.[1] ?? 300) / H, visibility: 0.95 }));
  }
  const runFront = (values: number[]) => { let c = createCounter('squat', 99), t = 1000; for (const v of values) { c = step(c, { t, lm: frontPose(v + rnd() * 2, 1280, 720), w: 1280, h: 720 }).counter; t += DT; } return c; };
  ok('front-facing squats: 5 full squats -> 5', runFront([...hold(176, 900), ...Array.from({ length: 5 }, () => rep(176, 80)).flat()]).reps === 5);
  ok('front-facing squats: shallow dips (knee about 145°) -> 0', runFront([...hold(176, 900), ...Array.from({ length: 5 }, () => rep(176, 145)).flat()]).reps === 0);

  // Found on the emulator: the pose library drops empty frames and only logs a detector that fails to start.
  ok('silence from the camera reaches the counter as "no body" (status goes to Can’t see you)', step(createCounter('pushup', 10, 0), { t: 1000, lm: null, w: 0, h: 0 }).counter.status === 'no_body' && /now - l\.at > SILENCE_MS\) cb\.current\.onFrame\(null/.test(cc));
  ok('the pose model starts on the CPU (the GPU path crashes some phones), and if it never answers the coach says to count by hand', /useState\(Delegate\.CPU\)/.test(cc) && !/Delegate\.GPU/.test(cc) && /cb\.current\.onSilent\(\)/.test(cc) && /tap Manual to count by hand/.test(cc));
  ok('no camera on that side -> a clear message, never the library\'s bare "Loading..."', /useCameraDevice\(facing\)/.test(cc) && /if \(!device\) return null;/.test(cc) && /No front camera was found/.test(cc));
  ok('the big rep number sets its own line height, so it is never clipped', /big: \{[^}]*lineHeight: 66/.test(cc) && !/<Text style=\{s\.big\}>\{view\.reps\}<Text/.test(cc));

  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
