import { requireOptionalNativeModule } from 'expo';

/**
 * Distraction Lock bridge to the native module in modules/fitsmen-focus-lock (Android).
 * It needs two permissions the user grants in Android Settings: Usage access (to see which app is in front) and
 * Display over other apps (to show the lock screen). If the module is missing (Expo Go, web) this reports
 * "unavailable" and never pretends to restrict anything.
 */
type Native = {
  status(): { usageAccess: boolean; overlay: boolean; active: boolean; endsAt: number; kind?: string };
  openUsageAccessSettings(): void;
  openOverlaySettings(): void;
  requestAuthorization(): Promise<boolean>;
  launchableApps(): { pkg: string; name: string }[];
  activate(appIds: string[], endsAtMs: number): Promise<boolean>;
  release(): Promise<boolean>;
  reliability(): Reliability;
  openBatterySettings(): void; openAutoStartSettings(): void; openAppSettings(): void;
  setBedtime(enabled: boolean, bed: number, wake: number, appIds: string[], weekendBed: number, weekendWake: number): boolean;
  bedtimeTries(): { endedAt: number; count: number };
  sleepNow(): number; awakeNow(): string | null; sleepState(): { sleeping: boolean; log: string };
  setWorkoutTimes(json: string): boolean; workoutChoice(): { choice: string; at: number }; markWorkoutChoice(what: string): boolean; foodLookup(code: string): string | null; foodDbInfo(): string; previewWorkoutTime(): boolean; previewSleepPrompt(): boolean;
  bedtimeStatus(): { enabled: boolean; bed: number; wake: number; exactAlarms: boolean };
  openExactAlarmSettings(): void;
  setWorkoutApps?(appIds: string[]): boolean; workoutDone?(date: string): boolean;   // from app 0.5.2
};
const native = requireOptionalNativeModule<Native>('FitsmenFocusLock');

/** kind: 'bedtime' (cannot be ended early) or 'focus' (a Distraction Lock or a snooze lock). */
export type LockStatus = { available: boolean; usageAccess: boolean; overlay: boolean; active: boolean; endsAt: number; kind: 'bedtime' | 'focus' | 'workout' };
export function status(): LockStatus {
  const off = { usageAccess: false, overlay: false, active: false, endsAt: 0, kind: 'focus' as const };
  if (!native) return { available: false, ...off };
  try { const s = native.status(); return { available: true, ...s, kind: s.kind === 'bedtime' || s.kind === 'workout' ? s.kind : 'focus' }; } catch { return { available: true, ...off }; }
}

/** What decides whether reminders and the lock arrive on time on this phone. */
export type Reliability = { notifications: boolean; exactAlarms: boolean; battery: boolean; maker: string; autoStartPage: boolean };
export function reliability(): Reliability | null { try { return native?.reliability() ?? null; } catch { return null; } }
export const openBatterySettings = () => { try { native?.openBatterySettings(); } catch {} };
export const openAutoStartSettings = () => { try { native?.openAutoStartSettings(); } catch {} };
export const openAppSettings = () => { try { native?.openAppSettings(); } catch {} };
export function capability(): { available: boolean; headline: string; detail: string } {
  if (!native) return { available: false, headline: 'Not in this build', detail: 'App locking needs the full FITSMEN app (it uses native Android code). In Expo Go or the browser preview nothing is locked; the snooze countdown still works.' };
  const s = status();
  if (!s.usageAccess || !s.overlay) return { available: true, headline: 'Two permissions needed', detail: 'Turn on Usage access and Display over other apps for FITSMEN, below. Without them nothing is locked.' };
  return { available: true, headline: 'Ready', detail: 'Chosen apps are locked during a snooze or a focus session. Calls, emergency, Settings and the home screen are never locked.' };
}
export const openUsageAccessSettings = () => { try { native?.openUsageAccessSettings(); } catch {} };
export const openOverlaySettings = () => { try { native?.openOverlaySettings(); } catch {} };
export function installedApps(): { pkg: string; name: string }[] { try { return native?.launchableApps() ?? []; } catch { return []; } }

