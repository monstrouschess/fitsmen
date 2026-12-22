import type { Data, SaveResult, SetLog, WorkoutDraft, WorkoutRecord } from '../store';
import { habitXp, xpByKind } from './daily';

export const SET_XP = 5, COMPLETE_XP = 50, PR_XP = 25;
const need = (l: number) => 100 + 50 * (l - 1); // XP needed to go from level l to l+1
export function levelInfo(xp: number) {
  let level = 1, floor = 0;
  while (xp >= floor + need(level)) { floor += need(level); level++; }
  return { level, into: xp - floor, needed: need(level), pct: (xp - floor) / need(level) };
}
/** 21 ranks, numbered 0 to 20: one per level until level 21, after which you stay GOAT. Ranks never go down. */
export const LADDER = ['Dog', 'Alley Cat', 'Rabbit', 'Fox', 'Wolf Pup', 'Wolf', 'Boar', 'Panther', 'Bull', 'Rhino', 'Bear', 'Gorilla', 'Tiger', 'Lion', 'Mammoth', 'Kraken', 'Griffin', 'Phoenix', 'Dragon', 'Titan', 'GOAT'];
export const MAX_RANK = LADDER.length - 1;
export const rankNumber = (level: number) => Math.max(0, Math.min(MAX_RANK, Math.floor(level) - 1));
export const rankFor = (level: number) => LADDER[rankNumber(level)];
export const totalXp = (w: WorkoutRecord[]) => w.reduce((a, r) => a + r.xp, 0); // workout XP only
/** All XP: workouts plus habits and routines. Kept as separate sources so history can tell them apart. */
/** Bonus XP (for example duel wins), keyed so each one is paid once. */
export const bonusTotal = (b?: Record<string, number>) => Object.values(b ?? {}).reduce((a, v) => a + (Number.isFinite(v) && v > 0 ? Math.min(v, 100) : 0), 0);
export const xpTotal = (d: { workouts: WorkoutRecord[]; daily?: Data['daily']; bonusXp?: Record<string, number> }) => totalXp(d.workouts) + habitXp(d.daily) + bonusTotal(d.bonusXp);
export const xpBreakdown = (d: { workouts: WorkoutRecord[]; daily?: Data['daily'] }) => ({ workouts: totalXp(d.workouts), habits: xpByKind(d.daily).habit, routines: xpByKind(d.daily).routine });

const pad = (n: number) => String(n).padStart(2, '0');
export const dateStr = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number); const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return dateStr(dt.getTime());
}
const val = (s: SetLog) => s.reps ?? s.seconds ?? 0;
const unit = (s: SetLog) => (s.reps !== undefined ? 'reps' : 's');
export const done = (w: WorkoutRecord[]) => w.filter((r) => r.status === 'completed');

/** Best single set per exercise across saved records. */
export function bests(records: WorkoutRecord[]) {
  const m = new Map<string, { id: string; name: string; value: number; unit: string; date: string }>();
  for (const r of records) for (const e of r.exercises) for (const s of e.sets) {
    const cur = m.get(e.id);
    if (!cur || val(s) > cur.value) m.set(e.id, { id: e.id, name: e.name, value: val(s), unit: unit(s), date: r.date });
  }
  return [...m.values()];
}
/** A personal record means beating an earlier saved best. The first time you do an exercise sets a baseline, not a PR. */
export function detectPrs(exs: WorkoutDraft['exercises'], prior: WorkoutRecord[]): string[] {
  const before = new Map(bests(prior).map((b) => [b.id, b.value]));
  return exs.filter((e) => before.has(e.id) && Math.max(0, ...e.sets.map(val)) > before.get(e.id)!).map((e) => e.id);
}
export function buildRecord(d: WorkoutDraft, prior: WorkoutRecord[]): WorkoutRecord {
  const sets = d.exercises.reduce((a, e) => a + e.sets.length, 0);
  const prs = detectPrs(d.exercises, prior);
  const xp = sets * SET_XP + (d.status === 'completed' ? COMPLETE_XP : 0) + prs.length * PR_XP;
  return { ...d, date: dateStr(d.startedAt), durationSec: Math.max(0, Math.round((d.endedAt - d.startedAt) / 1000)), setsCompleted: sets, xp, prs };
}

