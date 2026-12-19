// Pure rep-counting engine: pose landmarks in, reps out. No camera or React Native code, so it is fully unit-testable.
// Landmarks follow MediaPipe's 33-point pose model (x, y normalised 0..1 across the frame, visibility 0..1).
export type Landmark = { x: number; y: number; z?: number; visibility?: number };
export type ExId = 'pushup' | 'squat' | 'situp';
export type Status = 'no_body' | 'low_confidence' | 'reposition' | 'ready' | 'tracking' | 'reached';
export const CAMERA_EXERCISES: ExId[] = ['pushup', 'squat', 'situp'];
export const isCameraExercise = (id: string): id is ExId => (CAMERA_EXERCISES as string[]).includes(id);

const VIS = 0.5;            // a landmark must be at least this visible to be used
const ARM_FRAMES = 5;       // frames in the start position before counting is armed
const GAP_CANCEL_MS = 1500; // body lost for this long mid-rep: that rep is abandoned, never counted
const ALPHA = 0.5;          // smoothing of the measured angle
// rest = start position value, peak = the value that must be reached for a full rep.
const CFG = {
  pushup: { rest: 150, peak: 105, minCycleMs: 700, minGapMs: 500 },  // elbow angle (degrees)
  squat: { rest: 160, peak: 110, minCycleMs: 700, minGapMs: 500 },   // knee angle (degrees)
  situp: { rest: 30, peak: 60, minCycleMs: 800, minGapMs: 600 },     // torso angle above the floor (degrees)
} as const;
const IDX = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };
const NEED: Record<ExId, [keyof typeof IDX, keyof typeof IDX][]> = {
  pushup: [['lShoulder', 'rShoulder'], ['lElbow', 'rElbow'], ['lWrist', 'rWrist'], ['lHip', 'rHip'], ['lAnkle', 'rAnkle']],
  squat: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee'], ['lAnkle', 'rAnkle']],
  situp: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee']],
};
type P = { x: number; y: number; v: number; ox: number; oy: number };
const deg = (r: number) => (r * 180) / Math.PI;
export const angle = (a: P, b: P, c: P) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  return m === 0 ? 0 : deg(Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / m))));
};

type Meas = { visible: boolean; none?: boolean; problem?: string; value?: number; restOk?: boolean; restProblem?: string };
/** Reads one frame. Uses the body side the camera sees best. Angles are computed in pixels so frame shape does not distort them. */
export function measure(ex: ExId, lm: Landmark[] | null, w: number, h: number): Meas {
  if (!lm || lm.length < 29) return { visible: false, none: true };
  const sides = (['l', 'r'] as const).map((s) => NEED[ex].map(([l, r]) => {
    const q = lm[IDX[(s === 'l' ? l : r)]];
    return { x: q.x * w, y: q.y * h, v: q.visibility ?? 0, ox: q.x, oy: q.y } as P;
  }));
  const score = sides.map((pts) => pts.reduce((a, p) => a + p.v, 0) / pts.length);
  const pts = score[0] >= score[1] ? sides[0] : sides[1];
  const meanVis = Math.max(...score);
  if (meanVis < 0.15) return { visible: false, none: true };
  if (pts.some((p) => p.v < VIS)) return { visible: false };
  if (pts.some((p) => p.ox < -0.03 || p.ox > 1.03 || p.oy < -0.03 || p.oy > 1.03)) return { visible: true, problem: 'Step back so your whole body is in the frame.' };
  const sh = pts[0], hip = pts[ex === 'pushup' ? 3 : 1]; // shoulder and hip, whichever order this exercise lists them
  if (Math.hypot(sh.x - hip.x, sh.y - hip.y) < 0.07 * Math.min(w, h)) return { visible: true, problem: 'Move a little closer to the camera.' };
  if (ex === 'pushup') {
    const [s, e, wr, , an] = pts;
    const slope = deg(Math.atan2(Math.abs(an.y - s.y), Math.abs(an.x - s.x)));
    const ok = slope <= 40;
    return { visible: true, value: angle(s, e, wr), restOk: ok, restProblem: ok ? undefined : 'Get into push-up position, side-on to the camera.' };
  }
  if (ex === 'squat') {
    const [s, hp, k, an] = pts;
    const lean = deg(Math.atan2(Math.abs(hp.x - s.x), Math.abs(hp.y - s.y)));
    const ok = lean <= 35;
    return { visible: true, value: angle(hp, k, an), restOk: ok, restProblem: ok ? undefined : 'Stand tall with your whole body in view.' };
  }
  const [s, hp] = pts; // situp: how far the torso is raised above the floor line
  return { visible: true, value: deg(Math.atan2(hp.y - s.y, Math.abs(hp.x - s.x) || 1e-6)), restOk: true, restProblem: 'Lie on your back, side-on to the camera, knees bent.' };
}

