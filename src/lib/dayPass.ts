// A one-time pass the owner gave for one day: the plan that day was far too long. It ticks the day and opens the apps.
// It is not a skip button: only the days listed here, only for a session of 10 or more exercises. No XP, no made-up sets,
// and nothing is posted to friends.
import type { Data, Programme } from '../store';
export const PASS_DAYS = ['2026-12-28'];
export const PASS_MIN_EXERCISES = 10;
type D = Pick<Data, 'workouts' | 'programme' | 'programmeBackup' | 'dayPass'>;

const sizeOn = (p: Programme | null | undefined, day: string) => { const [y, m, d] = day.split('-').map(Number); return p?.days[(new Date(y, m - 1, d).getDay() + 6) % 7]?.items.length ?? 0; };
/** Done for the day: the whole workout was finished, or that day's pass was used. */
export const doneOn = (d: Pick<Data, 'workouts' | 'dayPass'>, day: string) => d.workouts.some((w) => w.status === 'completed' && w.date === day) || !!d.dayPass?.[day];
/** The plan replaced earlier today counts too, so switching to a shorter plan first does not take the pass away. */
export const passOffered = (d: D, day: string) => PASS_DAYS.includes(day) && !doneOn(d, day) && Math.max(sizeOn(d.programme, day), sizeOn(d.programmeBackup, day)) >= PASS_MIN_EXERCISES;
