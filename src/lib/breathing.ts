// Guided breathing: a small, pure state machine. No breath holds, no forced pace, the user can stop at any time.
export type Pattern = { id: string; name: string; inhale: number; exhale: number; blurb: string };
export const PATTERNS: Pattern[] = [
  { id: 'easy', name: 'Easy 4 · 6', inhale: 4, exhale: 6, blurb: 'In for 4, out for 6. Gentle and slow.' },
  { id: 'even', name: 'Even 4 · 4', inhale: 4, exhale: 4, blurb: 'In for 4, out for 4. Steady and simple.' },
  { id: 'soft', name: 'Soft 5 · 5', inhale: 5, exhale: 5, blurb: 'In for 5, out for 5. Slower and calmer.' },
];
export const DURATIONS = [1, 2, 3, 5];
export type Phase = 'inhale' | 'exhale';
export type Status = 'idle' | 'running' | 'paused' | 'finished' | 'stopped';
export type Session = { status: Status; patternId: string; minutes: number; elapsedMs: number; startedAt: number | null };
export type Ev = { t: 'start'; now: number } | { t: 'tick'; now: number } | { t: 'pause'; now: number } | { t: 'resume'; now: number } | { t: 'stop'; now: number } | { t: 'reset' } | { t: 'pattern'; id: string } | { t: 'minutes'; m: number };
export const initial = (patternId = 'easy', minutes = 2): Session => ({ status: 'idle', patternId, minutes, elapsedMs: 0, startedAt: null });
export const patternOf = (id: string) => PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];
export const totalMs = (s: Session) => s.minutes * 60000;

/** Elapsed time only counts while running, so a pause never loses or invents time. */
export function reduce(s: Session, e: Ev): Session {
  const advance = (now: number): Session => { if (s.status !== 'running' || s.startedAt === null) return s; const el = Math.min(totalMs(s), s.elapsedMs + Math.max(0, now - s.startedAt)); return el >= totalMs(s) ? { ...s, elapsedMs: el, startedAt: null, status: 'finished' } : { ...s, elapsedMs: el, startedAt: now }; };
  switch (e.t) {
    case 'pattern': return s.status === 'idle' && PATTERNS.some((p) => p.id === e.id) ? { ...s, patternId: e.id } : s;
    case 'minutes': return s.status === 'idle' && DURATIONS.includes(e.m) ? { ...s, minutes: e.m } : s;
    case 'start': return s.status === 'idle' ? { ...s, status: 'running', startedAt: e.now, elapsedMs: 0 } : s;
    case 'tick': return advance(e.now);
    case 'pause': { const a = advance(e.now); return a.status === 'running' ? { ...a, status: 'paused', startedAt: null } : a; }
    case 'resume': return s.status === 'paused' ? { ...s, status: 'running', startedAt: e.now } : s;
    case 'stop': { const a = advance(e.now); return a.status === 'running' || a.status === 'paused' ? { ...a, status: 'stopped', startedAt: null } : a; }
    case 'reset': return initial(s.patternId, s.minutes);
  }
}
/** Where in the breath we are: which phase, how far through it (0..1) and how many seconds are left in it. */
export function phaseAt(p: Pattern, elapsedMs: number): { phase: Phase; progress: number; secondsLeft: number; cycle: number } {
  const cyc = (p.inhale + p.exhale) * 1000, t = elapsedMs % cyc, inh = p.inhale * 1000;
  return t < inh ? { phase: 'inhale', progress: t / inh, secondsLeft: Math.ceil((inh - t) / 1000), cycle: Math.floor(elapsedMs / cyc) } : { phase: 'exhale', progress: (t - inh) / (p.exhale * 1000), secondsLeft: Math.ceil((cyc - t) / 1000), cycle: Math.floor(elapsedMs / cyc) };
}
/** Circle size 0.55..1: grows while breathing in, shrinks while breathing out. */
export const scaleAt = (ph: { phase: Phase; progress: number }) => 0.55 + 0.45 * (ph.phase === 'inhale' ? ph.progress : 1 - ph.progress);
export const remainingMs = (s: Session) => Math.max(0, totalMs(s) - s.elapsedMs);
