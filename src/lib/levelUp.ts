// "Level up your plan": after a week where every planned session was done, offer a slightly harder copy of the plan.
// Nothing changes until the person approves it (programmeGuard). Recovery items never get harder.
import { exercises as lib } from '../data/exercises';
import { dateStr, weekStart } from './progress';
import { itemAmount, itemName, resolveItem } from './programmeItems';
import { fixItem } from './holds';
import type { Data, Item, Programme } from '../store';

const ids = new Set(lib.filter((e) => e.recovery).map((e) => e.id));
const recovery = { has: (it: Item) => ids.has(it.id) || !!resolveItem(it).recovery };   // your own "Hip flexor stretch" counts too

/** About 10% more: at least +1 rep or +5 seconds per set. Sets and rest days stay the same. */
export function levelUpPlan(p: Programme): Programme {
  return { ...p, days: p.days.map((d) => d && { ...d, items: d.items.map((raw) => {
    const it = fixItem(raw); if (recovery.has(it)) return it;
    if (it.reps !== undefined) return { ...it, reps: it.reps + Math.max(1, Math.round(it.reps * 0.1)) };
    if (it.seconds !== undefined) return { ...it, seconds: it.seconds + Math.max(5, Math.round(it.seconds * 0.1)) };
    return it;
  }) }) };
}

/** True when the last 7 days hold at least as many completed workouts as the plan has training days, and the offer
 *  was not already made (or turned down) this week. */
export function levelUpDue(d: Pick<Data, 'programme' | 'workouts'> & { levelUpWeek?: string }, now: number): boolean {
  if (!d.programme) return false;
  const training = d.programme.days.filter((x) => x && x.items.some((i) => !recovery.has(i))).length;
  if (training === 0) return false;
  const since = dateStr(now - 6 * 86_400_000);
  const done = d.workouts.filter((w) => w.status === 'completed' && w.date >= since).length;
  return done >= training && d.levelUpWeek !== weekStart(dateStr(now));
}

/** Lines like "Push-ups: 3 × 12 → 3 × 13" for the approval screen (first occurrence of each exercise). */
export function levelUpChanges(before: Programme, after: Programme, names: (id: string) => string): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  before.days.forEach((d, i) => d?.items.forEach((it, k) => {
    const a = after.days[i]?.items[k]; if (!a || seen.has(it.id)) return; seen.add(it.id);
    if (itemAmount(it) !== itemAmount(a)) out.push(`${it.name ? itemName(it) : names(it.id)}: ${itemAmount(it)} → ${itemAmount(a)}`);
  }));
  return out;
}
