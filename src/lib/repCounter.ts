// Pure rep-counting engine: pose landmarks in, reps out. No camera or React Native code, so it is fully unit-testable.
// Landmarks follow MediaPipe's 33-point pose model (x, y normalised 0..1 across the frame, visibility 0..1).
export type Landmark = { x: number; y: number; z?: number; visibility?: number };
export type ExId = 'pushup' | 'squat' | 'situp' | 'plank';
export type Status = 'no_body' | 'low_confidence' | 'reposition' | 'ready' | 'tracking' | 'reached';
export const CAMERA_EXERCISES: ExId[] = ['pushup', 'squat', 'situp'];   // counted in workouts (plank is timed there by the hold timer)
export const isCameraExercise = (id: string): id is ExId => (CAMERA_EXERCISES as string[]).includes(id);
/** Which camera counter an exercise uses, also for your own exercises by name: parallette, standard, diamond and decline
 *  push-ups count as push-ups (same elbow movement, same straight body). Variants that move differently are left out,
 *  because the camera would miscount them: pike, handstand, wall, incline, knee, clap, archer and one-arm push-ups. */
export function cameraKind(id: string, name?: string): ExId | null {
  if (isCameraExercise(id)) return id;
  const n = ` ${(name ?? id.replace(/^custom:/, '')).toLowerCase()} `;
  if (/push[\s-]?ups?|press[\s-]?ups?/.test(n) && !/pike|handstand|wall|incline|knee|clap|archer|one[\s-]?arm|hindu|plyo/.test(n)) return 'pushup';
  if (/\bsquats?\b/.test(n) && !/jump|pistol|split|bulgarian|cossack|sissy|wall|hold|goblet|pulse/.test(n)) return 'squat';
  if (/sit[\s-]?ups?/.test(n) && !/v[\s-]?sit|decline/.test(n)) return 'situp';
  return null;
}

const VIS = 0.5;            // a landmark must be at least this visible to be used
const ARM_FRAMES = 5;       // frames in the start position before counting is armed
const GAP_CANCEL_MS = 1500; // body lost for this long mid-rep: that rep is abandoned, never counted
const ALPHA = 0.5;          // smoothing of the measured angle
const GLITCH_DEG = 70;      // a single-frame jump bigger than this is a detector glitch, not a movement
const ARM_SPREAD = 8;       // the start position must be steady (within this many degrees) to arm
const REST_SLACK = 20;      // how far below the textbook start angle someone's own lockout may be
// rest = start position value, peak = the value that must be reached for a full rep.
const CFG = {
  pushup: { rest: 150, peak: 105, minCycleMs: 700, minGapMs: 500 },  // elbow angle (degrees)
  squat: { rest: 160, peak: 110, minCycleMs: 700, minGapMs: 500 },   // knee angle (degrees)
  situp: { rest: 30, peak: 60, minCycleMs: 800, minGapMs: 600 },     // torso angle above the floor (degrees)
  plank: { rest: 0, peak: 0, minCycleMs: 0, minGapMs: 0 },           // not used: a plank is timed, see stepPlank
} as const;
const IDX = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };
const NEED: Record<ExId, [keyof typeof IDX, keyof typeof IDX][]> = {
  pushup: [['lShoulder', 'rShoulder'], ['lElbow', 'rElbow'], ['lWrist', 'rWrist'], ['lHip', 'rHip'], ['lAnkle', 'rAnkle'], ['lKnee', 'rKnee']],
  squat: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee'], ['lAnkle', 'rAnkle']],
  situp: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee']],
  plank: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lAnkle', 'rAnkle']],
};
type P = { x: number; y: number; v: number; ox: number; oy: number };
const deg = (r: number) => (r * 180) / Math.PI;
export const angle = (a: P, b: P, c: P) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  return m === 0 ? 0 : deg(Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / m))));
};

