import { exercises as lib } from '../data/exercises';
import { DAYS, rankIntensity, restDays } from './plan';
import { coachHistory } from './progress';
import { addDays, dayProgress, daysText, emptyDaily, ymd } from './daily';
import { isCustomId, itemAmount, itemName } from './programmeItems';
import { fixItem } from './holds';
import type { Data, DayPlan } from '../store';
import { ageFrom, calorieRange, parseHeightCm, parseWeightKg } from './calories';

export type Proposal = { summary: string; reason: string; days: (DayPlan | null)[]; status: 'pending' | 'applied' | 'declined' };
export const STARTERS = ['Explain my programme', "What can I swap in today's workout?", 'Why do rest days matter?', 'Give me a balanced meal-prep idea', 'How do I stay consistent?'];

export const describeDay = (d: DayPlan | null | undefined) => (d ? d.items.map((i) => `${itemName(i)} ${itemAmount(i)}`).join(', ') : 'Rest day');
const ownCustom = (d: Data) => { const m = new Map<string, { id: string; name: string; timed: boolean; equipment: string }>(); for (const day of d.programme?.days ?? []) for (const i of day?.items ?? []) if (isCustomId(i.id)) m.set(i.id, { id: i.id, name: itemName(i), timed: fixItem(i).seconds !== undefined, equipment: 'none' }); return [...m.values()]; };

/** The server refuses more than 12,000 characters. Long plans and lots of history went over it, and every message failed. */
export const CONTEXT_MAX = 11_000;
export function buildContext(d: Data) { return fitContext(fullContext(d)); }
/** Makes the coach's data fit: shorter plan lines first, then fewer old workouts, then only the user's own exercises plus the basics. */
export function fitContext<T extends ReturnType<typeof fullContext>>(c: T, max = CONTEXT_MAX): T {
  const size = (x: unknown) => JSON.stringify(x).length; let out: any = c;
  if (size(out) > max && typeof out.programme === 'object') out = { ...out, programme: { ...out.programme, days: out.programme.days.map((x: any) => x && { day: x.day, title: x.title, exercises: x.exercises.map((e: any) => `${e.name} (${e.id}) ${e.sets}x${e.reps ?? `${e.seconds}s`}`) }) } };
  while (size(out) > max) {
    const key = Object.keys(out.history).filter((k) => Array.isArray(out.history[k]) && out.history[k].length > 1).sort((a, b) => size(out.history[b]) - size(out.history[a]))[0]; if (!key) break;
    out = { ...out, history: { ...out.history, [key]: out.history[key].slice(0, Math.floor(out.history[key].length / 2)) } };
  }
  if (size(out) > max) { const more = new Set(lib.filter((e) => e.more).map((e) => e.id)); out = { ...out, allowedExercises: out.allowedExercises.filter((e: any) => !more.has(e.id)) }; }
  return out;
}
/** Only what is actually saved. Completed workouts and PRs are explicitly marked as not recorded. */
function fullContext(d: Data) {
  const rest = restDays(d.days, d.restDays);
  const pool = lib.filter((e) => !e.recovery || true).filter((e) => !e.equip || d.equipment.includes(e.equip));
  return {
    profile: { callThemBy: d.name?.trim() || 'not given', age: d.age || 'not given', heightCm: d.heightCm || 'not given', weightKg: d.weightKg || 'not given', experience: d.experience, limitations: d.limitations.trim() || 'none entered',
      goals: [...d.goals, ...(d.customGoal.trim() ? [d.customGoal.trim()] : [])], trainingPlace: d.env, equipment: d.equipment.length ? d.equipment : ['no equipment'],
      sessionMinutes: d.duration, exercisePreferences: d.preferences.trim() || 'none entered',
      rank: (() => { const r = rankIntensity(d); return { name: r.name, number: r.rank, of: 20, planIntensity: r.pct ? `about ${r.pct}% more reps and longer holds than a fresh start at this experience` : 'standard for this experience' }; })() },
    schedule: DAYS.map((n, i) => ({ day: n, type: rest.includes(i) ? 'rest' : 'workout', reminder: d.reminders[i] })),
    restDayIndexes: rest,
    programme: d.programme ? { source: d.programme.source, days: d.programme.days.map((p, i) => (p ? { day: DAYS[i], title: p.title, exercises: p.items.map(fixItem).map((it) => ({ id: it.id, name: itemName(it), sets: it.sets, reps: it.reps, seconds: it.seconds, ...(it.each ? { each: it.each } : {}) })) } : null)) } : 'no approved programme yet',
    history: coachHistory(d),
    habitsAndRoutines: habitsContext(d),
    foodRange: foodRangeContext(d),
    allowedExercises: [...pool.map((e) => ({ id: e.id, name: e.name, timed: e.seconds !== undefined, equipment: e.equip ?? 'none' })), ...ownCustom(d)],
  };
}

