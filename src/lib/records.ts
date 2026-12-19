// PR Zone: personal records derived ONLY from genuinely saved workout sets. Nothing is invented, and a first-ever result is a
// baseline ("first recorded"), never labelled a personal record.
import type { WorkoutRecord } from '../store';
import { getExercise } from './library';
import { CATEGORY_LABEL, type Category } from '../data/library';

export type Source = 'camera' | 'manual';
export type Point = { date: string; value: number; source: Source; workoutId: string; workoutName: string; isRecord: boolean; previous?: number };
export type ExerciseRecord = { id: string; name: string; unit: 'reps' | 's'; category: Category | 'other'; best: Point; history: Point[]; sets: number; recordCount: number; lastDone: string; cameraSets: number; manualSets: number };
export const CATEGORY_ORDER: (Category | 'other')[] = ['upper', 'lower', 'core', 'full', 'recovery', 'other'];
export const categoryName = (c: Category | 'other') => (c === 'other' ? 'Your own exercises' : CATEGORY_LABEL[c]);

/** Walks saved workouts in time order. A point is a "record" only when it beats an earlier saved best. History lists every new best. */
export function exerciseRecords(workouts: WorkoutRecord[]): ExerciseRecord[] {
  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);
  const m = new Map<string, ExerciseRecord>();
  for (const w of sorted) for (const ex of w.exercises) for (const s of ex.sets) {
    const value = s.reps ?? s.seconds; if (value === undefined || !(value > 0)) continue;
    const unit: 'reps' | 's' = s.reps !== undefined ? 'reps' : 's'; const source: Source = s.source === 'camera' ? 'camera' : 'manual';
    let r = m.get(ex.id);
    const pt = (isRecord: boolean, previous?: number): Point => ({ date: w.date, value, source, workoutId: w.id, workoutName: w.name, isRecord, previous });
    if (!r) { const info = getExercise(ex.id); const p = pt(false); r = { id: ex.id, name: ex.name, unit, category: info?.category ?? 'other', best: p, history: [p], sets: 0, recordCount: 0, lastDone: w.date, cameraSets: 0, manualSets: 0 }; m.set(ex.id, r); }
    else if (value > r.best.value) { const p = pt(true, r.best.value); r.best = p; r.history.push(p); r.recordCount++; }
    r.sets++; r.lastDone = w.date > r.lastDone ? w.date : r.lastDone; if (source === 'camera') r.cameraSets++; else r.manualSets++;
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export function byCategory(list: ExerciseRecord[]) { return CATEGORY_ORDER.map((c) => ({ category: c, items: list.filter((x) => x.category === c) })).filter((g) => g.items.length); }
/** Records set in one workout, with the previous best, for the "new personal record" message. */
export function recordsIn(workout: WorkoutRecord, all: WorkoutRecord[]): { id: string; name: string; value: number; unit: 'reps' | 's'; previous: number; source: Source }[] {
  const upTo = all.filter((w) => w.startedAt <= workout.startedAt);
  return exerciseRecords(upTo).flatMap((r) => r.history.filter((p) => p.isRecord && p.workoutId === workout.id).slice(-1).map((p) => ({ id: r.id, name: r.name, value: p.value, unit: r.unit, previous: p.previous!, source: p.source })));
}
export const latestRecords = (all: WorkoutRecord[], n = 3) => exerciseRecords(all).flatMap((r) => r.history.filter((p) => p.isRecord).map((p) => ({ ...p, id: r.id, name: r.name, unit: r.unit }))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, n);
export const fmtValue = (v: number, unit: 'reps' | 's') => (unit === 'reps' ? `${v} reps` : `${v} s`);
