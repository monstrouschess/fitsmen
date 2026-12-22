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

// Visibility a joint needs to be used. Low on purpose (2026-12-22): in a dim room MediaPipe reports lower visibility
// for joints it still places well, and the old 0.5 made it keep asking people to reposition.
const VIS = 0.3;
const ARM_FRAMES = 5;       // frames in the start position before counting is armed
const GAP_CANCEL_MS = 1500; // body lost for this long mid-rep: that rep is abandoned, never counted
const ALPHA = 0.5;          // smoothing of the measured angle
const GLITCH_DEG = 70;      // a single-frame jump bigger than this is a detector glitch, not a movement
const ARM_SPREAD = 8;       // the start position must be steady (within this many degrees) to arm
const REST_SLACK = 30;      // how far below the textbook start angle someone's own lockout may be (a phone on the floor reads straight arms as bent)
// rest = start position value, peak = the value that must be reached for a full rep.
const CFG = {
  pushup: { rest: 150, peak: 115, minCycleMs: 450, minGapMs: 450 },  // elbow angle (degrees). 2026-12-22: peak was 105 and minCycleMs 700; quick real reps (down and up in ~0.5 s) were dropped, 2 of 7 counted
  squat: { rest: 160, peak: 110, minCycleMs: 700, minGapMs: 500 },   // knee angle (degrees)
  situp: { rest: 30, peak: 60, minCycleMs: 800, minGapMs: 600 },     // torso angle above the floor (degrees)
  plank: { rest: 0, peak: 0, minCycleMs: 0, minGapMs: 0 },           // not used: a plank is timed, see stepPlank
} as const;
const IDX = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };
const NEED: Record<ExId, [keyof typeof IDX, keyof typeof IDX][]> = {
  pushup: [['lShoulder', 'rShoulder'], ['lElbow', 'rElbow'], ['lWrist', 'rWrist'], ['lHip', 'rHip'], ['lAnkle', 'rAnkle'], ['lKnee', 'rKnee']],
  squat: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee'], ['lAnkle', 'rAnkle']],
  situp: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lKnee', 'rKnee']],
  plank: [['lShoulder', 'rShoulder'], ['lHip', 'rHip'], ['lAnkle', 'rAnkle'], ['lKnee', 'rKnee']],
};
/** How many of NEED's joints (from the start) must be visible; the rest may be out of the picture.
 *  Push-ups: shoulder, elbow, wrist, hip (feet and knees may be cut off). Squats: hip and knee (head and feet may be
 *  cut off). Sit-ups: shoulder and hip. Plank: shoulder and hip (then knee or ankle for the line). */
const REQUIRED: Record<ExId, number> = { pushup: 4, squat: 0, situp: 2, plank: 2 };
const SQUAT_REQ = [1, 2];   // squats list the shoulder first but only need hip and knee
const required = (ex: ExId) => (ex === 'squat' ? SQUAT_REQ : Array.from({ length: REQUIRED[ex] }, (_, i) => i));
type P = { x: number; y: number; v: number; ox: number; oy: number };
const deg = (r: number) => (r * 180) / Math.PI;
export const angle = (a: P, b: P, c: P) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  return m === 0 ? 0 : deg(Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / m))));
};

type Meas = { visible: boolean; none?: boolean; problem?: string; value?: number; restOk?: boolean; restProblem?: string; hipAnkle?: number; line?: number; lineProblem?: string;
  /** Squats: forward lean of the back in degrees (side view), or the torso's on-screen height (facing the camera). */
  back?: number; torsoV?: number; kneesIn?: boolean };
/** Squats: a rep where the back leaned further forward than this (from upright) does not count; above SQUAT_CUE_LEAN the coach says "chest up". */
export const SQUAT_MAX_LEAN = 65;   // a deep bodyweight squat naturally leans 40-50 degrees
export const SQUAT_CUE_LEAN = 55;
/** Push-ups: shoulders, hips and heels in one line, legs straight. Below this the body is sagging, piking or kneeling. */
export const PUSHUP_MIN_LINE = 140;   // 2026-12-22: was 150, too strict for a phone on the floor (body lines read a little bent)
/** A rep whose body line dipped below this at any point is not counted (a little lower than the start check, for noise). */
export const PUSHUP_COUNT_LINE = 120;   // was 145, then 130
/** Reads one frame. Uses the body side the camera sees best. Angles are computed in pixels so frame shape does not distort them.
 *  Landmarks should already be in screen orientation (see CameraCounter: the camera's raw frames may be turned 90 degrees). */
