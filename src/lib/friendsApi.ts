// Friends client: reads go straight to Supabase (RLS decides what is visible); every write goes through the
// `friends` Edge Function. Failures become a FriendsError with a plain-language message. The last good state is
// cached on the phone so the screen still shows something offline (clearly marked as not up to date).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Data } from '../store';
import { classifyInvoke, errorText, statsPayload, weekNumbers, challengeValue, type CheerRow, type ChallengeKind, type Privacy, type SharedRecord, type RecordRow, type Duel } from './friendsLogic';

export class FriendsError extends Error { constructor(public kind: string) { super(errorText(kind)); } }

export type PublicProfile = { id: string; username: string; avatar: string; border: number; level: number | null; rank: string | null; inviteCode?: string; allowNudges?: boolean } & Privacy;
export type Friend = PublicProfile & { stats: { xp: number | null; workouts: number | null; records: SharedRecord[] | null; weekXp: number | null; thisWeek: boolean } | null };
export type Request = { id: string; user: PublicProfile | null; userId: string; createdAt: string };
export type Standing = { userId: string; username: string; avatar: string; value: number; you: boolean };
export type Challenge = { id: string; kind: ChallengeKind; weekStart: string; active: boolean; total: number; entries: Standing[]; hp?: number | null; defeatedAt?: string | null };
export type FriendsState = { myWeekXp?: number | null; me: PublicProfile | null; friends: Friend[]; incoming: Request[]; outgoing: Request[]; blocked: string[]; challenges: Challenge[]; records?: RecordRow[]; weekly?: RecordRow[]; duels?: Duel[]; feed?: FeedItem[]; cheers?: CheerRow[]; weeks?: WeekXp[]; days?: { userId: string; day: string }[]; nudgesSent?: { to: string; day: string }[]; notifications?: Notif[]; loadedAt: number };
export type Notif = { id: number; kind: string; body: string; at: string; read: boolean };
export type WeekXp = { userId: string; weekStart: string; weekXp: number | null };
export type FeedItem = { id: number; userId: string; kind: 'workout' | 'record' | 'duel' | 'raid'; body: string; at: string };

const TIMEOUT = 12000;
const withTimeout = <T,>(p: Promise<T>, ms = TIMEOUT): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new FriendsError('timeout')), ms))]);

/** Calls the friends Edge Function. Throws FriendsError on any failure, including a domain error like not_found. */
export async function call<T = any>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new FriendsError('not_configured');
  let res: { data: any; error: any };
  try { res = await withTimeout(supabase.functions.invoke('friends', { body: { action, ...body } })); }
  catch (e) { throw e instanceof FriendsError ? e : new FriendsError('offline'); }
  let status: number | undefined, bodyError: string | undefined;
  if (res.error instanceof FunctionsHttpError) {
    status = (res.error.context as any)?.status;
    try { bodyError = (await res.error.context.json())?.error; } catch {}
  }
  const kind = classifyInvoke({ errorName: res.error?.name, status, bodyError, dataError: res.data?.error });
  if (kind) throw new FriendsError(kind);
  return res.data as T;
}

const mapProfile = (r: any): PublicProfile => ({ id: r.id, username: r.username, avatar: r.avatar, border: r.border, level: r.level, rank: r.rank, inviteCode: r.invite_code,
  shareLevel: r.share_level, shareXp: r.share_xp, shareWorkouts: r.share_workouts, shareRecords: r.share_records, allowNudges: r.allow_nudges !== false });

