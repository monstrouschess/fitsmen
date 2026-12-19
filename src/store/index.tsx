import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Exercise } from '../data/exercises';
import { resolveItem } from '../lib/programmeItems';
import { Approval, Activation, applyActivation, applyRestore, stripProgramme } from '../lib/programmeGuard';
import { applyWorkout, levelInfo, xpTotal } from '../lib/progress';
import { Daily, Out, emptyDaily, dailyAchievements, ymd } from '../lib/daily';
import type { Entry, JOut } from '../lib/journal';
import { VoiceSettings, defaultVoice } from '../lib/voice';
import { cloudPayload } from '../lib/privacy';

export type Item = { id: string; sets: number; reps?: number; seconds?: number; name?: string; rest?: number };
export type DayPlan = { title: string; items: Item[] };
export type Programme = { source: 'manual' | 'rules' | 'coach' | 'imported'; days: (DayPlan | null)[] };
export type SetLog = { exerciseId: string; set: number; reps?: number; seconds?: number; source?: 'camera' | 'manual' };
export type WorkoutDraft = { id: string; startedAt: number; endedAt: number; name: string; status: 'completed' | 'partial'; plannedSets: number; programmeDay?: number; exercises: { id: string; name: string; sets: SetLog[] }[] };
export type WorkoutRecord = WorkoutDraft & { date: string; durationSec: number; setsCompleted: number; xp: number; prs: string[] };
export type SaveResult = { record: WorkoutRecord; levelBefore: number; levelAfter: number; newAchievements: string[] };
export type LockApp = { id: string; name: string; on: boolean; custom?: boolean; pkg?: string };
export type Data = {
  daily: Daily; journal: Entry[]; journalSync: boolean; cloudSync: boolean; voice: VoiceSettings;
  focus: { enabled: boolean; apps: LockApp[] };
  workouts: WorkoutRecord[]; achievements: Record<string, string>;
  onboarded: boolean; localOnly: boolean; username: string; avatar: string; border: number; coach: number;
  age: string; heightCm: string; experience: 'beginner' | 'intermediate' | 'advanced'; limitations: string;
  goals: string[]; customGoal: string; env: 'home' | 'gym'; equipment: string[];
  days: number; restDays: number[]; duration: number; preferences: string;
  reminders: (string | null)[]; programme: Programme | null; programmeBackup: Programme | null;
};
export const empty: Data = {
  daily: emptyDaily, journal: [], journalSync: true, cloudSync: true, voice: defaultVoice,
  focus: { enabled: false, apps: [
    { id: 'instagram', name: 'Instagram', on: true, pkg: 'com.instagram.android' }, { id: 'tiktok', name: 'TikTok', on: true, pkg: 'com.zhiliaoapp.musically' },
    { id: 'snapchat', name: 'Snapchat', on: true, pkg: 'com.snapchat.android' }, { id: 'youtube', name: 'YouTube', on: true, pkg: 'com.google.android.youtube' } ] },
  workouts: [], achievements: {},
  onboarded: false, localOnly: false, username: '', avatar: 'flash', border: 1, coach: 0, age: '', heightCm: '', experience: 'beginner',
  limitations: '', goals: [], customGoal: '', env: 'home', equipment: [], days: 5, restDays: [], duration: 40, preferences: '',
  reminders: [null, null, null, null, null, null, null], programme: null, programmeBackup: null,
};
const KEY = 'fitsmen:v1';
type Ctx = { data: Data; set: (p: Partial<Omit<Data, 'programme' | 'programmeBackup'>>) => void; activateProgramme: (p: Programme, a?: Approval) => Activation; restoreProgramme: (a?: Approval) => Activation; ready: boolean; session: Session | null; signOut: () => Promise<void>; today: () => Exercise[] | null; todayPlan: () => { index: number; title: string } | null; completeWorkout: (d: WorkoutDraft) => SaveResult | null; dailyAction: (fn: (d: Daily) => Out) => Out & { levelUp?: { from: number; to: number } }; journalAction: (fn: (l: Entry[]) => JOut) => JOut; resetAll: () => void; cloud: string };
const C = createContext<Ctx>(null as unknown as Ctx);
export const useStore = () => useContext(C);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(empty);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [cloud, setCloud] = useState(supabase ? 'Not synced yet' : 'Cloud sync off: Supabase is not configured');
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try { const raw = await AsyncStorage.getItem(KEY); if (raw) setData({ ...empty, ...JSON.parse(raw) }); } catch {}
      if (supabase) { const { data: s } = await supabase.auth.getSession(); setSession(s.session); }
      loaded.current = true; setReady(true);
    })();
    const sub = supabase?.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub?.data.subscription.unsubscribe();
  }, []);

  // Save locally on every change; push to the cloud (debounced) when signed in.
  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
    if (!supabase || !session || !data.cloudSync) { if (supabase && session && !data.cloudSync) setCloud('Cloud sync is off. Your data stays on this phone.'); return; }
    const t = setTimeout(async () => {
      const { error } = await supabase!.from('profiles').upsert({ id: session.user.id, data: cloudPayload(data), updated_at: new Date().toISOString() });
      setCloud(error ? `Cloud sync failed: ${error.message}` : 'Synced to your account');
    }, 1500);
    return () => clearTimeout(t);
  }, [data, session]);

  // On login, restore saved cloud data if this phone has none yet.
  useEffect(() => {
    if (!supabase || !session) return;
    (async () => {
      const { data: row } = await supabase!.from('profiles').select('data').eq('id', session.user.id).maybeSingle();
      if (row?.data?.onboarded) setData((d) => (d.onboarded ? d : { ...empty, ...row.data }));
    })();
  }, [session?.user.id]);

  const dataRef = useRef(data); dataRef.current = data;
  const journalAction = (fn: (l: Entry[]) => JOut): JOut => { const cur = dataRef.current; const r = fn(cur.journal ?? []); if (!r.ok) return r; const next = { ...cur, journal: r.entries }; dataRef.current = next; setData(next); return r; };
  const resetAll = () => { dataRef.current = empty; setData(empty); };
  const set = (p: Partial<Omit<Data, 'programme' | 'programmeBackup'>>) => setData((d) => ({ ...d, ...stripProgramme(p) }));   // can never change the programme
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
  return <C.Provider value={{ data, set, journalAction, resetAll, activateProgramme, restoreProgramme, ready, session, signOut, today, todayPlan, completeWorkout, dailyAction, cloud }}>{children}</C.Provider>;
}
