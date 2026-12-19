// Habits and routines: pure logic (no React Native), so every rule can be unit-tested.
// Dates are local calendar days as "YYYY-MM-DD" strings, so history never shifts when the phone's time zone changes.
export type Habit = { id: string; name: string; description: string; days: number[]; createdAt: string; deletedAt?: string };
export type Window = 'morning' | 'evening' | 'anytime';
export type Step = { id: string; text: string };
export type Routine = { id: string; name: string; window: Window; days: number[]; steps: Step[]; createdAt: string; deletedAt?: string };
export type XpEntry = { xp: number; date: string; kind: 'habit' | 'routine'; name: string };
/** done/skipped are keyed "h|date|habitId" or "r|date|routineId". steps holds the ticked step ids per routine per day. xp is the
 *  once-only ledger: a key present here means that completion has already been counted, whatever happens afterwards. */
export type Daily = { habits: Habit[]; routines: Routine[]; done: Record<string, true>; skipped: Record<string, true>; steps: Record<string, string[]>; xp: Record<string, XpEntry> };
export const emptyDaily: Daily = { habits: [], routines: [], done: {}, skipped: {}, steps: {}, xp: {} };

export const HABIT_XP = 5, ROUTINE_XP = 10, DAILY_XP_CAP = 30, MAX_BACKDAYS = 7, MAX_STEPS = 20, MAX_ACTIVE = 30;
export type Out = { ok: true; daily: Daily; xp: number; id?: string; completed?: boolean } | { ok: false; error: string };

/* ---------- dates ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parts = (s: string) => s.split('-').map(Number) as [number, number, number];
export const addDays = (s: string, n: number) => { const [y, m, d] = parts(s); return ymd(new Date(y, m - 1, d + n, 12).getTime()); }; // noon avoids daylight-saving edge cases
export const weekdayIndex = (s: string) => { const [y, m, d] = parts(s); return (new Date(y, m - 1, d, 12).getDay() + 6) % 7; };   // Monday = 0
export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const daysText = (d: number[]) => d.length === 7 ? 'Every day' : d.length === 5 && [0, 1, 2, 3, 4].every((x) => d.includes(x)) ? 'Weekdays' : d.length === 2 && d.includes(5) && d.includes(6) ? 'Weekends' : [...d].sort().map((i) => DAY_LABELS[i]).join(', ');
const hk = (date: string, id: string) => `h|${date}|${id}`;
const rk = (date: string, id: string) => `r|${date}|${id}`;
export const makeId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type Item = { createdAt: string; deletedAt?: string; days: number[] };
const active = (i: { deletedAt?: string }) => !i.deletedAt;
/** The item existed on that date (created on/before it, not deleted before it). Deleted items stay visible in history. */
export const existsOn = (i: Item, date: string) => date >= i.createdAt && (!i.deletedAt || date <= i.deletedAt);
export const scheduledOn = (i: Item, date: string) => existsOn(i, date) && i.days.includes(weekdayIndex(date));
const checkDate = (date: string, now: number): string | null => { const t = ymd(now); return date > t ? 'future' : date < addDays(t, -MAX_BACKDAYS) ? 'too_old' : null; };

/* ---------- validation + create / edit / delete ---------- */
const cleanDays = (d: unknown): number[] | null => Array.isArray(d) && d.length > 0 && d.every((x) => Number.isInteger(x) && x >= 0 && x <= 6) ? [...new Set(d as number[])].sort() : null;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export type HabitDraft = { id?: string; name: string; description?: string; days: number[] };
export function saveHabit(d: Daily, draft: HabitDraft, now: number, idGen: () => string = makeId): Out {
  const name = (draft.name ?? '').trim(), description = (draft.description ?? '').trim(), days = cleanDays(draft.days);
  if (!name) return { ok: false, error: 'name_required' };
  if (name.length > 40) return { ok: false, error: 'name_too_long' };
  if (description.length > 120) return { ok: false, error: 'description_too_long' };
  if (!days) return { ok: false, error: 'days_required' };
  if (d.habits.some((h) => active(h) && h.id !== draft.id && same(h.name, name))) return { ok: false, error: 'duplicate' };
  if (draft.id) {
    const cur = d.habits.find((h) => h.id === draft.id && active(h));
    if (!cur) return { ok: false, error: 'not_found' };
    return { ok: true, xp: 0, id: cur.id, daily: { ...d, habits: d.habits.map((h) => (h.id === cur.id ? { ...h, name, description, days } : h)) } };
  }
  if (d.habits.filter(active).length >= MAX_ACTIVE) return { ok: false, error: 'too_many' };
  const id = idGen();
  return { ok: true, xp: 0, id, daily: { ...d, habits: [...d.habits, { id, name, description, days, createdAt: ymd(now) }] } };
}
export function deleteHabit(d: Daily, id: string, now: number): Out {
  if (!d.habits.some((h) => h.id === id && active(h))) return { ok: false, error: 'not_found' };
  return { ok: true, xp: 0, daily: { ...d, habits: d.habits.map((h) => (h.id === id ? { ...h, deletedAt: ymd(now) } : h)) } }; // history and earned XP stay
}

