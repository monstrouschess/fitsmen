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