export type Counter = {
  ex: ExId; target: number; reps: number; armed: boolean; phase: 'rest' | 'out'; peakHit: boolean; peakFrames: number; restFrames: number;
  ema: number | null; leftRestAt: number; lastCountAt: number; lastValidAt: number; status: Status; message: string;
};
export const createCounter = (ex: ExId, target: number, startReps = 0): Counter => ({
  ex, target, reps: startReps, armed: false, phase: 'rest', peakHit: false, peakFrames: 0, restFrames: 0, ema: null,
  leftRestAt: 0, lastCountAt: -1e9, lastValidAt: 0, status: startReps >= target ? 'reached' : 'reposition', message: 'Get into the starting position.',
});
const HINT: Record<ExId, string> = { pushup: 'Lower your chest a little more.', squat: 'Go a little lower.', situp: 'Sit up a little higher.' };

export function step(c: Counter, f: { t: number; lm: Landmark[] | null; w: number; h: number }): { counter: Counter; counted: boolean } {
  if (c.reps >= c.target) return { counter: { ...c, status: 'reached', message: 'Target reached. You can finish the set.' }, counted: false }; // never counts past the target
  const cfg = CFG[c.ex];
  const m = measure(c.ex, f.lm, f.w, f.h);
  if (!m.visible) {
    let n: Counter = { ...c, status: m.none ? 'no_body' : 'low_confidence', message: m.none ? 'I cannot see you. Step into view, side-on to the camera.' : 'I cannot see your body clearly. Check the lighting and that nothing blocks the view.', restFrames: 0 };
    if (c.phase === 'out' && f.t - c.lastValidAt > GAP_CANCEL_MS) n = { ...n, phase: 'rest', armed: false, peakHit: false, peakFrames: 0, ema: null }; // abandon the rep in progress
    return { counter: n, counted: false };
  }
  if (m.problem) return { counter: { ...c, status: 'reposition', message: m.problem, restFrames: 0 }, counted: false };
  const ema = c.ema == null ? m.value! : ALPHA * m.value! + (1 - ALPHA) * c.ema;
  const down = cfg.peak < cfg.rest; // true for push-up and squat (small angle = deep)
  const atRest = down ? ema >= cfg.rest : ema <= cfg.rest;
  const atPeak = down ? ema <= cfg.peak : ema >= cfg.peak;
  const leaving = down ? ema < cfg.rest - 10 : ema > cfg.rest + 10;
  let n: Counter = { ...c, ema, lastValidAt: f.t };

  if (!c.armed) {
    const ok = atRest && m.restOk;
    n.restFrames = ok ? c.restFrames + 1 : 0;
    if (n.restFrames >= ARM_FRAMES) return { counter: { ...n, armed: true, phase: 'rest', status: 'ready', message: 'Ready. Start your reps whenever you like.' }, counted: false };
    return { counter: { ...n, status: 'reposition', message: ok ? 'Hold still for a moment…' : atRest ? m.restProblem ?? 'Adjust your position.' : (m.restProblem ?? 'Move into the starting position.') }, counted: false };
  }
  let counted = false;
  if (c.phase === 'rest') {
    if (leaving) n = { ...n, phase: 'out', leftRestAt: f.t, peakHit: false, peakFrames: 0 };
    else return { counter: { ...n, status: 'ready', message: 'Ready.' }, counted: false };
  } else {
    if (atPeak) { n.peakFrames = c.peakFrames + 1; if (n.peakFrames >= 2) n.peakHit = true; }
    if (atRest) {
      if (c.peakHit && f.t - c.leftRestAt >= cfg.minCycleMs && f.t - c.lastCountAt >= cfg.minGapMs) { n.reps = c.reps + 1; n.lastCountAt = f.t; counted = true; }
      n = { ...n, phase: 'rest', peakHit: false, peakFrames: 0 };
    }
  }
  if (n.reps >= n.target) return { counter: { ...n, status: 'reached', message: 'Target reached. You can finish the set.' }, counted };
  const msg = n.phase === 'rest' ? 'Ready.' : n.peakHit ? 'Now return to the start position.' : HINT[c.ex];
  return { counter: { ...n, status: n.phase === 'out' ? 'tracking' : 'ready', message: msg }, counted };
}
