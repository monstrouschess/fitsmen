import { exercises as lib, Exercise } from '../data/exercises';
import type { Item } from '../store';
import { guideFor } from './library';
import { amountOf, fixItem, splitSides } from './holds';

export const isCustomId = (id: string) => id.startsWith('custom:');
/** The exercise name shown for a programme item: the user's own name for custom exercises (without "each leg"), else the library name. */
export const itemName = (it: Pick<Item, 'id' | 'name'>) => (it.name ? splitSides(it.name).name : undefined) ?? lib.find((e) => e.id === it.id)?.name ?? it.id;
/** Turns a saved programme item into something the workout player can run. Library exercises keep their guide and camera support.
 *  Your own exercises run by hand or with the timer, and open the matching guide and 3D video when their name is in the library.
 *  Holds saved with a rep count (a "45 rep" plank) run as seconds. The saved programme itself is never changed here. */
export function resolveItem(raw: Item): Exercise {
  const it = fixItem(raw); const base = lib.find((e) => e.id === it.id); const own = it.name ? splitSides(it.name) : undefined;
  if (base) return { ...base, sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest ?? base.rest, sides: it.each ?? base.sides };
  const name = own?.name ?? 'Exercise'; const g = guideFor(name); const like = g && !g.close ? lib.find((e) => e.id === g.id) : undefined;
  return { id: it.id, name, sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest ?? 60, how: like?.how ?? '', focus: like?.focus ?? '', tips: like?.tips ?? '', mistakes: like?.mistakes ?? '', camera: false,
    recovery: like?.recovery, sides: it.each ?? own?.sides ?? like?.sides, ...(g ? { guide: g.id, close: g.close } : {}) };
}
/** "3 × 45 seconds", "2 × 8 reps each leg". */
export const itemAmount = (it: Item) => `${it.sets} × ${amountOf(resolveItem(it))}`;