/** Loads everything the Friends screens show, in parallel, then the standings of this week's challenges. */
export async function loadState(myId: string): Promise<FriendsState> {
  if (!supabase) throw new FriendsError('not_configured');
  const sb = supabase;
  const q = async <T,>(p: PromiseLike<{ data: T | null; error: any }>): Promise<T> => {
    const r = await withTimeout(Promise.resolve(p)).catch((e) => { throw e instanceof FriendsError ? e : new FriendsError('offline'); });
    if (r.error) throw new FriendsError(/JWT|token/i.test(r.error.message ?? '') ? 'session_expired' : /fetch|network/i.test(r.error.message ?? '') ? 'offline' : 'server');
    return (r.data ?? []) as T;
  };
  const [profiles, links, blocks, stats, challenges] = await Promise.all([
    q<any[]>(sb.from('public_profiles').select('*')),
    q<any[]>(sb.from('friendships').select('id, requester, addressee, status, created_at')),
    q<any[]>(sb.from('blocks').select('blocked')),
    q<any[]>(sb.from('weekly_stats').select('user_id, week_start, xp, workouts, records, week_xp').order('week_start', { ascending: false })),
    q<any[]>(sb.from('challenges').select('id, kind, week_start').order('created_at', { ascending: false }).limit(10)),
  ]);
  // Records are newer than the rest of Friends: if the server does not have them yet, the board is just empty.
  const recordRows = await withTimeout(Promise.resolve(sb.from('records').select('user_id, exercise, value, source, set_at'))).then((r: any) => (r.error ? [] : r.data ?? [])).catch(() => []);
  const tolerant = (p: PromiseLike<any>) => withTimeout(Promise.resolve(p)).then((r: any) => (r.error ? [] : r.data ?? [])).catch(() => []);
  const thisWeek = (() => { const d = new Date(); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); })();
  const [weeklyRows, duelRows, feedRows] = await Promise.all([
    tolerant(sb.from('record_weekly').select('user_id, exercise, value, week_start').eq('week_start', thisWeek)),
    tolerant(sb.from('duels').select('*').order('created_at', { ascending: false }).limit(30)),
    tolerant(sb.from('activity').select('id, user_id, kind, body, created_at').order('created_at', { ascending: false }).limit(25)),
  ]);
  // The week (Monday to today, phone's dates), nudges I sent this week and my notifications. Newer tables: if the
  // server does not have them yet, these are just empty.
  const monday = mondayOf(new Date());
  const [dayRows, nudgeRows, notifRows] = await Promise.all([
    tolerant(sb.from('workout_days').select('user_id, day').gte('day', monday)),
    tolerant(sb.from('nudges').select('to_user, day').eq('from_user', myId).gte('day', monday)),
    tolerant(sb.from('notifications').select('id, kind, body, created_at, read_at').order('created_at', { ascending: false }).limit(30)),
  ]);
  // Cheers are newer than the feed: if the server does not have them yet, there are just none.
  const feedIds = (feedRows as any[]).map((r) => r.id);
  const cheerRows: CheerRow[] = feedIds.length ? await tolerant(sb.from('cheers').select('activity_id, user_id, kind').in('activity_id', feedIds)) : [];
  const byId = new Map(profiles.map((p) => [p.id, mapProfile(p)]));
  const latest = new Map<string, any>(); for (const s of stats) if (!latest.has(s.user_id)) latest.set(s.user_id, s);
  const other = (l: any) => (l.requester === myId ? l.addressee : l.requester);
  const currentWeek = (() => { const d = new Date(); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); })();   // server weeks are UTC
  const friends: Friend[] = links.filter((l) => l.status === 'accepted').map((l) => byId.get(other(l))).filter(Boolean).map((p) => {
    const s = latest.get(p!.id);
    return { ...p!, stats: s ? { xp: s.xp, workouts: s.workouts, records: s.records, weekXp: s.week_xp ?? null, thisWeek: s.week_start === currentWeek } : null };
  }).sort((a, b) => a.username.localeCompare(b.username));
  const req = (l: any): Request => ({ id: l.id, userId: other(l), user: byId.get(other(l)) ?? null, createdAt: l.created_at });
  const standings = await Promise.all(challenges.map((c) => call<any>('standings', { challengeId: c.id }).catch(() => null)));
  return {
    me: byId.get(myId) ?? null,
    myWeekXp: latest.get(myId)?.week_start === currentWeek ? latest.get(myId)?.week_xp ?? null : null,
    friends,
    incoming: links.filter((l) => l.status === 'pending' && l.addressee === myId).map(req),
    outgoing: links.filter((l) => l.status === 'pending' && l.requester === myId).map(req),
    blocked: blocks.map((b) => b.blocked),
    challenges: standings.filter(Boolean).map((s: any) => ({ id: s.id, kind: s.kind, weekStart: s.weekStart, active: s.active, total: s.total, entries: s.entries, hp: s.hp ?? null, defeatedAt: s.defeatedAt ?? null })),
    records: (recordRows as any[]).map((r) => ({ userId: r.user_id, exercise: r.exercise, value: r.value, source: r.source, setAt: r.set_at })),
    weeks: stats.map((s: any) => ({ userId: s.user_id, weekStart: s.week_start, weekXp: s.week_xp ?? null })),
    feed: (feedRows as any[]).map((r) => ({ id: r.id, userId: r.user_id, kind: r.kind, body: r.body, at: r.created_at })),
    cheers: cheerRows,
    days: (dayRows as any[]).map((r) => ({ userId: r.user_id, day: String(r.day).slice(0, 10) })),
    nudgesSent: (nudgeRows as any[]).map((r) => ({ to: r.to_user, day: String(r.day).slice(0, 10) })),
    notifications: (notifRows as any[]).map((r) => ({ id: r.id, kind: r.kind, body: r.body, at: r.created_at, read: !!r.read_at })),
    weekly: (weeklyRows as any[]).map((r) => ({ userId: r.user_id, exercise: r.exercise, value: r.value, source: 'camera' as const, setAt: r.week_start })),
    duels: (duelRows as any[]).map((r) => ({ id: r.id, challenger: r.challenger, opponent: r.opponent, exercise: r.exercise, target: r.target, createdAt: r.created_at, expiresAt: r.expires_at, status: r.status, beatValue: r.beat_value })),
    loadedAt: Date.now(),
  };
}