type Meas = { visible: boolean; none?: boolean; problem?: string; value?: number; restOk?: boolean; restProblem?: string; hipAnkle?: number; line?: number; lineProblem?: string };
/** Push-ups: shoulders, hips and heels in one line, legs straight. Below this the body is sagging, piking or kneeling. */
export const PUSHUP_MIN_LINE = 150;
/** A rep whose body line dipped below this at any point is not counted (a little lower than the start check, for noise). */
export const PUSHUP_COUNT_LINE = 145;
/** Reads one frame. Uses the body side the camera sees best. Angles are computed in pixels so frame shape does not distort them. */
export function measure(ex: ExId, lm: Landmark[] | null, w: number, h: number): Meas {
  if (!lm || lm.length < 29) return { visible: false, none: true };
  const sides = (['l', 'r'] as const).map((s) => NEED[ex].map(([l, r]) => {
    const q = lm[IDX[(s === 'l' ? l : r)]];
    return { x: q.x * w, y: q.y * h, v: q.visibility ?? 0, ox: q.x, oy: q.y } as P;
  }));
  const score = sides.map((pts) => pts.reduce((a, p) => a + p.v, 0) / pts.length);
  const pts = score[0] >= score[1] ? sides[0] : sides[1];
  const both = sides.every((sd) => sd.every((p) => p.v >= VIS));
  const meanVis = Math.max(...score);
  if (meanVis < 0.15) return { visible: false, none: true };
  if (pts.some((p) => p.v < VIS)) return { visible: false };
  if (pts.some((p) => p.ox < -0.03 || p.ox > 1.03 || p.oy < -0.03 || p.oy > 1.03)) return { visible: true, problem: 'Step back so your whole body is in the frame.' };
  const sh = pts[0], hip = pts[ex === 'pushup' ? 3 : 1]; // shoulder and hip, whichever order this exercise lists them
  if (Math.hypot(sh.x - hip.x, sh.y - hip.y) < 0.07 * Math.min(w, h)) return { visible: true, problem: 'Move a little closer to the camera.' };
  // When both sides are clearly visible, average them: it halves the jitter of a single joint.
  const avg = (fn: (p: P[]) => number) => (both ? (fn(sides[0]) + fn(sides[1])) / 2 : fn(pts));
  if (ex === 'pushup') {
    const [s, , , hp, an, kn] = pts;
    const slope = deg(Math.atan2(Math.abs(an.y - s.y), Math.abs(an.x - s.x)));
    // Body line: shoulder-hip-heel and hip-knee-heel. Both must be close to straight.
    const hipLine = avg((q) => angle(q[0], q[3], q[4]));
    const legLine = avg((q) => angle(q[3], q[5], q[4]));
    const line = Math.min(hipLine, legLine);
    // Which way the hips are off: below the shoulder-heel line (sagging) or above it (piking). Image y grows downwards.
    const lineY = s.y + ((an.y - s.y) * (hp.x - s.x)) / ((an.x - s.x) || 1e-6);
    const lineProblem = legLine < PUSHUP_MIN_LINE && legLine <= hipLine ? 'Straighten your legs: knees off the floor.'
      : hp.y > lineY ? 'Lift your hips: keep a straight line from shoulders to heels.' : 'Lower your hips: keep a straight line from shoulders to heels.';
    const flat = slope <= 40;
    const ok = flat && line >= PUSHUP_MIN_LINE;
    return { visible: true, value: avg((q) => angle(q[0], q[1], q[2])), line, lineProblem, restOk: ok, restProblem: !flat ? 'Get into push-up position, side-on to the camera.' : ok ? undefined : lineProblem };
  }
  if (ex === 'squat') {
    const [s, hp] = pts;
    const lean = deg(Math.atan2(Math.abs(hp.x - s.x), Math.abs(hp.y - s.y)));
    const ok = lean <= 35;
    // Facing the camera, the knee bends towards the lens and its 2D angle is meaningless. Detect that view by the
    // shoulder width compared with the torso, and measure how far the hips drop towards the ankles instead.
    const [ls, rs] = [sides[0][0], sides[1][0]];
    const torso = Math.hypot(s.x - hp.x, s.y - hp.y);
    const frontal = both && Math.abs(ls.x - rs.x) > 0.55 * torso;
    if (frontal) {
      const hipAnkle = (Math.abs(sides[0][3].y - sides[0][1].y) + Math.abs(sides[1][3].y - sides[1][1].y)) / 2;
      return { visible: true, hipAnkle, restOk: ok, restProblem: ok ? undefined : 'Stand tall with your whole body in view.' };
    }
    return { visible: true, value: avg((q) => angle(q[1], q[2], q[3])), restOk: ok, restProblem: ok ? undefined : 'Stand tall with your whole body in view.' };
  }
  if (ex === 'plank') {
    // Plank: shoulders, hips and ankles in one line, with the body roughly level with the floor.
    const [s, hp, an] = pts;
    const slope = deg(Math.atan2(Math.abs(an.y - s.y), Math.abs(an.x - s.x)));
    const line = avg((q) => angle(q[0], q[1], q[2]));
    const ok = slope <= PLANK_MAX_SLOPE && line >= PLANK_MIN_LINE;
    return { visible: true, value: line, restOk: ok, restProblem: slope > PLANK_MAX_SLOPE ? 'Get into plank position, side-on to the camera.' : 'Straighten your body: hips in line with shoulders and ankles.' };
  }
  const [s, hp] = pts; // situp: how far the torso is raised above the floor line
  return { visible: true, value: deg(Math.atan2(hp.y - s.y, Math.abs(hp.x - s.x) || 1e-6)), restOk: true, restProblem: 'Lie on your back, side-on to the camera, knees bent.' };
}

