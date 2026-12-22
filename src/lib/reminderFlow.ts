// Pure reminder + snooze logic (no React Native imports) so it can be tested without a phone.
import { DAYS, fmt } from './plan';

export const MESSAGES = ['Time to get moving.', 'Your workout is waiting.', "Let's get today's session started.", 'Time to put in the work.', "You set this goal. Here's your chance."];
export const pickMessage = (now: number, dayIndex: number) => MESSAGES[(Math.floor(now / 86400000) + dayIndex) % MESSAGES.length];

/* ---------- scheduling ---------- */
export type NotifyApi = {
  permission(): Promise<'granted' | 'denied' | 'undetermined'>; request(): Promise<boolean>; cancel(id: string): Promise<void>;
  scheduleWeekly(s: WeeklySpec): Promise<void>; scheduleOnce(s: { id: string; at: number; title: string; body: string; data: Record<string, unknown> }): Promise<void>;
};
export type DayInfo = { dayIndex: number; time: string | null; title: string };
export type WeeklySpec = { id: string; weekday: number; hour: number; minute: number; title: string; body: string; data: { type: 'workout'; dayIndex: number } };

/** One weekly notification per workout day, each at its own time. Rest days (null time) get nothing. Monday=0 here; expo weekday 1=Sunday. */
export function weeklySpecs(days: DayInfo[], now = Date.now()): WeeklySpec[] {
  return days.filter((d) => d.time).map((d) => {
    const [hour, minute] = d.time!.split(':').map(Number);
    return { id: `workout-${d.dayIndex}`, weekday: ((d.dayIndex + 1) % 7) + 1, hour, minute, title: "It's workout time.", body: `${d.title} at ${fmt(d.time!)}. ${pickMessage(now, d.dayIndex)}`, data: { type: 'workout' as const, dayIndex: d.dayIndex } };
  });
}
/** Idempotent: every call cancels all 7 workout ids first, so repeats and edits never create duplicates. */
export async function syncWorkoutReminders(api: NotifyApi, days: DayInfo[], ask: boolean, now = Date.now()) {
  let perm = await api.permission();
  if (perm === 'undetermined' && ask) perm = (await api.request()) ? 'granted' : 'denied';
  for (let i = 0; i < 7; i++) await api.cancel(`workout-${i}`);
  if (perm === 'denied') return { status: 'denied' as const, scheduled: 0 };
  if (perm !== 'granted') return { status: 'not_asked' as const, scheduled: 0 };
  const specs = weeklySpecs(days, now);
  for (const s of specs) await api.scheduleWeekly(s);
  return { status: 'ok' as const, scheduled: specs.length };
}
/** Changes when times, workout names or the phone's time zone change, so we know to reschedule. */
export const signature = (days: DayInfo[], tz: string) => JSON.stringify({ d: days.map((x) => [x.dayIndex, x.time, x.title]), tz });
export const dayName = (i: number) => DAYS[i];

/* ---------- reminder / snooze state machine ---------- */
export type LockState = 'off' | 'unavailable' | 'pending' | 'active' | 'failed';
export type Snooze = { id: string; startedAt: number; endsAt: number; minutes: 5 | 10; dayIndex: number; lock: LockState };
export type Overlay = { screen: 'reminder' | 'confirm' | 'snoozing'; dayIndex: number; minutes?: 5 | 10; preview: boolean };
export type FlowState = { overlay: Overlay | null; snooze: Snooze | null; startRequested: boolean };
export type Effect = 'activate_lock' | 'release_lock' | 'schedule_return' | 'cancel_return' | 'persist';
export type Action =
  | { t: 'open'; dayIndex: number; preview?: boolean } | { t: 'start' } | { t: 'askSnooze'; minutes: 5 | 10 } | { t: 'cancelConfirm' }
  | { t: 'confirm'; now: number; lockWanted: boolean; lockAvailable: boolean } | { t: 'lockResult'; ok: boolean }
  | { t: 'expire'; now: number } | { t: 'endSnooze' } | { t: 'cancelAll' } | { t: 'dismiss' } | { t: 'recover'; now: number; snooze: Snooze | null } | { t: 'consumeStart' };

export const initialFlow: FlowState = { overlay: null, snooze: null, startRequested: false };
const back = (s: FlowState, dayIndex: number): FlowState => ({ ...s, snooze: null, overlay: { screen: 'reminder', dayIndex, preview: s.overlay?.preview ?? false } });

