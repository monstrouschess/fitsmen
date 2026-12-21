// Tap guard: when a button turns into a different button in the same spot (+1 rep -> Skip rest, Sleeping now -> I'm awake,
// Continue -> Continue), a quick extra tap would press the new one by accident. The new button ignores taps for a moment.
import { useEffect, useRef, useState } from 'react';

/** Pure check, for tests: is a tap at `now` inside the locked time after `since`? */
export const tapLocked = (since: number, now: number, ms: number) => now - since < ms;

/** Changes whenever `key` changes; `locked` is true for `ms` after that, and `guard(fn)` drops calls while locked. */
export function useTapGuard(key: unknown, ms = 1200): { locked: boolean; guard: <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => void } {
  const since = useRef(Date.now());
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    since.current = Date.now(); setLocked(true);
    const t = setTimeout(() => setLocked(false), ms);
    return () => clearTimeout(t);
  }, [key]);
  return { locked, guard: (fn) => (...a) => { if (!tapLocked(since.current, Date.now(), ms)) fn(...a); } };
}