export type Counter = {
  ex: ExId; target: number; reps: number; armed: boolean; phase: 'rest' | 'out'; peakHit: boolean; peakFrames: number; restFrames: number;
  ema: number | null; leftRestAt: number; lastCountAt: number; lastValidAt: number; status: Status; message: string;
  /** The person's own start position (learned while arming); lets someone who does not fully lock out still count. */
  top: number | null; armWindow: number[]; glitches: number;
  /** Front-facing squats: standing hip-to-ankle distance, the reference for depth. */
  depthRef: number | null;
  /** Plank: time held in position, and when the body left it. */
  holdMs?: number; outSince?: number | null;
  /** Form: the deepest point of the rep in progress, and a 0-100 score per counted rep. */
  repExtreme?: number | null; repScores?: number[]; shallow?: number; fast?: number;
  /** Push-ups: the lowest body-line angle during the rep in progress, and reps not counted because the body broke the line. */
  minLine?: number | null; broken?: number;
};
export const createCounter = (ex: ExId, target: number, startReps = 0): Counter => ({
  ex, target, reps: startReps, armed: false, phase: 'rest', peakHit: false, peakFrames: 0, restFrames: 0, ema: null,
  leftRestAt: 0, lastCountAt: -1e9, lastValidAt: 0, status: startReps >= target ? 'reached' : 'reposition', message: 'Get into the starting position.',
  top: null, armWindow: [], glitches: 0, depthRef: null,
});
const HINT: Record<ExId, string> = { pushup: 'Lower your chest a little more.', squat: 'Go a little lower.', situp: 'Sit up a little higher.', plank: 'Keep your body straight.' };

/* ---------------- Plank: a hold timer that only runs while the body is in a straight plank ---------------- */
export const PLANK_MIN_LINE = 150;   // shoulder-hip-ankle angle: lower means hips sagging or piked
export const PLANK_MAX_SLOPE = 40;   // body angle from the floor
export const PLANK_BREAK_MS = 2000;  // out of position (or out of view) this long ends the hold
const PLANK_MAX_DT = 500;            // never add more than this per frame, so a stalled camera cannot add time
function stepPlank(c: Counter, f: { t: number; lm: Landmark[] | null; w: number; h: number }): { counter: Counter; counted: boolean } {
  if (c.status === 'reached') return { counter: c, counted: false };   // the hold is over
  const m = measure('plank', f.lm, f.w, f.h);
  const ok = m.visible && !m.problem && m.restOk === true;
  if (!c.armed) {
    if (!ok) return { counter: { ...c, restFrames: 0, status: !m.visible ? (m.none ? 'no_body' : 'low_confidence') : 'reposition', message: !m.visible ? 'I cannot see you. Get side-on to the camera with your whole body in view.' : m.problem ?? m.restProblem ?? 'Get into plank position.' }, counted: false };
    const frames = c.restFrames + 1;
    if (frames < ARM_FRAMES) return { counter: { ...c, restFrames: frames, status: 'reposition', message: 'Hold still for a moment…' }, counted: false };
    return { counter: { ...c, armed: true, restFrames: frames, lastValidAt: f.t, leftRestAt: f.t, holdMs: c.holdMs ?? 0, outSince: null, status: 'tracking', message: 'Holding. Keep your body straight.' }, counted: false };
  }
  if (ok) {
    const dt = Math.max(0, Math.min(PLANK_MAX_DT, f.t - c.lastValidAt));
    const holdMs = (c.holdMs ?? 0) + dt; const reps = Math.floor(holdMs / 1000);
    return { counter: { ...c, holdMs, reps, lastValidAt: f.t, outSince: null, status: 'tracking', message: 'Holding. Keep your body straight.' }, counted: reps > c.reps };
  }
  const outSince = c.outSince ?? f.t;
  if (f.t - outSince >= PLANK_BREAK_MS) return { counter: { ...c, outSince, status: 'reached', message: `Hold over. You held ${c.reps} seconds.` }, counted: false };
  return { counter: { ...c, outSince, lastValidAt: f.t, status: 'reposition', message: m.visible ? 'Straighten up to keep the clock running.' : 'Stay in view to keep the clock running.' }, counted: false };
}

