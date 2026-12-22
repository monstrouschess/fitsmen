// Pure Distraction Lock helpers (tested with tsx). The blocking itself is native: modules/fitsmen-focus-lock.
export const LOCK_MINUTES = [15, 30, 45, 60, 90];
export const MAX_LOCK_MS = 12 * 3600_000;
/** Packages that are never locked, mirrored from the native NeverBlock list so the picker never offers them. */
export const NEVER_BLOCK = ['com.android.settings', 'com.android.systemui', 'com.android.phone', 'com.android.dialer', 'com.google.android.dialer', 'com.samsung.android.dialer', 'com.android.incallui', 'com.android.server.telecom', 'com.android.emergency', 'com.google.android.apps.safetyhub', 'com.android.permissioncontroller', 'com.google.android.permissioncontroller', 'com.android.contacts', 'com.google.android.contacts', 'com.fitsmen.app'];
export const PKG_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
export type LockApp = { id: string; name: string; on: boolean; custom?: boolean; pkg?: string };

/** End time for a lock of `minutes`, or null if the duration is not allowed. */
export function lockEnd(now: number, minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes * 60_000 > MAX_LOCK_MS) return null;
  return now + Math.round(minutes) * 60_000;
}
/** The packages to lock: chosen, valid, never one of the protected apps, no duplicates. */
export function packagesToLock(apps: LockApp[]): string[] {
  return [...new Set(apps.filter((a) => a.on && a.pkg && PKG_RE.test(a.pkg) && !NEVER_BLOCK.includes(a.pkg)).map((a) => a.pkg!))];
}
/** Merges installed apps into the saved list (keeps the user's on/off choices, adds new apps switched off). */
export function mergeInstalled(saved: LockApp[], installed: { pkg: string; name: string }[]): LockApp[] {
  const byPkg = new Map(saved.filter((a) => a.pkg).map((a) => [a.pkg!, a]));
  const out = [...saved];
  for (const i of installed) if (!byPkg.has(i.pkg) && !NEVER_BLOCK.includes(i.pkg)) out.push({ id: `i-${i.pkg}`, name: i.name, on: false, pkg: i.pkg });
  return out;
}
export function remaining(endsAt: number, now: number): string {
  const ms = Math.max(0, endsAt - now); const m = Math.floor(ms / 60_000), s = Math.floor((ms % 60_000) / 1000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------------- Bedtime lock ---------------- */
// Every night the chosen apps are locked from bedtime until wake-up. Limits: bedtime 21:00 to 00:00, wake-up 06:00 to 09:00.
export const BED_EARLIEST = 21 * 60, BED_LATEST = 24 * 60, WAKE_EARLIEST = 6 * 60, WAKE_LATEST = 9 * 60;
export const DEFAULT_BEDTIME: { bed: number; wake: number; weekendBed?: number; weekendWake?: number } = { bed: 22 * 60 + 30, wake: 7 * 60 };
const steps = (a: number, b: number) => Array.from({ length: (b - a) / 30 + 1 }, (_, i) => a + i * 30);
export const BED_TIMES = steps(BED_EARLIEST, BED_LATEST);
export const WAKE_TIMES = steps(WAKE_EARLIEST, WAKE_LATEST);
const okPair = (bed: number, wake: number) => Number.isInteger(bed) && Number.isInteger(wake) && bed >= BED_EARLIEST && bed <= BED_LATEST && wake >= WAKE_EARLIEST && wake <= WAKE_LATEST;
export const validBedtime = (b: { bed: number; wake: number; weekendBed?: number; weekendWake?: number }) => okPair(b.bed, b.wake) && (b.weekendBed === undefined || b.weekendWake === undefined || okPair(b.weekendBed, b.weekendWake));
/** 22:30 -> "10:30 pm", 24:00 -> "12:00 am". */
export function clock(min: number): string {
  const m = ((min % 1440) + 1440) % 1440, h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
}
/** Hours of sleep the window allows, e.g. 8.5. */
export const sleepHours = (b: { bed: number; wake: number }) => (1440 - b.bed + b.wake) / 60;

/* ---------------- Always-locked apps ---------------- */
// Instagram, TikTok and YouTube are always locked (at bedtime and in focus locks); people add any others they lose time on.
export const ALWAYS_LOCKED = [
  { id: 'instagram', name: 'Instagram', pkgs: ['com.instagram.android'] },
  { id: 'tiktok', name: 'TikTok', pkgs: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'] },
  { id: 'youtube', name: 'YouTube', pkgs: ['com.google.android.youtube'] },
];
const ALWAYS_PKGS = ALWAYS_LOCKED.flatMap((a) => a.pkgs);
export const isAlwaysLocked = (a: Pick<LockApp, 'id' | 'pkg'>) => ALWAYS_LOCKED.some((x) => x.id === a.id) || (!!a.pkg && ALWAYS_PKGS.includes(a.pkg));
/** Everything to lock: the three always-locked apps plus whatever the person switched on. */
export const lockList = (apps: LockApp[]): string[] => [...new Set([...ALWAYS_PKGS, ...packagesToLock(apps)])];
/** Turning an always-locked app off does nothing. */
export const toggleApp = (apps: LockApp[], id: string): LockApp[] => apps.map((x) => (x.id === id && !isAlwaysLocked(x) ? { ...x, on: !x.on } : x));
/** Names to show, always-locked first. */
export const lockedNames = (apps: LockApp[]): string[] => [...ALWAYS_LOCKED.map((a) => a.name), ...apps.filter((a) => a.on && !isAlwaysLocked(a)).map((a) => a.name)];

/**
 * Reads a typed time: "11:15pm", "11.15 pm", "2315", "23:15", "11pm", "930", "12am", "midnight".
 * Without am/pm it picks the reading that falls inside [min, max] (minutes after midnight; 1440 = midnight).
 * Returns null when it can't be read or is outside the allowed range.
 */
export function parseClock(text: string, min: number, max: number): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  if (/^(midnight|12midnight)$/.test(t)) return min <= 1440 && 1440 <= max ? 1440 : null;
  const m = t.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?(am|pm|a|p)?$/) ?? t.match(/^(\d{1,2})(\d{2})(am|pm|a|p)?$/);
  if (!m) return null;
  const h = Number(m[1]), mm = m[2] ? Number(m[2]) : 0, suf = m[3]?.[0];
  if (mm > 59 || h > 24 || (suf && (h < 1 || h > 12))) return null;
  const candidates: number[] = [];
  if (suf === 'a') candidates.push((h % 12) * 60 + mm);
  else if (suf === 'p') candidates.push(((h % 12) + 12) * 60 + mm);
  else candidates.push(h * 60 + mm, ((h % 12) + 12) * 60 + mm, (h % 12) * 60 + mm);
  // 12:00 am is midnight: count it as the end of the evening (1440), not the start of the day.
  const fit = candidates.map((c) => (c === 0 || c === 24 * 60 ? 1440 : c)).find((c) => c >= min && c <= max);
  return fit ?? null;
}

/* ---------------- Wind-down warning ---------------- */
/** One weekly notification per night, 30 minutes before the lock. Expo weekdays: 1 = Sunday … 7 = Saturday.
 *  Friday and Saturday nights use the weekend bedtime when one is set. */
export function windDownTimes(b: { bed: number; weekendBed?: number }): { weekday: number; hour: number; minute: number; bed: number }[] {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const weekend = weekday === 6 || weekday === 7;   // Friday, Saturday
    const bed = weekend && b.weekendBed !== undefined ? b.weekendBed : b.bed;
    const t = bed - 30;
    return { weekday, hour: Math.floor(t / 60), minute: t % 60, bed };
  });
}
/** "Last night you tried 3 times" when the latest bedtime lock ended within the last 18 hours. */
export function triesLine(t: { endedAt: number; count: number } | null, now: number): string | null {
  if (!t || !t.endedAt || now - t.endedAt > 18 * 3_600_000 || now < t.endedAt - 14 * 3_600_000) return null;
  if (t.count === 0) return 'Last night: you didn\'t try to open a locked app. Nice.';
  return `Last night you tried to open a locked app ${t.count} time${t.count === 1 ? '' : 's'}.`;
}

