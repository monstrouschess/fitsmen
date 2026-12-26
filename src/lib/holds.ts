// Which exercises are timed holds, and "each side" / "each leg" work. Pure logic.
// A plank typed as "45 reps" means 45 seconds: holds are always timed, also in plans that were saved before this check.
import { matchLibrary } from './library';
import type { Item } from '../store';
import type { Sides } from '../data/moreExercises';
export type { Sides };

const HOLD_IDS = new Set(['plank', 'sideplank', 'reverseplank', 'superman', 'kneechest', 'kneeshold', 'hipflexor', 'stretch', 'breathe']);
const HOLD_WORDS = /\b(planks?|holds?|holding|stretch|stretches|stretching|wall sits?|(?:dead|active|passive) hangs?|l[- ]?sits?|hollow body|pose|iso(?:metric)?)\b/i;
const MOVING = /\b(jacks?|taps?|rows?|reach(?:es)?|up[- ]?downs?|to push|walk(?:s|outs?)?|raises?|climbers?|twists?|dips?|crunch(?:es)?|curls?|push[- ]?ups?|squats?|lunges?|deadlifts?|holding (?:a )?(?:weight|dumbbells?))\b/i;
export function isHold(id: string | undefined, name?: string): boolean {
  if (id && HOLD_IDS.has(id)) return true;
  if (id && !id.startsWith('custom:')) return false;
  const n = splitSides(name ?? '').name; if (!n) return false;
  const m = matchLibrary(n); if (m) return HOLD_IDS.has(m.id);
  return HOLD_WORDS.test(n) && !MOVING.test(n.replace(/hold(s)?$/i, 'hold')) || /\b(squat|lunge|push[- ]?up|crunch|row|dip|curl) holds?\b/i.test(n);
}

const SIDES = /[\s,(]*\b(?:each|per|every|both)\s+(legs?|sides?|arms?|knees?|foot|feet|hands?)\b\)?/i;
/** "Reverse lunges each leg" -> { name: "Reverse lunges", sides: "leg" }. */
export function splitSides(name: string): { name: string; sides?: Sides } {
  const m = name.match(SIDES); if (!m) return { name: name.trim() };
  const w = m[1].toLowerCase();
  return { name: name.replace(m[0], ' ').replace(/\s+/g, ' ').trim(), sides: /^(leg|knee|foot|feet)/.test(w) ? 'leg' : /^(arm|hand)/.test(w) ? 'arm' : 'side' };
}

/** Repairs the unit of a saved item: a hold with a rep count becomes that many seconds (a very small number becomes 20). */
export function fixItem<T extends Pick<Item, 'id' | 'name' | 'reps' | 'seconds'>>(it: T): T {
  if (it.seconds !== undefined || it.reps === undefined || !isHold(it.id, it.name)) return it;
  return { ...it, seconds: it.reps < 5 ? 20 : it.reps, reps: undefined };
}
/** "45 seconds", "8 reps each leg". */
export const amountOf = (e: { reps?: number; seconds?: number; sides?: Sides }) => `${e.seconds !== undefined ? `${e.seconds} seconds` : `${e.reps} reps`}${e.sides ? ` each ${e.sides}` : ''}`;
