// PROGRAMME OWNERSHIP. The active programme belongs to the user. Nothing automated (quick draft, AI coach, sync code)
// may replace it. Every replacement goes through applyActivation(), which needs an approval token that only a screen's
// button handler creates, and replacing a user-owned plan needs an extra explicit confirmation. A one-step backup is kept.
import type { Data, Programme } from '../store';
import { restDays, syncReminders } from './plan';

export type Approval = { readonly by: 'user'; readonly at: number; readonly confirmedReplace: boolean };
/** Create ONLY inside a button handler the user pressed. A test checks that no library or server code calls this. */
export const userApproval = (confirmedReplace = false): Approval => ({ by: 'user', at: Date.now(), confirmedReplace });
export const USER_OWNED: Programme['source'][] = ['imported', 'manual'];
export const isUserOwned = (p: Programme | null) => !!p && USER_OWNED.includes(p.source);

export type Activation = { ok: true; data: Data } | { ok: false; error: 'approval_required' | 'confirm_replace_required' | 'empty_programme' | 'invalid_programme' };
const valid = (p: Programme) => Array.isArray(p?.days) && p.days.length === 7 && p.days.every((d) => d === null || (!!d && Array.isArray(d.items) && d.items.length > 0 && d.items.every((i) => i.sets >= 1 && (i.reps !== undefined) !== (i.seconds !== undefined))));

export function applyActivation(data: Data, next: Programme, approval?: Approval): Activation {
  if (!approval || approval.by !== 'user') return { ok: false, error: 'approval_required' };
  if (!valid(next)) return { ok: false, error: 'invalid_programme' };
  if (next.days.every((d) => d === null)) return { ok: false, error: 'empty_programme' };   // never an empty schedule
  if (isUserOwned(data.programme) && !approval.confirmedReplace) return { ok: false, error: 'confirm_replace_required' };
  // keep schedule, rest days and reminders consistent with the programme that is now active
  const rest = next.days.map((d, i) => (d === null ? i : -1)).filter((i) => i >= 0);
  const days = 7 - rest.length;
  const reminders = syncReminders(days, rest, data.reminders);
  return { ok: true, data: { ...data, programme: next, programmeBackup: data.programme, days, restDays: restDays(days, rest), reminders } };
}
export function applyRestore(data: Data, approval?: Approval): Activation {
  if (!approval || approval.by !== 'user') return { ok: false, error: 'approval_required' };
  if (!data.programmeBackup) return { ok: false, error: 'empty_programme' };
  const r = applyActivation({ ...data, programme: null }, data.programmeBackup, { ...approval, confirmedReplace: true });
  return r.ok ? { ok: true, data: { ...r.data, programmeBackup: data.programme } } : r;   // swap: the plan being replaced becomes the new backup, so nothing is ever lost
}
/** Settings patches can never carry a programme: only applyActivation / applyRestore can change it. */
export function stripProgramme<T extends Partial<Data>>(patch: T): Omit<T, 'programme' | 'programmeBackup'> {
  const { programme: _p, programmeBackup: _b, ...rest } = patch as Partial<Data>;
  return rest as Omit<T, 'programme' | 'programmeBackup'>;
}
