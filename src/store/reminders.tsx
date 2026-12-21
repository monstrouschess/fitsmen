import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useStore } from './index';
import { Action, FlowState, Snooze, initialFlow, reduce, Effect } from '../lib/reminderFlow';
import * as lock from '../lib/focusLock';
import { packagesToLock } from '../lib/lockLogic';
import { currentSignature, expoApi, scheduleFromData } from '../lib/notify';
import { navRef } from '../navigation/ref';

const SNOOZE_KEY = 'fitsmen:snooze', HANDLED_KEY = 'fitsmen:lastNotification';
type Ctx = { flow: FlowState; act: (a: Action) => void; openReminder: (dayIndex: number, preview?: boolean) => void; startWorkout: () => void; confirmSnooze: () => void; lockWanted: () => boolean };
const C = createContext<Ctx>(null as unknown as Ctx);
export const useReminders = () => useContext(C);

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { data } = useStore();
  const dataRef = useRef(data); dataRef.current = data;
  const [flow, setFlow] = useState<FlowState>(initialFlow);
  const ref = useRef(flow);
  const lastSig = useRef('');

  const run = useCallback((e: Effect, dispatch: (a: Action) => void) => {
    const sn = ref.current.snooze;
    if (e === 'persist') (sn ? AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify(sn)) : AsyncStorage.removeItem(SNOOZE_KEY)).catch(() => {});
    if (e === 'schedule_return' && sn) expoApi.scheduleOnce({ id: 'snooze-return', at: sn.endsAt, title: 'Snooze is over.', body: 'Your workout is waiting.', data: { type: 'snooze_return', dayIndex: sn.dayIndex } }).catch(() => {});
    if (e === 'cancel_return') expoApi.cancel('snooze-return').catch(() => {});
    if (e === 'release_lock') lock.release();
    if (e === 'activate_lock' && sn) lock.activate(packagesToLock(dataRef.current.focus.apps), sn.endsAt).then((r) => dispatch({ t: 'lockResult', ok: r.ok }));
  }, []);
  const act = useCallback((a: Action) => {
    const r = reduce(ref.current, a); ref.current = r.state; setFlow(r.state);
    r.effects.forEach((e) => run(e, act));
  }, [run]);

  const lockWanted = () => dataRef.current.focus.enabled && dataRef.current.focus.apps.some((a) => a.on);
  const openReminder = (dayIndex: number, preview = false) => act({ t: 'open', dayIndex, preview });
  const startWorkout = () => { act({ t: 'start' }); if (navRef.isReady()) navRef.navigate('Train'); };
  const confirmSnooze = () => act({ t: 'confirm', now: Date.now(), lockWanted: lockWanted(), lockAvailable: lock.status().available && lock.status().usageAccess && lock.status().overlay });

  // Recover a snooze that was running when the app closed or the phone restarted (uses wall-clock time, not timers).
  useEffect(() => { AsyncStorage.getItem(SNOOZE_KEY).then((r) => { if (r) act({ t: 'recover', now: Date.now(), snooze: JSON.parse(r) as Snooze }); }).catch(() => {}); }, [act]);
  // End the snooze on time while the app is open, and re-check whenever the app returns to the foreground.
  useEffect(() => {
    const end = flow.snooze?.endsAt; if (!end) return;
    const t = setTimeout(() => act({ t: 'expire', now: Date.now() }), Math.max(0, end - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [flow.snooze?.endsAt, act]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { act({ t: 'expire', now: Date.now() }); sync(); } });
    return () => sub.remove();
  });
  // Keep scheduled notifications in step with saved times, workout names and the phone's time zone. Never prompts by itself.
  const sync = () => { const sig = currentSignature(dataRef.current); if (sig !== lastSig.current) { lastSig.current = sig; scheduleFromData(dataRef.current, false); } };
  useEffect(() => { sync(); }, [data.reminders, data.programme, data.restDays, data.days]);

  // The full-screen workout page (Android) already asked. "Let's go" goes straight to the workout; Snooze or Not today
  // means the in-app reminder does not ask the same question again.
  const goHandled = useRef(0);
  const fullScreenAnswer = () => { const c = lock.workoutChoice(); const age = Date.now() - c.at; return c.choice && age >= 0 && age < 10 * 60_000 ? c : null; };
  const checkGo = () => { const c = fullScreenAnswer(); if (c?.choice === 'go' && goHandled.current !== c.at) { goHandled.current = c.at; lock.markWorkoutChoice('started'); startWorkout(); } };
  useEffect(() => { checkGo(); const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setTimeout(checkGo, 300); }); return () => sub.remove(); }, []);
  // Notification taps (including cold start) and notifications arriving while the app is open.
  const handle = useCallback((type: unknown, dayIndex: unknown) => {
    if (type === 'workout' && typeof dayIndex === 'number') { const c = fullScreenAnswer(); if (c?.choice === 'go') checkGo(); else if (!c) act({ t: 'open', dayIndex }); }
    if (type === 'snooze_return') act({ t: 'expire', now: Number.MAX_SAFE_INTEGER });
  }, [act]);
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last) return;
    const key = `${last.notification.request.identifier}@${last.notification.date}`;
    AsyncStorage.getItem(HANDLED_KEY).then((h) => { if (h === key) return; AsyncStorage.setItem(HANDLED_KEY, key).catch(() => {}); const d: any = last.notification.request.content.data; handle(d?.type, d?.dayIndex); }).catch(() => {});
  }, [last, handle]);
  useEffect(() => { const s = Notifications.addNotificationReceivedListener((n) => { const d: any = n.request.content.data; handle(d?.type, d?.dayIndex); }); return () => s.remove(); }, [handle]);

  return <C.Provider value={{ flow, act, openReminder, startWorkout, confirmSnooze, lockWanted }}>{children}</C.Provider>;
}