export function step(c: Counter, f: { t: number; lm: Landmark[] | null; w: number; h: number }): { counter: Counter; counted: boolean } {
  if (c.ex === 'plank') return stepPlank(c, f);
  if (c.reps >= c.target) return { counter: { ...c, status: 'reached', message: 'Target reached. You can finish the set.' }, counted: false }; // never counts past the target
  const cfg = CFG[c.ex];
  const m = measure(c.ex, f.lm, f.w, f.h);
  if (!m.visible) {
    let n: Counter = { ...c, status: m.none ? 'no_body' : 'low_confidence', message: m.none ? 'I cannot see you. Step into view, side-on to the camera.' : 'I cannot see your body clearly. Check the lighting and that nothing blocks the view.', restFrames: 0 };
    if (c.phase === 'out' && f.t - c.lastValidAt > GAP_CANCEL_MS) n = { ...n, phase: 'rest', armed: false, peakHit: false, peakFrames: 0, ema: null }; // abandon the rep in progress
    return { counter: n, counted: false };
  }
  if (m.problem) return { counter: { ...c, status: 'reposition', message: m.problem, restFrames: 0 }, counted: false };
  // Front-facing squat: turn the hip drop into an equivalent knee angle (thigh = shin: d = 2L sin(angle / 2)).
  let depthRef = c.depthRef;
  let value = m.value;
  if (m.hipAnkle !== undefined) {
    depthRef = Math.max(depthRef ?? 0, m.hipAnkle);
    value = deg(2 * Math.asin(Math.max(0, Math.min(1, m.hipAnkle / depthRef))));
  }
  // One impossible jump is a detector glitch: skip the frame. Three in a row means it is real.
  if (c.ema != null && Math.abs(value! - c.ema) > GLITCH_DEG && c.glitches < 2) return { counter: { ...c, glitches: c.glitches + 1, depthRef }, counted: false };
  const ema = c.ema == null || c.glitches >= 2 && Math.abs(value! - c.ema) > GLITCH_DEG ? value! : ALPHA * value! + (1 - ALPHA) * c.ema;
  const down = cfg.peak < cfg.rest; // true for push-up and squat (small angle = deep)
  // Start position: the textbook angle, or the person's own steady lockout if it is a little short of it.
  const restLine = c.top == null ? cfg.rest : down ? Math.max(cfg.rest - REST_SLACK, Math.min(cfg.rest, c.top - 8)) : Math.min(cfg.rest + REST_SLACK, Math.max(cfg.rest, c.top + 8));
  const atRest = down ? ema >= restLine : ema <= restLine;
  const atPeak = down ? ema <= cfg.peak : ema >= cfg.peak;
  const leaving = down ? ema < restLine - 10 : ema > restLine + 10;
  let n: Counter = { ...c, ema, lastValidAt: f.t, glitches: 0, depthRef };

  if (!c.armed) {
    // Arm on a steady start position: the textbook angle, or up to REST_SLACK short of it if held steady.
    const near = down ? ema >= cfg.rest - REST_SLACK : ema <= cfg.rest + REST_SLACK;
    const win = near && m.restOk ? [...c.armWindow, ema].slice(-ARM_FRAMES) : [];
    const steady = win.length >= ARM_FRAMES && Math.max(...win) - Math.min(...win) <= ARM_SPREAD;
    const ok = (atRest || steady) && m.restOk;
    n.armWindow = win;
    n.restFrames = ok ? c.restFrames + 1 : 0;
    if (n.restFrames >= ARM_FRAMES) {
      const top = win.length ? win.reduce((a, b) => a + b, 0) / win.length : ema;
      return { counter: { ...n, armed: true, phase: 'rest', top, status: 'ready', message: 'Ready. Start your reps whenever you like.' }, counted: false };
    }
    return { counter: { ...n, status: 'reposition', message: ok ? 'Hold still for a moment…' : atRest ? m.restProblem ?? 'Adjust your position.' : (m.restProblem ?? 'Move into the starting position.') }, counted: false };
  }
  let counted = false;
  if (c.phase === 'rest') {
    if (!leaving && c.top != null) n.top = down ? Math.max(c.top * 0.9 + ema * 0.1, Math.min(c.top, ema) ) : Math.min(c.top * 0.9 + ema * 0.1, Math.max(c.top, ema));
    if (leaving) n = { ...n, phase: 'out', leftRestAt: f.t, peakHit: false, peakFrames: 0, repExtreme: ema, minLine: m.line ?? null };
    else return { counter: { ...n, status: 'ready', message: 'Ready.' }, counted: false };
  } else {
    n.repExtreme = c.repExtreme == null ? ema : down ? Math.min(c.repExtreme, ema) : Math.max(c.repExtreme, ema);
    if (m.line !== undefined) n.minLine = c.minLine == null ? m.line : Math.min(c.minLine, m.line);
    if (atPeak) { n.peakFrames = c.peakFrames + 1; if (n.peakFrames >= 2) n.peakHit = true; }
    if (atRest) {
      const lineBroken = c.ex === 'pushup' && n.minLine != null && n.minLine < PUSHUP_COUNT_LINE;
      if (c.peakHit && lineBroken) {
        n = { ...n, phase: 'rest', peakHit: false, peakFrames: 0, minLine: null, broken: (c.broken ?? 0) + 1 };
        return { counter: { ...n, status: 'reposition', message: `That one did not count. ${m.lineProblem ?? 'Keep your body straight.'}` }, counted: false };
      }
      if (c.peakHit && f.t - c.leftRestAt >= cfg.minCycleMs && f.t - c.lastCountAt >= cfg.minGapMs) {
        n.reps = c.reps + 1; n.lastCountAt = f.t; counted = true;
        const q = repQuality(c.ex, n.repExtreme ?? ema, f.t - c.leftRestAt);
        n.repScores = [...(c.repScores ?? []), q.score]; n.shallow = (c.shallow ?? 0) + (q.shallow ? 1 : 0); n.fast = (c.fast ?? 0) + (q.fast ? 1 : 0);
      }
      n = { ...n, phase: 'rest', peakHit: false, peakFrames: 0 };
    }
  }
  if (n.reps >= n.target) return { counter: { ...n, status: 'reached', message: 'Target reached. You can finish the set.' }, counted };
  const msg = n.phase === 'rest' ? 'Ready.' : n.peakHit ? 'Now return to the start position.' : HINT[c.ex];
  return { counter: { ...n, status: n.phase === 'out' ? 'tracking' : 'ready', message: msg }, counted };
}