/** Publishes this week's shareable numbers and the caller's own progress in active challenges. Best effort. */
export async function syncMine(data: Data, state: FriendsState | null): Promise<void> {
  if (!state?.me) return;
  const now = Date.now();
  await call('publishStats', statsPayload(data, now));
  const n = weekNumbers(data, now);
  await Promise.all(state.challenges.filter((c) => c.active).map((c) => call('challengeProgress', { challengeId: c.id, value: challengeValue(c.kind, n) }).catch(() => undefined)));
  // Days with a finished workout in the last 8 days, for the friends' week view (only dates, nothing else).
  const days = workoutDays(data, now);
  if (days.length) await call('logDays', { days }).catch(() => undefined);
}

const pad2 = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** Monday of this week (the phone's own calendar), YYYY-MM-DD. */
export function mondayOf(d: Date): string { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return localDay(x); }
/** Dates (YYYY-MM-DD) of finished workouts in the last 8 days. */
export function workoutDays(data: Pick<Data, 'workouts'>, now: number): string[] {
  const from = localDay(new Date(now - 8 * 86400000));
  return [...new Set(data.workouts.filter((w) => w.status === 'completed' && w.date >= from).map((w) => w.date))].slice(0, 14);
}
export const nudge = (friendId: string, day: string) => call('nudge', { friendId, day });
export const readNotifications = () => call('readNotifications').catch(() => undefined);
export const setNudges = (allow: boolean) => call('setNudges', { allow });

const key = (uid: string) => `fitsmen:friends:${uid}`;
export async function readCache(uid: string): Promise<FriendsState | null> { try { const r = await AsyncStorage.getItem(key(uid)); return r ? JSON.parse(r) : null; } catch { return null; } }
export async function writeCache(uid: string, s: FriendsState) { try { await AsyncStorage.setItem(key(uid), JSON.stringify(s)); } catch {} }
export async function clearCache(uid: string) { try { await AsyncStorage.removeItem(key(uid)); } catch {} }

/** After a finished workout: tell friends (only if Workouts is shared; the server checks). Best effort, never blocks. */
export async function postWorkout(name: string): Promise<void> { try { if (supabase) await call('postWorkout', { name: name.slice(0, 60) }); } catch { /* offline or no friends profile: nothing posted */ } }