/** The daily calorie range the Food tab shows, so the coach can explain it (never change it). */
function foodRangeContext(d: Data) {
  const age = d.birthDate ? ageFrom(d.birthDate, ymd(Date.now())) : (Number(d.age) || null);
  const h = parseHeightCm(d.heightCm), w = parseWeightKg(d.weightKg);
  const r = h && w ? calorieRange({ age, sex: d.sex, heightCm: h, weightKg: w, days: d.days, minutes: d.duration }) : null;
  return r ? { minKcal: r.min, upperLimitKcal: r.max, focus: r.focus, note: 'Shown on the Food tab. The first number is what to reach; the second is an upper limit, not a target.' } : 'not shown (height, weight or birthdate missing)';
}

/** Client-side re-check before anything touches the saved programme. */
export function proposalIsApplicable(p: Proposal, d: Data): boolean {
  const rest = restDays(d.days, d.restDays); const own = new Set(ownCustom(d).map((x) => x.id));
  return p.days.length === 7 && p.days.every((day, i) => (rest.includes(i) ? day === null : !!day && day.items.length > 0 && day.items.every((it) => lib.some((e) => e.id === it.id) || own.has(it.id))));
}
export function changedDays(p: Proposal, d: Data): { day: string; before: string; after: string }[] {
  const days = hydrateDays(p.days, d);   // restore the user's own exercise names first, so the card only shows real changes
  return DAYS.flatMap((n, i) => {
    const before = describeDay(d.programme?.days[i]); const after = describeDay(days[i]);
    return before === after ? [] : [{ day: n, before, after }];
  });
}

/** Optional habits/routines, summarised. Only what is saved; "none set up" otherwise. */
function habitsContext(d: Data) {
  const dl = d.daily ?? emptyDaily; const hs = dl.habits.filter((h) => !h.deletedAt), rs = dl.routines.filter((r) => !r.deletedAt);
  if (!hs.length && !rs.length) return 'none set up';
  const t = ymd(Date.now()), p = dayProgress(dl, t), since = addDays(t, -6);
  return { habits: hs.slice(0, 12).map((h) => ({ name: h.name, days: daysText(h.days) })), routines: rs.slice(0, 8).map((r) => ({ name: r.name, appears: r.window, steps: r.steps.length, days: daysText(r.days) })),
    today: { scheduled: p.total, done: p.done, skipped: p.skipped }, habitCheckInsLast7Days: Object.keys(dl.done).filter((k) => k.startsWith('h|') && k.split('|')[1] >= since).length };
}

/** A proposal only carries ids, sets and reps. Put back the user's own exercise names and rest times so nothing from their plan is lost. */
export function hydrateDays(days: (DayPlan | null)[], d: Data): (DayPlan | null)[] {
  const known = new Map<string, { name?: string; rest?: number; each?: 'leg' | 'side' | 'arm' }>();
  for (const day of d.programme?.days ?? []) for (const i of day?.items ?? []) if (!known.has(i.id)) known.set(i.id, { name: i.name, rest: i.rest, each: i.each });
  return days.map((day) => (day ? { ...day, items: day.items.map((it) => { const k = known.get(it.id); return { ...it, ...(it.name === undefined && k?.name ? { name: k.name } : {}), ...(it.rest === undefined && k?.rest !== undefined ? { rest: k.rest } : {}), ...(it.each === undefined && k?.each ? { each: k.each } : {}) }; }) } : day));
}
