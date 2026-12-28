import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { nextSession, savedSession, supabase } from '../lib/supabase';
import { Exercise } from '../data/exercises';
import { resolveItem } from '../lib/programmeItems';
import { Approval, Activation, applyActivation, applyRestore, stripProgramme } from '../lib/programmeGuard';
import { applyWorkout, evaluateAchievements, levelInfo, xpTotal } from '../lib/progress';
import { Daily, Out, emptyDaily, dailyAchievements, ymd } from '../lib/daily';
import { ageFrom } from '../lib/calories';
import type { Entry, JOut } from '../lib/journal';
import { VoiceSettings, defaultVoice } from '../lib/voice';
import { cloudPayload } from '../lib/privacy';
import type { Meal, MealOut } from '../lib/meals';
import { AppState } from 'react-native';
import { emptyMeta, stamp, syncOnce, syncStatus, type SyncMeta, type SyncResult } from '../lib/sync';

export type Item = { id: string; sets: number; reps?: number; seconds?: number; name?: string; rest?: number; each?: 'leg' | 'side' | 'arm' };
export type DayPlan = { title: string; items: Item[] };
export type Programme = { source: 'manual' | 'rules' | 'coach' | 'imported'; days: (DayPlan | null)[] };
export type SetLog = { exerciseId: string; set: number; reps?: number; seconds?: number; source?: 'camera' | 'manual' };
export type WorkoutDraft = { id: string; startedAt: number; endedAt: number; name: string; status: 'completed' | 'partial'; plannedSets: number; programmeDay?: number; exercises: { id: string; name: string; sets: SetLog[] }[] };
export type WorkoutRecord = WorkoutDraft & { date: string; durationSec: number; setsCompleted: number; xp: number; prs: string[] };
export type SaveResult = { record: WorkoutRecord; levelBefore: number; levelAfter: number; newAchievements: string[] };
export type LockApp = { id: string; name: string; on: boolean; custom?: boolean; pkg?: string };
export type Data = {
  daily: Daily; journal: Entry[]; meals: Meal[]; foodPrefs?: { halal?: boolean; have?: string[]; equipment?: string[]; allergies?: string[]; diet?: string }; journalSync: boolean; cloudSync: boolean; voice: VoiceSettings;
  focus: { enabled: boolean; apps: LockApp[] };
  /** Nightly bedtime lock, minutes after midnight (bed 21:00-24:00, wake 06:00-09:00). Set in setup. */
  bedtime?: { bed: number; wake: number; weekendBed?: number; weekendWake?: number };
  /** Bonus XP, e.g. 'duel:<id>': 30. Each key is paid once. */
  bonusXp?: Record<string, number>;
  /** Days a one-time pass was used (YYYY-MM-DD), see lib/dayPass. */
  dayPass?: Record<string, boolean>;
  /** YYYY-MM-DD. `age` is kept in step with it every time the app opens. */
  birthDate?: string;
  /** Only for the energy (calorie) range. */
  sex?: 'male' | 'female';
  /** Season badges: 'YYYY-MM' to your place (1-3) among friends that month. */
  seasonBadges?: Record<string, number>;
  /** Highest rank already celebrated with the rank-up animation. */
  seenRank?: number;
  /** Week (Monday date) the level-up offer was last shown or turned down. */
  levelUpWeek?: string;
  workouts: WorkoutRecord[]; achievements: Record<string, string>;
  onboarded: boolean; localOnly: boolean; username: string; avatar: string; border: number; coach: number;
  name: string; age: string; heightCm: string; weightKg: string; experience: 'beginner' | 'intermediate' | 'advanced'; limitations: string;
  goals: string[]; customGoal: string; env: 'home' | 'gym'; equipment: string[];
  days: number; restDays: number[]; duration: number; preferences: string;
  reminders: (string | null)[]; programme: Programme | null; programmeBackup: Programme | null;
};
export const empty: Data = {
  daily: emptyDaily, journal: [], meals: [], journalSync: true, cloudSync: true, voice: defaultVoice,
  focus: { enabled: false, apps: [
    { id: 'instagram', name: 'Instagram', on: true, pkg: 'com.instagram.android' }, { id: 'tiktok', name: 'TikTok', on: true, pkg: 'com.zhiliaoapp.musically' },
    { id: 'snapchat', name: 'Snapchat', on: true, pkg: 'com.snapchat.android' }, { id: 'youtube', name: 'YouTube', on: true, pkg: 'com.google.android.youtube' } ] },
  workouts: [], achievements: {},
  onboarded: false, localOnly: false, username: '', avatar: 'flash', border: 1, coach: 0, name: '', age: '', heightCm: '', weightKg: '', experience: 'beginner',
  limitations: '', goals: [], customGoal: '', env: 'home', equipment: [], days: 5, restDays: [], duration: 40, preferences: '',
  reminders: [null, null, null, null, null, null, null], programme: null, programmeBackup: null,
};
const KEY = 'fitsmen:v1';
const META_KEY = 'fitsmen:sync-meta';
type Ctx = { firstSyncDone: boolean; data: Data; set: (p: Partial<Omit<Data, 'programme' | 'programmeBackup'>>) => void; activateProgramme: (p: Programme, a?: Approval) => Activation; restoreProgramme: (a?: Approval) => Activation; ready: boolean; session: Session | null; signOut: () => Promise<void>; today: () => Exercise[] | null; todayPlan: () => { index: number; title: string } | null; completeWorkout: (d: WorkoutDraft) => SaveResult | null; dailyAction: (fn: (d: Daily) => Out) => Out & { levelUp?: { from: number; to: number } }; journalAction: (fn: (l: Entry[]) => JOut) => JOut; mealAction: (fn: (l: Meal[]) => MealOut) => MealOut; resetAll: () => void; cloud: string };
const C = createContext<Ctx>(null as unknown as Ctx);
export const useStore = () => useContext(C);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(empty);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  /** False until the first download after logging in has finished (or failed), so setup is not shown before saved data arrives. */
  const [firstSyncDone, setFirstSyncDone] = useState(false);
  const [cloud, setCloud] = useState(supabase ? 'Not synced yet' : 'Cloud sync off: Supabase is not configured');
  const loaded = useRef(false);
  // Sync bookkeeping lives outside React state so recording a change never causes another render.
  const metaRef = useRef<SyncMeta>(emptyMeta());
  const prevRef = useRef<Data>(empty);
  const lastSync = useRef<SyncResult | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY); const m = await AsyncStorage.getItem(META_KEY);
        if (m) metaRef.current = { ...emptyMeta(), ...JSON.parse(m) };
        if (raw) { const d = { ...empty, ...JSON.parse(raw) }; prevRef.current = d; setData(d); }
      } catch {}
      if (supabase) setSession(await savedSession());   // never waits for the internet
      loaded.current = true; setReady(true);
      supabase?.auth.getSession().then(({ data: s }) => { if (s.session) setSession(s.session); }).catch(() => undefined);   // renews the login when it can
    })();
    const sub = supabase?.auth.onAuthStateChange((e, s) => setSession((cur) => nextSession(e, s, cur)));
    // Renew the login as soon as the app is in front again (and stop trying in the background), as Supabase advises for phones.
    const app = AppState.addEventListener('change', (st) => { if (st === 'active') supabase?.auth.startAutoRefresh?.(); else supabase?.auth.stopAutoRefresh?.(); });
    return () => { sub?.data.subscription.unsubscribe(); app.remove(); };
  }, []);

  const dataRef = useRef(data); dataRef.current = data;
  const syncing = useRef(false);

  /** Download, merge, upload (see src/lib/sync.ts). A failure leaves the phone's data untouched. */
  const syncNow = async () => {
    if (!supabase || !session || !dataRef.current.cloudSync || syncing.current) return;
    syncing.current = true;
    const uid = session.user.id;
    const io = {
      read: async () => { const { data: row, error } = await supabase!.from('profiles').select('data, updated_at').eq('id', uid).maybeSingle(); if (error) throw new Error(error.message); return row as any; },
      update: async (payload: unknown, expected: string, next: string) => {
        const { data: rows, error } = await supabase!.from('profiles').update({ data: payload, updated_at: next }).eq('id', uid).eq('updated_at', expected).select('id');
        if (error) throw new Error(error.message); return (rows ?? []).length === 1;
      },
      insert: async (payload: unknown, next: string) => {
        const { error } = await supabase!.from('profiles').insert({ id: uid, data: payload, updated_at: next });
        if (error && /duplicate|unique/i.test(error.message)) return false; if (error) throw new Error(error.message); return true;
      },
    };
    try {
      const r = await syncOnce(io, dataRef.current, metaRef.current);
      lastSync.current = r;
      if (r.ok) {
        metaRef.current = r.meta; AsyncStorage.setItem(META_KEY, JSON.stringify(r.meta)).catch(() => {});
        // Only take the merged copy if nothing changed on this phone while the request was in flight.
        if (r.pulledChanges && dataRef.current === prevRef.current) { prevRef.current = r.data; dataRef.current = r.data; setData(r.data); }
      }
      setCloud(syncStatus(r, true, true, true));
    } finally { syncing.current = false; }
  };

  // Save locally on every change (and note which sections changed); then sync, debounced, when signed in.
  useEffect(() => {
    if (!loaded.current) return;
    if (data !== prevRef.current) { metaRef.current = stamp(metaRef.current, prevRef.current, data, Date.now()); prevRef.current = data; AsyncStorage.setItem(META_KEY, JSON.stringify(metaRef.current)).catch(() => {}); }
    AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
    if (!supabase || !session || !data.cloudSync) { setCloud(syncStatus(null, !!data.cloudSync, !!session, !!supabase)); return; }
    const t = setTimeout(() => { syncNow(); }, 1500);
    return () => clearTimeout(t);
  }, [data, session]);

  // Sync right after logging in (this is also how a new phone gets its data) and whenever the app comes back.
  useEffect(() => {
    if (!supabase || !session) return;
    setFirstSyncDone(false);
    const giveUp = setTimeout(() => setFirstSyncDone(true), 8000);   // never wait longer than this
    syncNow().catch(() => undefined).finally(() => { clearTimeout(giveUp); setFirstSyncDone(true); });
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') syncNow(); });
    return () => sub.remove();
  }, [session?.user.id]);

  const journalAction = (fn: (l: Entry[]) => JOut): JOut => { const cur = dataRef.current; const r = fn(cur.journal ?? []); if (!r.ok) return r; const next = { ...cur, journal: r.entries }; dataRef.current = next; setData(next); return r; };
  const mealAction = (fn: (l: Meal[]) => MealOut): MealOut => { const cur = dataRef.current; const r = fn(cur.meals ?? []); if (!r.ok) return r; const next = { ...cur, meals: r.meals }; dataRef.current = next; setData(next); return r; };
  const resetAll = () => { metaRef.current = emptyMeta(); prevRef.current = empty; dataRef.current = empty; setData(empty); };
  // Updates dataRef at once, like every other action, so a set() followed by another action in the same tap
  // (onboarding: set answers, then activate the plan) builds on it instead of overwriting it with stale data.
  const set = (p: Partial<Omit<Data, 'programme' | 'programmeBackup'>>) => { const next = { ...dataRef.current, ...stripProgramme(p) }; dataRef.current = next; setData(next); };   // can never change the programme
  // Age grows with the birthdate: every open, `age` is worked out again (so plans, coach and calories use today's age).
  useEffect(() => {
    if (!ready || !dataRef.current.birthDate) return;
    const a = ageFrom(dataRef.current.birthDate, ymd(Date.now()));
    if (a !== null && String(a) !== dataRef.current.age) set({ age: String(a) });
  }, [ready, data.birthDate]);
  // Badges added in an update unlock for work already done (dated by the latest workout), without waiting for the next session.
  useEffect(() => {
    if (!ready) return;
    const cur = dataRef.current;
    const missing = evaluateAchievements(cur.workouts, cur).filter((id) => !cur.achievements[id]);
    if (!missing.length) return;
    const last = cur.workouts.reduce((d, w) => (w.date > d ? w.date : d), '');
    set({ achievements: { ...cur.achievements, ...Object.fromEntries(missing.map((id) => [id, last])) } });
  }, [ready, data.workouts.length]);
  const activateProgramme = (p: Programme, a?: Approval): Activation => { const r = applyActivation(dataRef.current, p, a); if (r.ok) { dataRef.current = r.data; setData(r.data); } return r; };
  const restoreProgramme = (a?: Approval): Activation => { const r = applyRestore(dataRef.current, a); if (r.ok) { dataRef.current = r.data; setData(r.data); } return r; };
  const signOut = async () => { await supabase?.auth.signOut(); set({ localOnly: false }); };
  const today = (): Exercise[] | null => {
    const plan = data.programme?.days[(new Date().getDay() + 6) % 7];
    if (!data.programme) return null;
    if (!plan) return [];
    return plan.items.map(resolveItem);
  };
  const todayPlan = () => { if (!data.programme) return null; const i = (new Date().getDay() + 6) % 7; const p = data.programme.days[i]; return p ? { index: i, title: p.title } : null; };
  /** Idempotent: the same workout id is only ever saved once, even on a double tap. */
  const completeWorkout = (d: WorkoutDraft): SaveResult | null => {
    const r = applyWorkout(dataRef.current, d);
    if (!r) return null;
    dataRef.current = r.data; setData(r.data);
    return r.result;
  };
  /** Applies one habit/routine change synchronously, then unlocks any achievements it earned. Rejected changes change nothing. */
  const dailyAction = (fn: (d: Daily) => Out): Out & { levelUp?: { from: number; to: number } } => {
    const cur = dataRef.current; const r = fn(cur.daily ?? emptyDaily);
    if (!r.ok) return r;
    const fresh = dailyAchievements(r.daily).filter((id) => !cur.achievements[id]);
    const next: Data = { ...cur, daily: r.daily, achievements: { ...cur.achievements, ...Object.fromEntries(fresh.map((id) => [id, ymd(Date.now())])) } };
    const from = levelInfo(xpTotal(cur)).level, to = levelInfo(xpTotal(next)).level;
    dataRef.current = next; setData(next);
    return { ...r, levelUp: to > from ? { from, to } : undefined };
  };
  return <C.Provider value={{ firstSyncDone, data, set, journalAction, mealAction, resetAll, activateProgramme, restoreProgramme, ready, session, signOut, today, todayPlan, completeWorkout, dailyAction, cloud }}>{children}</C.Provider>;
}