/* ---------------- Form score ---------------- */
// Depth: a rep that only just reaches the counting line scores 70; going 15 degrees past it scores 100.
// Control: a rep faster than 0.9 s loses 15 points. The tip names the most common problem.
export const FAST_MS = 900;
export function repQuality(ex: ExId, extreme: number, cycleMs: number): { score: number; shallow: boolean; fast: boolean } {
  if (ex === 'plank') return { score: 100, shallow: false, fast: false };
  const cfg = CFG[ex]; const down = cfg.peak < cfg.rest;
  const margin = down ? cfg.peak - extreme : extreme - cfg.peak;
  let score = Math.max(50, Math.min(100, 70 + margin * 2));
  const fast = cycleMs < FAST_MS; if (fast) score -= 15;
  return { score: Math.max(0, Math.round(score)), shallow: margin < 5, fast };
}
const TIP: Record<ExId, string> = { pushup: 'Lower your chest a little further each rep.', squat: 'Sit a little deeper, hips back.', situp: 'Come up a little higher each rep.', plank: '' };
/** Average form for the set so far (null before 2 reps) and one tip. */
export function formScore(c: Counter): { score: number; tip: string } | null {
  const s = c.repScores ?? [];
  if (c.ex === 'plank' || s.length < 2) return null;
  const score = Math.round(s.reduce((a, b) => a + b, 0) / s.length);
  const tip = (c.broken ?? 0) > 0 && c.ex === 'pushup' ? 'Keep your body in one straight line, shoulders to heels.' : (c.fast ?? 0) > s.length / 3 ? 'Slow down: about one second down, one second up.' : (c.shallow ?? 0) > s.length / 3 ? TIP[c.ex] : score >= 85 ? 'Clean reps. Keep that form.' : TIP[c.ex];
  return { score, tip };
}