export type RoutineDraft = { id?: string; name: string; window: Window; days: number[]; steps: Step[] };
export function saveRoutine(d: Daily, draft: RoutineDraft, now: number, idGen: () => string = makeId): Out {
  const name = (draft.name ?? '').trim(), days = cleanDays(draft.days);
  if (!name) return { ok: false, error: 'name_required' };
  if (name.length > 40) return { ok: false, error: 'name_too_long' };
  if (!days) return { ok: false, error: 'days_required' };
  if (!['morning', 'evening', 'anytime'].includes(draft.window)) return { ok: false, error: 'bad_window' };
  const steps = (draft.steps ?? []).map((s) => ({ id: s.id || idGen(), text: s.text.trim() })).filter((s) => s.text);
  if (steps.length > MAX_STEPS) return { ok: false, error: 'too_many_steps' };
  if (steps.some((s) => s.text.length > 80)) return { ok: false, error: 'step_too_long' };
  if (new Set(steps.map((s) => s.id)).size !== steps.length) return { ok: false, error: 'bad_steps' };
  if (d.routines.some((r) => active(r) && r.id !== draft.id && same(r.name, name))) return { ok: false, error: 'duplicate' };
  if (draft.id) {
    const cur = d.routines.find((r) => r.id === draft.id && active(r));
    if (!cur) return { ok: false, error: 'not_found' };
    return { ok: true, xp: 0, id: cur.id, daily: { ...d, routines: d.routines.map((r) => (r.id === cur.id ? { ...r, name, window: draft.window, days, steps } : r)) } };
  }
  if (d.routines.filter(active).length >= MAX_ACTIVE) return { ok: false, error: 'too_many' };
  const id = idGen();
  return { ok: true, xp: 0, id, daily: { ...d, routines: [...d.routines, { id, name, window: draft.window, days, steps, createdAt: ymd(now) }] } };
}
export function deleteRoutine(d: Daily, id: string, now: number): Out {
  if (!d.routines.some((r) => r.id === id && active(r))) return { ok: false, error: 'not_found' };
  return { ok: true, xp: 0, daily: { ...d, routines: d.routines.map((r) => (r.id === id ? { ...r, deletedAt: ymd(now) } : r)) } };
}
/* step-list helpers used by the routine editor (work on a draft list before saving) */
export const addStepTo = (steps: Step[], text: string, idGen: () => string = makeId): Step[] => (text.trim() && steps.length < MAX_STEPS ? [...steps, { id: idGen(), text: text.trim() }] : steps);
export const editStepIn = (steps: Step[], id: string, text: string): Step[] => steps.map((s) => (s.id === id ? { ...s, text } : s));
export const removeStepFrom = (steps: Step[], id: string): Step[] => steps.filter((s) => s.id !== id);
export const moveStepIn = (steps: Step[], id: string, dir: -1 | 1): Step[] => {
  const i = steps.findIndex((s) => s.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= steps.length) return steps;
  const out = [...steps]; [out[i], out[j]] = [out[j], out[i]]; return out;
};

/* ---------- XP: modest, once per completion, only for today ---------- */
const spentOn = (d: Daily, date: string) => Object.values(d.xp).reduce((a, e) => a + (e.date === date ? e.xp : 0), 0);
/** Records the completion in the ledger and returns the XP given. Past days, repeats, and anything over the small daily cap earn 0. */
function award(d: Daily, key: string, kind: 'habit' | 'routine', name: string, date: string, base: number, now: number): { xp: Record<string, XpEntry>; gained: number } {
  if (date !== ymd(now) || d.xp[key]) return { xp: d.xp, gained: 0 };
  const gained = Math.max(0, Math.min(base, DAILY_XP_CAP - spentOn(d, date)));
  return { xp: { ...d.xp, [key]: { xp: gained, date, kind, name } }, gained };
}
export const habitXp = (d?: Daily) => (d ? Object.values(d.xp).reduce((a, e) => a + e.xp, 0) : 0);
export const xpByKind = (d?: Daily) => ({ habit: d ? Object.values(d.xp).filter((e) => e.kind === 'habit').reduce((a, e) => a + e.xp, 0) : 0, routine: d ? Object.values(d.xp).filter((e) => e.kind === 'routine').reduce((a, e) => a + e.xp, 0) : 0 });