export type Achievement = { id: string; name: string; desc: string; icon: string };
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_workout', name: 'First Workout', desc: 'Complete your first workout', icon: 'barbell' },
  { id: 'first_week', name: 'First Week Completed', desc: 'Complete 3 workouts in one week', icon: 'calendar' },
  { id: 'five_workouts', name: 'Five Workouts', desc: 'Complete 5 workouts', icon: 'star' },
  { id: 'first_pr', name: 'First Personal Record', desc: 'Beat an earlier best on an exercise', icon: 'trophy' },
  { id: 'consistency', name: 'Consistency Milestone', desc: 'Train in 4 different weeks (breaks are fine)', icon: 'leaf' },
  { id: 'programme_completed', name: 'Programme Completed', desc: 'Finish every scheduled session in one week', icon: 'ribbon' },
  { id: 'first_habit', name: 'First Habit Check-in', desc: 'Mark a habit as done', icon: 'checkmark-circle' },
  { id: 'habit_builder', name: 'Habit Builder', desc: 'Complete 20 habit check-ins in total, at your own pace', icon: 'sparkles' },
  { id: 'first_routine', name: 'Routine Complete', desc: 'Finish every step of a routine', icon: 'sunny' },
  { id: 'ten_workouts', name: 'Ten Workouts', desc: 'Complete 10 workouts', icon: 'medal' },
  { id: 'hundred_sets', name: 'Hundred Sets', desc: 'Finish 100 sets in total, at any pace', icon: 'layers' },
  { id: 'twentyfive_workouts', name: 'Twenty-Five Workouts', desc: 'Complete 25 workouts', icon: 'flame' },
  { id: 'ten_weeks', name: 'Ten Active Weeks', desc: 'Train in 10 different weeks (breaks are fine)', icon: 'planet' },
  { id: 'fifty_workouts', name: 'Fifty Workouts', desc: 'Complete 50 workouts', icon: 'diamond' },
];
/** How far along a locked badge is, for the gallery ("3 of 5"). Null when it is a one-off with nothing to count. */
export function badgeProgress(id: string, records: WorkoutRecord[], habitCheckIns = 0): { have: number; need: number } | null {
  const c = done(records);
  const weeks = new Set(c.map((r) => weekStart(r.date))).size;
  const bestWeek = Math.max(0, ...[...c.reduce((m, r) => m.set(weekStart(r.date), (m.get(weekStart(r.date)) ?? 0) + 1), new Map<string, number>()).values()]);
  const sets = records.reduce((a, r) => a + r.setsCompleted, 0);
  const n: Record<string, [number, number]> = {
    first_week: [bestWeek, 3], five_workouts: [c.length, 5], ten_workouts: [c.length, 10], twentyfive_workouts: [c.length, 25], fifty_workouts: [c.length, 50],
    consistency: [weeks, 4], ten_weeks: [weeks, 10], hundred_sets: [sets, 100], habit_builder: [habitCheckIns, 20],
  };
  const p = n[id];
  return p ? { have: Math.min(p[0], p[1]), need: p[1] } : null;
}
export function evaluateAchievements(records: WorkoutRecord[], d: Pick<Data, 'days' | 'restDays'>): string[] {
  const c = done(records);
  const weeks = new Map<string, WorkoutRecord[]>();
  for (const r of c) weeks.set(weekStart(r.date), [...(weeks.get(weekStart(r.date)) ?? []), r]);
  const rest = restOf(d);
  const train = [0, 1, 2, 3, 4, 5, 6].filter((i) => !rest.includes(i));
  const out: string[] = [];
  if (c.length >= 1) out.push('first_workout');
  if ([...weeks.values()].some((w) => w.length >= 3)) out.push('first_week');
  if (c.length >= 5) out.push('five_workouts');
  if (records.some((r) => r.prs.length > 0)) out.push('first_pr');
  if (weeks.size >= 4) out.push('consistency');
  if (train.length > 0 && [...weeks.values()].some((w) => train.every((i) => w.some((r) => r.programmeDay === i)))) out.push('programme_completed');
  if (c.length >= 10) out.push('ten_workouts');
  if (c.length >= 25) out.push('twentyfive_workouts');
  if (c.length >= 50) out.push('fifty_workouts');
  if (weeks.size >= 10) out.push('ten_weeks');
  if (records.reduce((a, r) => a + r.setsCompleted, 0) >= 100) out.push('hundred_sets');
  return out;
}
function restOf(d: Pick<Data, 'days' | 'restDays'>): number[] {
  const need = Math.max(0, 7 - d.days); const r = d.restDays.slice(0, need);
  for (const x of [6, 3, 2, 5, 1, 4, 0]) if (r.length < need && !r.includes(x)) r.push(x);
  return r;
}