/* ---------------- Sleep mode ---------------- */
/** "7 h 40 min" */
export const fmtSleep = (minutes: number) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
/** Show the Sleeping now button from 3 hours before bedtime until the wake-up time. */
export function sleepButtonTime(b: { bed: number; wake: number }, nowMinutes: number): boolean {
  const from = b.bed - 180;   // e.g. 7:30 pm for a 10:30 pm bedtime
  return nowMinutes >= from || nowMinutes < b.wake;
}
/** The latest night, if it ended in the last 18 hours. */
export function lastNight(log: { wake: number; minutes: number }[], now: number): { wake: number; minutes: number } | null {
  const n = log[log.length - 1];
  return n && now - n.wake < 18 * 3_600_000 ? n : null;
}
/** Reminder times ("HH:MM" per day, Monday first) for the full-screen workout screen. */
export function workoutTimes(reminders: (string | null)[], titles: (string | null)[]): { day: number; minutes: number; title: string }[] {
  return reminders.flatMap((r, day) => {
    const m = r?.match(/^(\d{1,2}):(\d{2})$/); if (!m) return [];
    return [{ day, minutes: Number(m[1]) * 60 + Number(m[2]), title: titles[day] ?? 'Your workout' }];
  });
}

/* ---------------- Ending a Distraction Lock early ---------------- */
/** Seconds to wait before a Distraction Lock ends early. Bedtime locks never end early. */
export const END_WAIT_S = 60;
/** Seconds left of the wait (0 when done), or null when no wait is running. */
export function endWaitLeft(from: number, now: number): number | null {
  if (!from) return null;
  return Math.max(0, Math.ceil((from + END_WAIT_S * 1000 - now) / 1000));
}

