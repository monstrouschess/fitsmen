import { exercises as lib, Exercise } from '../data/exercises';
import type { Data, Programme, DayPlan, Item } from '../store';
import { levelInfo, rankFor, rankNumber, xpTotal } from './progress';
import { bodyFocus, type Focus } from './calories';

/** Body focus for training, from age, sex, height and weight (null when height or weight is missing). */
export function focusOf(d: Pick<Data, 'age' | 'sex' | 'heightCm' | 'weightKg'>): Focus | null {
  const a = Number(d.age), h = Number(d.heightCm), w = Number(d.weightKg);
  return a >= 10 && h >= 120 && h <= 230 && w >= 25 && w <= 300 ? bodyFocus(a, d.sex, h, w) : null;
}
const CONDITIONING = new Set(['jacks', 'plank']);

/** Your rank sets how hard a new plan is: more reps and longer holds as you climb, capped at +30%. Rest days never change. */
export function rankIntensity(d: Pick<Data, 'workouts' | 'daily'>): { rank: number; name: string; pct: number } {
  const level = levelInfo(xpTotal(d)).level; const rank = rankNumber(level);
  return { rank, name: rankFor(level), pct: rank >= 15 ? 30 : rank >= 10 ? 20 : rank >= 5 ? 10 : 0 };
}
const boost = (n: number | undefined, pct: number) => (n === undefined ? undefined : Math.round(n * (1 + pct / 100)));

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const fmt = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/** Training days = 7 minus rest days. Preferred rest days are honoured (max 2); the rest are filled automatically. */
export function restDays(n: number, preferred: number[]): number[] {
  const need = Math.max(0, 7 - n);
  const r = preferred.slice(0, need);
  for (const d of [6, 3, 2, 5, 1, 4, 0]) if (r.length < need && !r.includes(d)) r.push(d);
  return r.sort();
}
/** Keeps reminder times in step with the schedule: rest days get no reminder, workout days always have one. */
export function syncReminders(days: number, pref: number[], old: (string | null)[]): (string | null)[] {
  const rest = restDays(days, pref);
  return DAYS.map((_, i) => (rest.includes(i) ? null : old[i] ?? '17:00'));
}
export const toItem = (e: Exercise): Item => ({ id: e.id, sets: e.sets, reps: e.reps, seconds: e.seconds });

/** Rule-based draft. This is NOT AI: it follows fixed rules using the onboarding answers. */
export function generate(d: Data): Programme {
  const rest = restDays(d.days, d.restDays);
  const pool = lib.filter((e) => !e.recovery && !e.more && (!e.equip || d.equipment.includes(e.equip)));
  const n = Math.min(6, Math.max(3, Math.round(d.duration / 9)));
  const extra = d.experience === 'advanced' ? 1 : 0;
  const pct = d.workouts ? rankIntensity(d).pct : 0;
  // build: one more set on strength moves and fewer, harder reps; fitter: more reps and a cardio finisher.
  const focus = focusOf(d);
  const repPct = pct + (focus === 'build' ? -15 : focus === 'fitter' ? 15 : 0);
  const jacks = pool.find((e) => e.id === 'jacks');
  const groups = [['pushup', 'dbpress', 'pullup'], ['squat', 'lunge', 'bridge'], ['situp', 'plank', 'jacks']];
  const names = ['Upper body', 'Legs and glutes', 'Core and cardio'];
  let t = 0;
  const days: (DayPlan | null)[] = DAYS.map((_, i) => {
    if (rest.includes(i)) return null;
    if (d.days === 7 && i === 6) return { title: 'Recovery and mobility', items: ['stretch', 'breathe'].map((id) => toItem(lib.find((e) => e.id === id)!)) };
    const g = t++ % 3;
    const picks = [...groups[g].map((id) => pool.find((e) => e.id === id)), ...pool].filter((e, k, a): e is Exercise => !!e && a.indexOf(e) === k).slice(0, n);
    const list = focus === 'fitter' && jacks && !picks.includes(jacks) ? [...picks, jacks] : picks;
    return { title: names[g], items: list.map((e) => { const it = toItem(e); const strength = !CONDITIONING.has(e.id); return { ...it, sets: e.sets + extra + (focus === 'build' && strength ? 1 : 0), ...(it.reps !== undefined ? { reps: Math.max(5, boost(it.reps, strength ? repPct : pct)!) } : {}), ...(it.seconds !== undefined ? { seconds: boost(it.seconds, pct + (focus === 'fitter' ? 15 : 0)) } : {}) }; }) };
  });
  return { source: 'rules', days };
}