export async function activate(appIds: string[], endsAtMs: number): Promise<{ ok: boolean; reason?: string }> {
  if (!native) return { ok: false, reason: 'unavailable' };
  if (!appIds.length) return { ok: false, reason: 'no_apps' };
  try {
    if (!(await native.requestAuthorization())) return { ok: false, reason: 'permission_denied' };
    return (await native.activate(appIds, endsAtMs)) ? { ok: true } : { ok: false, reason: 'failed' };
  } catch { return { ok: false, reason: 'failed' }; }
}
/** Saves the nightly bedtime lock on the phone and sets its alarm. False when unavailable or refused. */
export function setBedtime(bed: number, wake: number, appIds: string[], weekendBed = bed, weekendWake = wake): boolean {
  try { return native ? native.setBedtime(true, bed, wake, appIds, weekendBed, weekendWake) : false; } catch { return false; }
}
/** Tries to open a locked app during the latest bedtime lock (private, this phone only). null when unknown. */
export function bedtimeTries(): { endedAt: number; count: number } | null { try { return native?.bedtimeTries() ?? null; } catch { return null; } }
/** exactAlarms false means Android may start the bedtime lock a few minutes late. */
export function bedtimeStatus(): { enabled: boolean; bed: number; wake: number; exactAlarms: boolean } | null { try { return native?.bedtimeStatus() ?? null; } catch { return null; } }
export const openExactAlarmSettings = () => { try { native?.openExactAlarmSettings(); } catch {} };

/* ---------------- Sleep mode and workout time ---------------- */
export type SleepNight = { start: number; asleep: number; wake: number; minutes: number };
/** Sleeping now: locks the bedtime apps until the wake-up time and starts tracking. Returns the unlock time, or null. */
export function sleepNow(): number | null { try { return native ? native.sleepNow() : null; } catch { return null; } }
export function awakeNow(): SleepNight | null { try { const r = native?.awakeNow(); return r ? JSON.parse(r) : null; } catch { return null; } }
export function sleepState(): { sleeping: boolean; log: SleepNight[] } { try { const s = native?.sleepState(); return s ? { sleeping: s.sleeping, log: JSON.parse(s.log) } : { sleeping: false, log: [] }; } catch { return { sleeping: false, log: [] }; } }
/** Workout reminders for the full-screen "It's workout time" screen. day: 0 = Monday. */
/** The last answer on the full-screen workout page: 'go', 'snooze' or 'skip', and when. */
export function workoutChoice(): { choice: string; at: number } { try { return native?.workoutChoice() ?? { choice: '', at: 0 }; } catch { return { choice: '', at: 0 }; } }
/** Marks Let's go as used, so reopening the app does not start the workout again. */
export function markWorkoutChoice(what: string): void { try { native?.markWorkoutChoice(what); } catch { /* not in this build */ } }
export function setWorkoutTimes(times: { day: number; minutes: number; title: string }[]): void { try { native?.setWorkoutTimes(JSON.stringify(times)); } catch { /* not in this build */ } }
export const sleepModeAvailable = () => !!native;
/** Workout lock (app 0.5.2 and later): at the workout alarm the chosen apps lock until the whole workout is done. */
export const workoutLockAvailable = () => typeof native?.setWorkoutApps === 'function';
export function setWorkoutApps(appIds: string[]): void { try { native?.setWorkoutApps?.(appIds); } catch { /* older app */ } }
export function workoutDone(date: string): void { try { native?.workoutDone?.(date); } catch { /* older app */ } }

/** Ends a Distraction Lock or snooze lock. A bedtime lock cannot be ended early (false). Always safe to call. */
export async function release(): Promise<boolean> { try { return !!(await native?.release()); } catch { return false; } }

/** One line from the offline AU/NZ product list, or null (not in the list, or not in this build). */
export function foodLine(code: string): string | null { try { return native?.foodLookup(code) ?? null; } catch { return null; } }
export function foodDbInfo(): { products?: number; built?: string } { try { return JSON.parse(native?.foodDbInfo() ?? '{}'); } catch { return {}; } }