/* ---------- marking things done / skipped ---------- */
export function setHabitDone(d: Daily, id: string, date: string, done: boolean, now: number): Out {
  const h = d.habits.find((x) => x.id === id && active(x)); if (!h) return { ok: false, error: 'not_found' };
  const bad = checkDate(date, now); if (bad) return { ok: false, error: bad };
  if (!scheduledOn(h, date)) return { ok: false, error: 'not_scheduled' };
  const k = hk(date, id), dn = { ...d.done }, sk = { ...d.skipped };
  if (!done) { delete dn[k]; return { ok: true, xp: 0, daily: { ...d, done: dn } }; }
  dn[k] = true; delete sk[k];
  const a = award(d, k, 'habit', h.name, date, HABIT_XP, now);
  return { ok: true, xp: a.gained, daily: { ...d, done: dn, skipped: sk, xp: a.xp } };
}
export function setHabitSkipped(d: Daily, id: string, date: string, skip: boolean, now: number): Out {
  const h = d.habits.find((x) => x.id === id && active(x)); if (!h) return { ok: false, error: 'not_found' };
  const bad = checkDate(date, now); if (bad) return { ok: false, error: bad };
  if (!scheduledOn(h, date)) return { ok: false, error: 'not_scheduled' };
  const k = hk(date, id), dn = { ...d.done }, sk = { ...d.skipped };
  if (skip) { sk[k] = true; delete dn[k]; } else delete sk[k];
  return { ok: true, xp: 0, daily: { ...d, done: dn, skipped: sk } };
}
export const stepsDone = (d: Daily, r: Routine, date: string) => (d.steps[rk(date, r.id)] ?? []).filter((id) => r.steps.some((s) => s.id === id));
export const routineComplete = (d: Daily, r: Routine, date: string) => r.steps.length > 0 && stepsDone(d, r, date).length === r.steps.length;
export function toggleStep(d: Daily, rid: string, stepId: string, date: string, now: number): Out {
  const r = d.routines.find((x) => x.id === rid && active(x)); if (!r) return { ok: false, error: 'not_found' };
  if (!r.steps.some((s) => s.id === stepId)) return { ok: false, error: 'step_not_found' };
  const bad = checkDate(date, now); if (bad) return { ok: false, error: bad };
  if (!scheduledOn(r, date)) return { ok: false, error: 'not_scheduled' };
  const k = rk(date, rid), cur = stepsDone(d, r, date);
  const next = cur.includes(stepId) ? cur.filter((x) => x !== stepId) : [...cur, stepId];
  const sk = { ...d.skipped }; delete sk[k];
  let nd: Daily = { ...d, steps: { ...d.steps, [k]: next }, skipped: sk }, xp = 0;
  const completed = routineComplete(nd, r, date);
  if (completed) { const a = award(nd, k, 'routine', r.name, date, ROUTINE_XP, now); nd = { ...nd, xp: a.xp }; xp = a.gained; }
  return { ok: true, xp, completed, daily: nd };
}
/** Clears the day's ticks (e.g. to start again). XP already counted is never removed or given again. */
export function resetRoutine(d: Daily, rid: string, date: string, now: number): Out {
  const r = d.routines.find((x) => x.id === rid && active(x)); if (!r) return { ok: false, error: 'not_found' };
  const bad = checkDate(date, now); if (bad) return { ok: false, error: bad };
  const steps = { ...d.steps }; delete steps[rk(date, rid)];
  return { ok: true, xp: 0, daily: { ...d, steps } };
}
export function setRoutineSkipped(d: Daily, rid: string, date: string, skip: boolean, now: number): Out {
  const r = d.routines.find((x) => x.id === rid && active(x)); if (!r) return { ok: false, error: 'not_found' };
  const bad = checkDate(date, now); if (bad) return { ok: false, error: bad };
  if (!scheduledOn(r, date)) return { ok: false, error: 'not_scheduled' };
  const sk = { ...d.skipped }; const k = rk(date, rid); if (skip) sk[k] = true; else delete sk[k];
  return { ok: true, xp: 0, daily: { ...d, skipped: sk } };
}