/** Pure save: returns null for duplicates or empty workouts. Never mutates the input. */
export function applyWorkout(data: Data, draft: WorkoutDraft): { data: Data; result: SaveResult } | null {
  if (data.workouts.some((w) => w.id === draft.id)) return null;
  if (draft.exercises.every((e) => e.sets.length === 0)) return null;
  const record = buildRecord({ ...draft, exercises: draft.exercises.filter((e) => e.sets.length) }, data.workouts);
  const workouts = [...data.workouts, record];
  const unlocked = evaluateAchievements(workouts, data).filter((id) => !data.achievements[id]);
  return {
    data: { ...data, workouts, achievements: { ...data.achievements, ...Object.fromEntries(unlocked.map((id) => [id, record.date])) } },
    result: { record, levelBefore: levelInfo(xpTotal(data)).level, levelAfter: levelInfo(xpTotal({ ...data, workouts })).level, newAchievements: unlocked },
  };
}

export function weekActivity(records: WorkoutRecord[], start: string) {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const [y, m, d] = start.split('-').map(Number); const day = dateStr(new Date(y, m - 1, d + i).getTime());
    const rs = records.filter((r) => r.date === day);
    return { day, sets: rs.reduce((a, r) => a + r.setsCompleted, 0), workouts: rs.filter((r) => r.status === 'completed').length };   // a day only counts when a whole workout was finished; sets from ended-early runs still show
  });
}
export function weeklyCounts(records: WorkoutRecord[], today: string, n = 8) {
  const [y, m, d] = weekStart(today).split('-').map(Number); const c = done(records);
  return Array.from({ length: n }, (_, k) => { const s = dateStr(new Date(y, m - 1, d - 7 * (n - 1 - k)).getTime()); return { start: s, count: c.filter((r) => weekStart(r.date) === s).length }; });
}
export function stats(records: WorkoutRecord[]) {
  return { completed: done(records).length, partial: records.length - done(records).length, sets: records.reduce((a, r) => a + r.setsCompleted, 0),
    minutes: Math.round(records.reduce((a, r) => a + r.durationSec, 0) / 60), weeksTrained: new Set(done(records).map((r) => weekStart(r.date))).size, xp: totalXp(records) };
}
const fmtSet = (e: WorkoutRecord['exercises'][0]) => `${e.name} ${e.sets.map((s) => (s.reps ?? s.seconds + 's')).join('/')}`;
export const describeRecord = (r: WorkoutRecord) => r.exercises.map(fmtSet).join(', ');

/** What the AI coach is allowed to know. Everything is derived from saved records only. */
export function coachHistory(data: Data, now = Date.now()) {
  const w = data.workouts ?? [];
  if (!w.length) return { completedWorkouts: 'not recorded yet', exerciseHistory: 'not recorded yet', personalRecords: 'not recorded yet', note: 'No workouts are recorded yet. Say there is not enough recorded information yet.' };
  const s = stats(w); const all = xpTotal(data); const info = levelInfo(all); const today = dateStr(now);
  return {
    completedWorkouts: s.completed, partialWorkouts: s.partial, totalSetsLogged: s.sets, totalMinutes: s.minutes, weeksTrained: s.weeksTrained,
    completedThisWeek: done(w).filter((r) => weekStart(r.date) === weekStart(today)).length, completedToday: done(w).some((r) => r.date === today),
    level: info.level, rank: rankFor(info.level), totalXp: all, workoutXp: s.xp, habitAndRoutineXp: all - s.xp, achievementsUnlocked: ACHIEVEMENTS.filter((a) => data.achievements?.[a.id]).map((a) => a.name),
    setsCountedByCamera: w.reduce((a, r) => a + r.exercises.reduce((b, e) => b + e.sets.filter((x) => x.source === 'camera').length, 0), 0), bestRecordedSets: bests(w).map((b) => `${b.name}: ${b.value} ${b.unit}`),
    personalRecordsBeaten: w.filter((r) => r.prs.length).length ? w.filter((r) => r.prs.length).map((r) => `${r.date}: ${r.prs.join(', ')}`) : 'none recorded yet',
    recentWorkouts: [...w].sort((a, b) => b.startedAt - a.startedAt).slice(0, 10).map((r) => ({ date: r.date, name: r.name, status: r.status, minutes: Math.round(r.durationSec / 60), xp: r.xp, done: describeRecord(r).slice(0, 220) })),
  };
}

/** Weekly goal ring: training days done this week against the days chosen in setup. */
export function weeklyGoal(done: number, days: number) {
  const goal = Math.max(1, Math.min(7, days || 3));
  return { done, goal, pct: Math.min(1, done / goal), met: done >= goal };
}
