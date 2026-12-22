// Remembers the last crash so the person can show it (screenshot) and it can be fixed. Nothing is sent anywhere.
// - JavaScript errors: caught by the global handler (the app still closes on a fatal one, after the note is saved).
// - The app closing while the camera was on (a native crash, or Android killing it): found on the next start.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'fitsmen:last-error';
const CAMERA_SESSION = 'fitsmen:camera:session';
export type LastError = { at: number; message: string; where: string; update: string; kind: 'js' | 'camera_closed' };

let area = 'app';
export const setArea = (a: string) => { area = a; };
function updateId(): string {
  try { const U = require('expo-updates'); return String(U.updateId ?? 'built-in').slice(0, 8); } catch { return 'unknown'; }
}
export async function saveError(e: unknown, where = area): Promise<void> {
  const err = e as any;
  const message = `${err?.name ? err.name + ': ' : ''}${String(err?.message ?? e)}`.slice(0, 300) + (err?.stack ? `\n${String(err.stack).split('\n').slice(0, 4).join('\n')}`.slice(0, 500) : '');
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), message, where, update: updateId(), kind: 'js' } satisfies LastError)); } catch { /* storage unavailable */ }
}
export async function readLastError(): Promise<LastError | null> {
  try { const r = await AsyncStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; }
}
export const clearLastError = () => AsyncStorage.removeItem(KEY).catch(() => {});

/** The camera is on (true) or was closed normally (false). */
export function cameraSession(on: boolean): void {
  (on ? AsyncStorage.setItem(CAMERA_SESSION, String(Date.now())) : AsyncStorage.removeItem(CAMERA_SESSION)).catch(() => {});
}

/** Call once at start: saves JavaScript errors, and notes if the app closed with the camera on last time. */
export function installCrashLog(): void {
  const EU = (globalThis as any).ErrorUtils;
  if (EU?.getGlobalHandler && !(globalThis as any).__fitsmenCrashLog) {
    (globalThis as any).__fitsmenCrashLog = true;
    const prev = EU.getGlobalHandler();
    EU.setGlobalHandler((e: unknown, fatal?: boolean) => {
      saveError(e).finally(() => { if (fatal) setTimeout(() => prev(e, fatal), 300); });
      if (!fatal) prev(e, fatal);
    });
  }
  AsyncStorage.getItem(CAMERA_SESSION).then(async (v) => {
    if (!v) return;
    await AsyncStorage.removeItem(CAMERA_SESSION);
    const last = await readLastError();
    if (last && last.at >= Number(v)) return;   // a JavaScript error was already saved for that session
    await AsyncStorage.setItem(KEY, JSON.stringify({ at: Number(v), message: 'The app closed while the camera was on, without a JavaScript error (the camera or pose part of the app, or Android stopped it).', where: 'camera', update: updateId(), kind: 'camera_closed' } satisfies LastError));
  }).catch(() => {});
}