export function measure(ex: ExId, lm: Landmark[] | null, w: number, h: number): Meas {
  if (!lm || lm.length < 29) return { visible: false, none: true };
  const req = required(ex);
  const sides = (['l', 'r'] as const).map((side) => NEED[ex].map(([l, r]) => {
    const q = lm[IDX[(side === 'l' ? l : r)]];
    return { x: q.x * w, y: q.y * h, v: q.visibility ?? 0, ox: q.x, oy: q.y } as P;
  }));
  const reqScore = sides.map((pts) => req.reduce((a, i) => a + pts[i].v, 0) / req.length);
  const pts = reqScore[0] >= reqScore[1] ? sides[0] : sides[1];
  const seen = (i: number) => pts[i].v >= VIS;
  const both = sides.every((sd) => req.every((i) => sd[i].v >= VIS));
  if (Math.max(...reqScore) < 0.12) return { visible: false, none: true };
  if (req.some((i) => !seen(i))) return { visible: false };
  // Only the joints this exercise needs must be on screen, with some slack: a cut-off head or feet is fine.
  if (req.some((i) => pts[i].ox < -0.08 || pts[i].ox > 1.08 || pts[i].oy < -0.08 || pts[i].oy > 1.08)) return { visible: true, problem: 'Step back a little so the camera sees you.' };
  const shI = ex === 'squat' ? 0 : 0, hipI = ex === 'pushup' ? 3 : 1;
  if (seen(shI) && Math.hypot(pts[shI].x - pts[hipI].x, pts[shI].y - pts[hipI].y) < 0.05 * Math.min(w, h)) return { visible: true, problem: 'Move a little closer to the camera.' };
  // When both sides are clearly visible, average them: it halves the jitter of a single joint.
  const avg = (fn: (p: P[]) => number) => (both ? (fn(sides[0]) + fn(sides[1])) / 2 : fn(pts));
  if (ex === 'pushup') {
    const [s, , , hp, an, kn] = pts;
    // The far end of the body line: heel if visible, else knee. With neither, the line can't be judged and is not checked.
    const end = seen(4) ? an : seen(5) ? kn : null;
    const slope = deg(Math.atan2(Math.abs((end ?? hp).y - s.y), Math.abs((end ?? hp).x - s.x)));
    const hipLine = end ? angle(s, hp, end) : 180;
    const legLine = seen(4) && seen(5) ? angle(hp, kn, an) : 180;
    const line = Math.min(hipLine, legLine);
    // Which way the hips are off: below the shoulder-heel line (sagging) or above it (piking). Image y grows downwards.
    const e = end ?? hp;
    const lineY = s.y + ((e.y - s.y) * (hp.x - s.x)) / ((e.x - s.x) || 1e-6);
    const lineProblem = legLine < PUSHUP_MIN_LINE && legLine <= hipLine ? 'Straighten your legs: knees off the floor.'
      : hp.y > lineY ? 'Lift your hips: keep a straight line from shoulders to heels.' : 'Lower your hips: keep a straight line from shoulders to heels.';
    const flat = slope <= 55;   // phone propped low or high: allow a steeper view
    const ok = flat && line >= PUSHUP_MIN_LINE;
    return { visible: true, value: avg((q) => angle(q[0], q[1], q[2])), line, lineProblem, restOk: ok, restProblem: !flat ? 'Get into push-up position, side-on to the camera.' : ok ? undefined : lineProblem };
  }
  if (ex === 'squat') {
    const [s, hp, kn] = pts;
    // Upper body lean is only checked when the shoulder is in view (a cut-off head is fine).
    const lean = seen(0) ? deg(Math.atan2(Math.abs(hp.x - s.x), Math.abs(hp.y - s.y))) : 0;
    const ok = lean <= 40;
    // Facing the camera, the knee bends towards the lens and its 2D angle is meaningless. Detect that view by the
    // shoulder width compared with the torso, and measure how far the hips drop towards the ankles instead.
    const [ls, rs] = [sides[0][0], sides[1][0]];
    const torso = Math.hypot(s.x - hp.x, s.y - hp.y);
    const frontal = both && seen(0) && seen(3) && sides.every((sd) => sd[0].v >= VIS && sd[3].v >= VIS) && Math.abs(ls.x - rs.x) > 0.55 * torso;
    if (frontal) {
      const hipAnkle = (Math.abs(sides[0][3].y - sides[0][1].y) + Math.abs(sides[1][3].y - sides[1][1].y)) / 2;
      // Leaning forward towards the camera makes the torso look shorter: its on-screen height, compared with standing, gives the lean.
      const torsoV = (Math.abs(sides[0][1].y - sides[0][0].y) + Math.abs(sides[1][1].y - sides[1][0].y)) / 2;
      // Knees caving in: knees much closer together than the ankles (only meaningful while bending).
      const kneesIn = sides.every((sd) => sd[2].v >= VIS) && Math.abs(sides[0][2].x - sides[1][2].x) < 0.75 * Math.abs(sides[0][3].x - sides[1][3].x);
      return { visible: true, hipAnkle, torsoV, kneesIn, restOk: ok, restProblem: ok ? undefined : 'Stand tall with your whole body in view.' };
    }
    // Feet cut off: estimate the knee angle from the thigh alone (thigh upright = straight leg, thigh level = 90 degrees).
    const value = seen(3) ? avg((q) => angle(q[1], q[2], q[3])) : 180 - deg(Math.atan2(Math.abs(kn.x - hp.x), Math.abs(kn.y - hp.y)));
    return { visible: true, value, back: seen(0) ? lean : undefined, restOk: ok, restProblem: ok ? undefined : 'Stand tall, side-on to the camera.' };
  }
  if (ex === 'plank') {
    // Plank: shoulders, hips and ankles in one line, with the body roughly level with the floor.
    const [s, hp, an, kn] = pts;
    const end = seen(2) ? an : seen(3) ? kn : null;   // ankle, or knee when the feet are cut off
    if (!end) return { visible: false };
    const slope = deg(Math.atan2(Math.abs(end.y - s.y), Math.abs(end.x - s.x)));
    // Facing the phone (camera at the head end): the feet are further away, so they show ABOVE the shoulders on screen.
    // Standing up facing the camera, the feet are below the shoulders, so standing is never mistaken for a plank.
    // A straight body is still a straight line on screen from any angle, so the same line check works.
    const level = slope <= PLANK_MAX_SLOPE;
    const headOn = !level && end.y < s.y - 0.02 * h;
    if (headOn && Math.hypot(end.x - s.x, end.y - s.y) < 0.06 * Math.min(w, h)) return { visible: true, restOk: false, value: 0, restProblem: 'Put the phone a little higher, or film from the side.' };
    const hipLine = angle(s, hp, end);
    const legLine = seen(2) && seen(3) ? angle(hp, kn, an) : 180;   // knees bent = kneeling, not a full plank
    const line = Math.min(hipLine, legLine);
    const lineY = s.y + ((end.y - s.y) * (hp.x - s.x)) / ((end.x - s.x) || 1e-6);
    const off = headOn ? hp.x - (s.x + ((end.x - s.x) * (hp.y - s.y)) / ((end.y - s.y) || 1e-6)) : hp.y - lineY;
    const fix = legLine < PLANK_MIN_LINE && legLine <= hipLine ? 'Straighten your legs: knees off the floor.'
      : headOn ? 'Straighten your body: hips in line with your shoulders and feet.'
      : off > 0 ? 'Lift your hips: a straight line from shoulders to heels.' : 'Lower your hips: a straight line from shoulders to heels.';
    const ok = (level || headOn) && line >= PLANK_MIN_LINE;
    return { visible: true, value: line, restOk: ok, restProblem: !level && !headOn ? 'Get into plank position, side-on to the phone or facing it.' : fix };
  }
  const [s, hp] = pts; // situp: how far the torso is raised above the floor line
  const sw = Math.abs(sides[0][0].x - sides[1][0].x), torso2D = Math.hypot(s.x - hp.x, s.y - hp.y);
  if (both && sw > 0.5 * torso2D) {
    // Filmed from the feet (or head): lying flat the torso looks short; sitting up it rises on screen. Its height
    // compared with the shoulder width (a torso is about 1.3 shoulder widths long) gives how far it is raised.
    const rise = Math.max(0, hp.y - s.y);
    return { visible: true, value: deg(Math.asin(Math.min(1, rise / (1.3 * sw)))), restOk: true, restProblem: 'Lie on your back, knees bent, with the phone at your feet or side-on.' };
  }
  return { visible: true, value: deg(Math.atan2(hp.y - s.y, Math.abs(hp.x - s.x) || 1e-6)), restOk: true, restProblem: 'Lie on your back, side-on to the camera, knees bent.' };
}