/* ---------- states, progress, history ---------- */
export type State = 'done' | 'partial' | 'skipped' | 'open' | 'off';
export const habitState = (d: Daily, h: Habit, date: string): State | null => !existsOn(h, date) ? null : d.done[hk(date, h.id)] ? 'done' : d.skipped[hk(date, h.id)] ? 'skipped' : scheduledOn(h, date) ? 'open' : 'off';
export const routineState = (d: Daily, r: Routine, date: string): State | null => {
  if (!existsOn(r, date)) return null;
  if (routineComplete(d, r, date)) return 'done';
  if (d.skipped[rk(date, r.id)]) return 'skipped';
  if (stepsDone(d, r, date).length > 0) return 'partial';
  return scheduledOn(r, date) ? 'open' : 'off';
};
export const routineRelevantNow = (r: Routine, hour: number) => r.window === 'anytime' || (r.window === 'morning' ? hour < 15 : hour >= 15);
/** Today's list. With an hour given, morning routines show before 3 pm and evening routines from 3 pm. */
export function todayItems(d: Daily, date: string, hour?: number) {
  return {
    habits: d.habits.filter((h) => active(h) && scheduledOn(h, date)),
    routines: d.routines.filter((r) => active(r) && scheduledOn(r, date) && (hour === undefined || routineRelevantNow(r, hour))),
  };
}
export function dayProgress(d: Daily, date: string, hour?: number) {
  const it = todayItems(d, date, hour);
  const states = [...it.habits.map((h) => habitState(d, h, date)), ...it.routines.map((r) => routineState(d, r, date))];
  const done = states.filter((s) => s === 'done').length, skipped = states.filter((s) => s === 'skipped').length, total = states.length;
  const base = total - skipped;
  return { total, done, skipped, remaining: Math.max(0, total - done - skipped), pct: base > 0 ? done / base : 0, ...it };
}
export type Entry = { kind: 'habit' | 'routine'; id: string; name: string; state: State; removed: boolean; steps?: string };
/** Everything that existed on a date and what happened to it. Not-scheduled items are included with state "off". */
export function dayEntries(d: Daily, date: string): Entry[] {
  const out: Entry[] = [];
  for (const h of d.habits) { const s = habitState(d, h, date); if (s) out.push({ kind: 'habit', id: h.id, name: h.name, state: s, removed: !!h.deletedAt }); }
  for (const r of d.routines) { const s = routineState(d, r, date); if (s) out.push({ kind: 'routine', id: r.id, name: r.name, state: s, removed: !!r.deletedAt, steps: `${stepsDone(d, r, date).length} of ${r.steps.length} steps` }); }
  return out;
}
export type Cell = 'future' | 'none' | 'complete' | 'some' | 'skipped' | 'open';
export function dayCell(d: Daily, date: string, now: number): { date: string; cell: Cell; scheduled: number; done: number; skipped: number } {
  const e = dayEntries(d, date).filter((x) => x.state !== 'off');
  const done = e.filter((x) => x.state === 'done').length, skipped = e.filter((x) => x.state === 'skipped').length, partial = e.filter((x) => x.state === 'partial').length;
  const cell: Cell = date > ymd(now) ? 'future' : e.length === 0 ? 'none' : done > 0 && done + skipped === e.length ? 'complete' : done > 0 || partial > 0 ? 'some' : skipped === e.length ? 'skipped' : 'open';
  return { date, cell, scheduled: e.length, done, skipped };
}
export function monthDays(y: number, m0: number): string[] { const n = new Date(y, m0 + 1, 0).getDate(); return Array.from({ length: n }, (_, i) => `${y}-${pad(m0 + 1)}-${pad(i + 1)}`); }
export function monthTotals(d: Daily, y: number, m0: number) {
  const p = `${y}-${pad(m0 + 1)}-`;
  return { habitCheckIns: Object.keys(d.done).filter((k) => k.startsWith('h|' + p)).length,
    routinesDone: d.routines.reduce((a, r) => a + monthDays(y, m0).filter((dt) => routineComplete(d, r, dt)).length, 0),
    skipped: Object.keys(d.skipped).filter((k) => k.slice(2).startsWith(p)).length };
}

/* ---------- achievements (no streaks, no deadlines) ---------- */
export function dailyAchievements(d?: Daily): string[] {
  if (!d) return [];
  const out: string[] = [], n = Object.keys(d.done).length;
  if (n >= 1) out.push('first_habit');
  if (n >= 20) out.push('habit_builder');
  if (Object.keys(d.steps).some((k) => { const [, , id] = k.split('|'); const r = d.routines.find((x) => x.id === id); return !!r && r.steps.length > 0 && r.steps.every((s) => d.steps[k].includes(s.id)); })) out.push('first_routine');
  return out;
}

/* ---------- starter ideas (no numbers, no targets) ---------- */
export const STARTER_HABITS = [
  { name: 'Read', description: 'A few pages whenever suits you' }, { name: 'Journal', description: 'Write a few lines about your day' }, { name: 'Stretch', description: 'Gentle and easy' },
  { name: 'Tidy a space', description: 'One small area is enough' }, { name: 'Take a break from screens', description: 'Look away and rest your eyes' }, { name: 'Drink some water', description: '' }, { name: 'Step outside', description: 'Fresh air counts' },
];
export const STARTER_ROUTINES: { name: string; window: Window; steps: string[] }[] = [
  { name: 'Morning routine', window: 'morning', steps: ['Open the curtains', 'Drink some water', 'Stretch', 'Think about the day ahead'] },
  { name: 'Evening routine', window: 'evening', steps: ['Tidy a space', 'Take a break from screens', 'Jot down a few thoughts', 'Get things ready for tomorrow'] },
];
