// Keeps the screen on while something hands-free is running (a workout, the camera, a timer, cook mode), so the phone
// does not dim and lock mid-set. Only while that screen is open; the phone's normal sleep comes back right after.
import { useEffect } from 'react';

let nextTag = 0;
export function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const tag = `fitsmen-${++nextTag}`;
    let KA: any = null;
    try { KA = require('expo-keep-awake'); KA.activateKeepAwakeAsync(tag).catch(() => {}); } catch { /* not in this build */ }
    return () => { try { KA?.deactivateKeepAwake(tag).catch?.(() => {}); } catch { /* ignore */ } };
  }, [on]);
}
