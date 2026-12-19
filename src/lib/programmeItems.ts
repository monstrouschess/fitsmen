import { exercises as lib, Exercise } from '../data/exercises';
import type { Item } from '../store';

export const isCustomId = (id: string) => id.startsWith('custom:');
/** The exercise name shown for a programme item: the user's own name for custom exercises, else the library name. */
export const itemName = (it: Pick<Item, 'id' | 'name'>) => it.name ?? lib.find((e) => e.id === it.id)?.name ?? it.id;
/** Turns a saved programme item into something the workout player can run. Library exercises keep their guide and camera support;
 *  custom exercises (from an imported plan) run with manual counting or the timer. */
export function resolveItem(it: Item): Exercise {
  const base = lib.find((e) => e.id === it.id);
  if (base) return { ...base, sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest ?? base.rest };
  return { id: it.id, name: it.name ?? 'Exercise', sets: it.sets, reps: it.reps, seconds: it.seconds, rest: it.rest ?? 60, how: '', focus: '', tips: '', mistakes: '', camera: false };
}