export type Counter = {
  ex: ExId; target: number; reps: number; armed: boolean; phase: 'rest' | 'out'; peakHit: boolean; peakFrames: number; restFrames: number;
  ema: number | null; leftRestAt: number; lastCountAt: number; lastValidAt: number; status: Status; message: string;
  /** Last time the angle was really at the start position: a rep is timed from here. */
  topAt?: number;
  /** The person's own start position (learned while arming); lets someone who does not fully lock out still count. */
  top: number | null; armWindow: number[]; glitches: number;
  /** Front-facing squats: standing hip-to-ankle distance, the reference for depth. */
  depthRef: number | null;
  /** Squats facing the camera: standing torso height on screen (to read forward lean), and the most lean in this rep. */
  torsoRef?: number | null; maxLean?: number | null;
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
    if (!ok) return { counter: { ...c, restFrames: 0, status: !m.visible ? (m.none ? 'no_body' : 'low_confidence') : 'reposition', message: !m.visible ? 'I cannot see you. Get side-on to the phone, or face it, with your body in view.' : m.problem ?? m.restProblem ?? 'Get into plank position.' }, counted: false };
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
  return { counter: { ...c, outSince, lastValidAt: f.t, status: 'reposition', message: m.visible ? `${m.restProblem ?? 'Straighten up'} The clock stops until you do.` : 'Stay in view to keep the clock running.' }, counted: false };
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
  // Squats: how far the back leans forward. Side-on it is measured directly; facing the camera it is read from how much
  // shorter the torso looks than when standing (the tallest it has been this set).
  let torsoRef = c.torsoRef ?? null, lean: number | undefined;
  if (c.ex === 'squat') {
    if (m.torsoV !== undefined) { torsoRef = Math.max(torsoRef ?? 0, m.torsoV); lean = torsoRef > 0 ? deg(Math.acos(Math.min(1, m.torsoV / torsoRef))) : 0; }
    else if (m.back !== undefined) lean = m.back;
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
  let n: Counter = { ...c, ema, lastValidAt: f.t, glitches: 0, depthRef, torsoRef };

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
    if (atRest) n.topAt = f.t;
    if (!leaving && c.top != null) n.top = down ? Math.max(c.top * 0.9 + ema * 0.1, Math.min(c.top, ema) ) : Math.min(c.top * 0.9 + ema * 0.1, Math.max(c.top, ema));
    // The rep is timed from the last frame really at the start position (not from when it is already 10 degrees
    // down), so a quick real rep's full length is measured and it is not mistaken for jitter.
    if (leaving) n = { ...n, phase: 'out', leftRestAt: c.topAt != null && f.t - c.topAt < 1500 ? c.topAt : f.t, peakHit: false, peakFrames: 0, repExtreme: ema, minLine: m.line ?? null, maxLean: lean ?? null };
    else return { counter: { ...n, status: 'ready', message: 'Ready.' }, counted: false };
  } else {
    n.repExtreme = c.repExtreme == null ? ema : down ? Math.min(c.repExtreme, ema) : Math.max(c.repExtreme, ema);
    if (m.line !== undefined) n.minLine = c.minLine == null ? m.line : Math.min(c.minLine, m.line);
    if (lean !== undefined) n.maxLean = Math.max(c.maxLean ?? 0, lean);
    if (atPeak) { n.peakFrames = c.peakFrames + 1; if (n.peakFrames >= (c.ex === 'pushup' ? 1 : 2)) n.peakHit = true; }
    if (atRest) {
      const lineBroken = c.ex === 'pushup' && n.minLine != null && n.minLine < PUSHUP_COUNT_LINE;
      const folded = c.ex === 'squat' && (n.maxLean ?? 0) > SQUAT_MAX_LEAN;
      if (c.peakHit && folded) {
        n = { ...n, phase: 'rest', peakHit: false, peakFrames: 0, maxLean: null, broken: (c.broken ?? 0) + 1 };
        return { counter: { ...n, status: 'reposition', message: 'That one did not count. Keep your chest up and your back straight.' }, counted: false };
      }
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
  const formCue = c.ex === 'squat' && n.phase === 'out' ? ((lean ?? 0) > SQUAT_CUE_LEAN ? 'Chest up, back straight.' : m.kneesIn && !n.peakHit ? 'Push your knees out over your toes.' : null) : null;
  const msg = n.phase === 'rest' ? 'Ready.' : formCue ?? (n.peakHit ? 'Now return to the start position.' : HINT[c.ex]);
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

/* ---------------- Form lines drawn over the camera ---------------- */
export type Tone = 'good' | 'bad' | 'plain';
export type FormLine = { a: [number, number]; b: [number, number]; tone: Tone; guide?: boolean };
export type FormDraw = { lines: FormLine[]; joints: { p: [number, number]; tone: Tone }[] };
/**
 * Lines that show your form, on the body side the camera sees best (coordinates 0..1 across the screen):
 * push-ups and plank: the body line (green when shoulders, hips and heels are straight, red when sagging or piking)
 * with a dashed guide from shoulder to heel, and the arm (green at full depth); squats: thigh and shin (green at depth)
 * and the back (red when leaning too far); sit-ups: the torso (green when you are up). Joints that are not visible are left out.
 */
export function formLines(ex: ExId, lm: Landmark[] | null, w: number, h: number): FormDraw {
  const out: FormDraw = { lines: [], joints: [] };
  if (!lm || lm.length < 29) return out;
  const m = measure(ex, lm, w, h);
  if (!m.visible) return out;
  const side = (i: number) => lm[i] && (lm[i].visibility ?? 0) >= 0 ? lm[i] : null;
  const pick = (l: number, r: number) => ((lm[l].visibility ?? 0) >= (lm[r].visibility ?? 0) ? l : r);
  const P = (i: number): [number, number] | null => { const q = side(i); return q && (q.visibility ?? 0) >= VIS ? [q.x, q.y] : null; };
  const L = { sh: pick(11, 12), el: pick(13, 14), wr: pick(15, 16), hip: pick(23, 24), kn: pick(25, 26), an: pick(27, 28) };
  const seg = (a: number, b: number, tone: Tone, guide = false) => { const pa = P(a), pb = P(b); if (pa && pb) out.lines.push({ a: pa, b: pb, tone, guide }); };
  const cfg = CFG[ex];
  if (ex === 'pushup' || ex === 'plank') {
    const straight = ex === 'pushup' ? (m.line ?? 180) >= PUSHUP_MIN_LINE : (m.value ?? 0) >= PLANK_MIN_LINE;
    const body: Tone = straight ? 'good' : 'bad';
    const end = P(L.an) ? L.an : L.kn;
    seg(L.sh, end, 'plain', true);                     // the straight line you should match
    seg(L.sh, L.hip, body); seg(L.hip, L.kn, body); seg(L.kn, L.an, body);
    if (ex === 'pushup') { const deep: Tone = (m.value ?? 180) <= cfg.peak ? 'good' : 'plain'; seg(L.sh, L.el, deep); seg(L.el, L.wr, deep); }
  } else if (ex === 'squat') {
    const deep: Tone = (m.value ?? 180) <= cfg.peak ? 'good' : 'plain';
    // Back: red when leaning too far forward (side view), green when upright enough; facing the camera it is plain.
    seg(L.sh, L.hip, m.back === undefined ? 'plain' : m.back > SQUAT_CUE_LEAN ? 'bad' : 'good'); seg(L.hip, L.kn, deep); seg(L.kn, L.an, deep);
  } else {
    seg(L.sh, L.hip, (m.value ?? 0) >= cfg.peak ? 'good' : 'plain'); seg(L.hip, L.kn, 'plain');
  }
  for (const i of [L.sh, L.el, L.wr, L.hip, L.kn, L.an]) { const p = P(i); if (p && out.lines.some((l) => !l.guide && ((l.a[0] === p[0] && l.a[1] === p[1]) || (l.b[0] === p[0] && l.b[1] === p[1])))) out.joints.push({ p, tone: 'plain' }); }
  return out;
}
