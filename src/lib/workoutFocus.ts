// While a workout is running the tab bar is hidden, so the player gets the whole screen and nothing is mis-tapped.
import { useSyncExternalStore } from 'react';
let active = false;
const subs = new Set<() => void>();
export function setWorkoutFocus(on: boolean) { if (active !== on) { active = on; subs.forEach((f) => f()); } }
export function useWorkoutFocus() { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => active, () => active); }