export function reduce(s: FlowState, a: Action): { state: FlowState; effects: Effect[] } {
  const same = { state: s, effects: [] as Effect[] };
  switch (a.t) {
    // No early way out (owner: "discipline is key"): while a snooze runs, a new reminder waits, and starting the workout
    // ends the snooze countdown but leaves the apps locked until the snooze time is up (the phone ends the lock by itself).
    case 'open': return s.snooze ? same : { state: { ...s, overlay: { screen: 'reminder', dayIndex: a.dayIndex, preview: !!a.preview } }, effects: [] };
    case 'start': return { state: { ...s, snooze: null, overlay: null, startRequested: !s.overlay?.preview }, effects: s.snooze ? ['cancel_return', 'persist'] : [] }; // starting never activates a lock
    case 'askSnooze': return s.overlay?.screen === 'reminder' && !s.snooze ? { state: { ...s, overlay: { ...s.overlay, screen: 'confirm', minutes: a.minutes } }, effects: [] } : same;
    case 'cancelConfirm': return s.overlay?.screen === 'confirm' ? { state: { ...s, overlay: { ...s.overlay, screen: 'reminder', minutes: undefined } }, effects: [] } : same;
    case 'confirm': {
      const o = s.overlay;
      if (!o || o.screen !== 'confirm' || !o.minutes || s.snooze) return same; // repeated taps do nothing
      const lock: LockState = a.lockWanted ? (a.lockAvailable ? 'pending' : 'unavailable') : 'off';
      const snooze: Snooze = { id: `s-${a.now}`, startedAt: a.now, endsAt: a.now + o.minutes * 60000, minutes: o.minutes, dayIndex: o.dayIndex, lock };
      return { state: { ...s, snooze, overlay: { ...o, screen: 'snoozing' } }, effects: ['schedule_return', ...(lock === 'pending' ? (['activate_lock'] as Effect[]) : []), 'persist'] };
    }
    case 'lockResult':
      if (!s.snooze) return a.ok ? { state: s, effects: ['release_lock'] } : same; // snooze already ended: undo a late activation
      return { state: { ...s, snooze: { ...s.snooze, lock: a.ok ? 'active' : 'failed' } }, effects: ['persist'] };
    case 'expire': return s.snooze && a.now >= s.snooze.endsAt ? { state: back(s, s.snooze.dayIndex), effects: ['release_lock', 'cancel_return', 'persist'] } : same;
    case 'endSnooze': return same;   // a snooze cannot be ended early
    case 'cancelAll': return s.snooze ? same : { state: { ...s, overlay: null }, effects: [] };
    case 'dismiss': return s.overlay?.screen === 'reminder' ? { state: { ...s, overlay: null }, effects: [] } : same;
    case 'recover':
      if (!a.snooze) return same;
      if (a.now < a.snooze.endsAt) return { state: { ...s, snooze: a.snooze, overlay: { screen: 'snoozing', dayIndex: a.snooze.dayIndex, minutes: a.snooze.minutes, preview: false } }, effects: [] };
      return { state: { ...s, snooze: null, overlay: { screen: 'reminder', dayIndex: a.snooze.dayIndex, preview: false } }, effects: ['release_lock', 'cancel_return', 'persist'] };
    case 'consumeStart': return { state: { ...s, startRequested: false }, effects: [] };
  }
}
export const remainingMs = (s: Snooze, now: number) => Math.max(0, s.endsAt - now);

/* ---------- Home: today's workout alarm ---------- */
/** "5 PM", "5:30 PM" from "17:00" / "17:30". */
export function time12(t: string): string {
  const [h, m] = t.split(':').map(Number); const hh = h % 12 || 12;
  return `${hh}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
export type AlarmStatus = { kind: 'done' | 'later' | 'passed' | 'next' | 'none'; title: string; detail: string | null };
/** Why the workout lock cannot work on this phone, or null when it can. */
export function workoutLockProblem(p: { available: boolean; usageAccess: boolean; overlay: boolean; apps: number }): { text: string; fix: 'update' | 'usage' | 'overlay' | 'apps' } | null {
  if (!p.available) return { text: 'Update FITSMEN so your apps lock at workout time.', fix: 'update' };
  if (!p.apps) return { text: 'Pick the apps to lock in Profile, Reminders & Distraction Lock.', fix: 'apps' };
  if (!p.usageAccess) return { text: 'Allow Usage access so your apps lock at workout time.', fix: 'usage' };
  if (!p.overlay) return { text: 'Allow Display over other apps for the workout screen and the lock.', fix: 'overlay' };
  return null;
}
/** What Home says about the workout alarm. Monday = 0. Rest days (null time) are skipped. Never pushy. */
export function alarmStatus(infos: DayInfo[], doneToday: boolean, now: Date, locked = false): AlarmStatus {
  const today = (now.getDay() + 6) % 7; const hm = now.getHours() * 60 + now.getMinutes();
  const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const next = (fromTomorrow: boolean): string | null => {
    for (let k = fromTomorrow ? 1 : 0; k < 8; k++) {
      const i = (today + k) % 7; const t = infos[i]?.time; if (!t) continue;
      if (k === 0 && mins(t) <= hm) continue;
      return `${k === 0 ? 'today' : k === 1 ? 'tomorrow' : DAYS[i]} at ${time12(t)}`;
    }
    return null;
  };
  const t = infos[today]?.time ?? null;
  if (doneToday) { const n = next(true); return { kind: 'done', title: 'Workout done today. Good job.', detail: n ? `Next workout alarm ${n}` : null }; }
  if (t && mins(t) > hm) return { kind: 'later', title: `Workout alarm at ${time12(t)} today`, detail: infos[today].title };
  if (t) return { kind: 'passed', title: `Workout time was ${time12(t)}`, detail: locked ? "Your apps stay locked until today's whole workout is done." : 'Your workout is still waiting.' };
  const n = next(true);
  if (n) return { kind: 'next', title: 'No workout alarm today', detail: `Next one ${n}` };
  return { kind: 'none', title: 'No workout alarm set', detail: 'Set one in Profile, Reminder times.' };
}