/* ---------------- Making reminders arrive ---------------- */
type Rel = { notifications: boolean; exactAlarms: boolean; battery: boolean; maker: string; autoStartPage: boolean };
export type RelStep = { id: 'notifications' | 'alarms' | 'battery' | 'autostart'; title: string; detail: string; action: string; icon: string; done: boolean };
/** Makers whose phones stop background apps unless "auto launch" or "background activity" is allowed. */
export const STRICT_MAKERS = ['oppo', 'realme', 'oneplus', 'xiaomi', 'redmi', 'poco', 'vivo', 'iqoo', 'huawei', 'honor', 'samsung', 'meizu', 'asus', 'tecno', 'infinix'];
export function reliabilitySteps(r: Rel): RelStep[] {
  const steps: RelStep[] = [
    { id: 'notifications', title: 'Notifications', detail: 'Lets FITSMEN show warnings and reminders.', action: 'Turn on', icon: 'notifications-outline', done: r.notifications },
    { id: 'alarms', title: 'Alarms and reminders', detail: 'Lets the 30-minute warning and the lock start on time.', action: 'Allow', icon: 'alarm-outline', done: r.exactAlarms },
    { id: 'battery', title: 'No battery limits', detail: 'Stops Android putting FITSMEN to sleep at night.', action: 'Allow', icon: 'battery-charging-outline', done: r.battery },
  ];
  const maker = r.maker.toLowerCase();
  if (STRICT_MAKERS.includes(maker)) {
    const name = maker === 'oppo' || maker === 'realme' || maker === 'oneplus' ? 'Auto launch' : maker === 'samsung' ? 'Never sleeping apps' : 'Autostart';
    steps.push({ id: 'autostart', title: `${name} (${maker[0].toUpperCase()}${maker.slice(1)} phones)`,
      detail: `Switch FITSMEN on in ${name}. Also lock FITSMEN in your recent apps so swiping it away does not stop it.`, action: 'Open', icon: 'rocket-outline', done: false });
  }
  return steps;
}

/* ---------------- Required setup (no skipping) ---------------- */
export type SetupId = 'usage' | 'overlay' | 'notifications' | 'alarms' | 'battery' | 'autostart';
export type SetupStep = { id: SetupId; title: string; detail: string; icon: string; done: boolean };
/** Everything the locks and reminders need. FITSMEN does not open until every step is done (owner: strict app).
 *  Autostart cannot be checked by Android, so it counts as done once the person confirms they switched it on. */
export function requiredSetup(p: { usageAccess: boolean; overlay: boolean } & Rel, autostartConfirmed: boolean): SetupStep[] {
  const rel = reliabilitySteps(p);
  const auto = rel.find((s) => s.id === 'autostart');
  return [
    { id: 'usage', title: 'Usage access', detail: 'Lets FITSMEN see which app is open, so it can lock it. Nothing is recorded or sent.', icon: 'stats-chart-outline', done: p.usageAccess },
    { id: 'overlay', title: 'Display over other apps', detail: 'For the lock screen and the full-screen "It\'s workout time".', icon: 'layers-outline', done: p.overlay },
    { id: 'notifications', title: 'Notifications', detail: 'Workout reminders and lock warnings.', icon: 'notifications-outline', done: p.notifications },
    { id: 'alarms', title: 'Alarms and reminders', detail: 'Makes the workout lock and bedtime lock start on time.', icon: 'alarm-outline', done: p.exactAlarms },
    { id: 'battery', title: 'No battery limits', detail: 'Stops Android putting FITSMEN to sleep, which would stop the locks.', icon: 'battery-charging-outline', done: p.battery },
    ...(auto ? [{ id: 'autostart' as const, title: auto.title, detail: auto.detail, icon: auto.icon, done: autostartConfirmed }] : []),
  ];
}
