// Swap an exercise mid-workout: alternatives from the exercise library, same body area first, only with equipment you own.
// The swap is for this session only; the programme itself is never changed (see programmeGuard).
import type { Exercise } from '../data/exercises';
import { exercises as DEFAULTS } from '../data/exercises';
import { LIBRARY, type ExerciseInfo } from '../data/library';
import { isHold } from './holds';

const area = (id: string) => LIBRARY.find((e) => e.id === id)?.category;

/** Up to `max` swaps for `ex`: same area first, then other training moves. Never recovery for a training move; moves already in today's list come last. */
export function swapOptions(ex: Exercise, owned: string[], todayIds: string[], max = 6): ExerciseInfo[] {
  const mine = area(ex.id) ?? (ex.recovery ? 'recovery' : undefined);
  const have = (i: ExerciseInfo) => i.equipment.every((q) => owned.includes(q));
  const pool = LIBRARY.filter((i) => i.id !== ex.id && have(i) && (mine === 'recovery' ? i.category === 'recovery' : i.category !== 'recovery'));
  // Best first: same area and not already in today's session; moves already in the session come last.
  const rank = (i: ExerciseInfo) => (todayIds.includes(i.id) ? 2 : 0) + (i.category === mine ? 0 : 1);
  return pool.map((i, n) => ({ i, n })).sort((a, b) => rank(a.i) - rank(b.i) || a.n - b.n).map((x) => x.i).slice(0, max);
}

/** The swapped-in exercise keeps your sets and rest. Reps stay reps and holds stay holds where possible. */
export function swapTo(orig: Exercise, info: ExerciseInfo): Exercise {
  const base = DEFAULTS.find((d) => d.id === info.id);
  const hold = isHold(info.id) || (base?.seconds !== undefined && base.reps === undefined);
  return {
    id: info.id, name: info.name, sets: orig.sets, rest: orig.rest, camera: base?.camera ?? false, equip: info.equipment[0], sides: base?.sides,
    ...(hold ? { seconds: orig.seconds ?? base?.seconds ?? 30 } : { reps: orig.reps ?? base?.reps ?? 10 }),
    how: info.steps.join(' '), focus: info.muscles.primary.join(', '), tips: info.tips.join(' '), mistakes: info.mistakes.join(' '),
  };
}
