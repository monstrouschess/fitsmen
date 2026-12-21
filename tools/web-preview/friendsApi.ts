// WEB DESIGN PREVIEW ONLY (FITSMEN_PREVIEW_FRIENDS=1). Demo people, never real data, never bundled for Android.
import type { FriendsState } from '../../src/lib/friendsApi';
export { FriendsError } from './friendsError';
const ME = '00000000-0000-0000-0000-0000000000a1';
const now = Date.now();
let state: FriendsState = {
  me: { id: ME, username: 'zaid', avatar: 'flash', border: 1, level: 3, rank: 'Rabbit', inviteCode: 'K7M2Q9XA', shareLevel: true, shareXp: true, shareWorkouts: true, shareRecords: false },
  myWeekXp: 260,
  friends: [
    { id: 'f4', username: 'jo_moves', avatar: 'rocket', border: 1, level: 13, rank: 'Tiger', shareLevel: true, shareXp: true, shareWorkouts: true, shareRecords: false,
      stats: { xp: 7400, workouts: 4, records: null, weekXp: 410, thisWeek: true } },
    { id: 'f5', username: 'kai_k', avatar: 'bicycle', border: 1, level: 6, rank: 'Wolf', shareLevel: true, shareXp: true, shareWorkouts: false, shareRecords: false,
      stats: { xp: 1650, workouts: null, records: null, weekXp: 180, thisWeek: true } },
    { id: 'f1', username: 'maya_runs', avatar: 'leaf', border: 1, level: 9, rank: 'Bull', shareLevel: true, shareXp: true, shareWorkouts: true, shareRecords: true,
      stats: { xp: 3420, workouts: 3, records: [{ name: 'Push-ups', value: 18, unit: 'reps' }, { name: 'Plank', value: 75, unit: 's' }], weekXp: 340, thisWeek: true } },
    { id: 'f2', username: 'sam_lifts', avatar: 'barbell', border: 1, level: null, rank: null, shareLevel: false, shareXp: false, shareWorkouts: false, shareRecords: false, stats: null },
  ],
  incoming: [{ id: 'r1', userId: 'f3', createdAt: new Date(now).toISOString(), user: { id: 'f3', username: 'ali_gains', avatar: 'trophy', border: 1, level: 2, rank: 'Alley Cat', shareLevel: true, shareXp: false, shareWorkouts: false, shareRecords: false } }],
  outgoing: [],
  blocked: [],
  challenges: [{ id: 'c1', kind: 'workouts', weekStart: '2026-12-14', active: true, total: 11, entries: [
    { userId: 'f4', username: 'jo_moves', avatar: 'rocket', value: 4, you: false }, { userId: 'f1', username: 'maya_runs', avatar: 'leaf', value: 3, you: false },
    { userId: 'f2', username: 'sam_lifts', avatar: 'barbell', value: 0, you: false }, { userId: ME, username: 'zaid', avatar: 'flash', value: 4, you: true }] }],
  records: [
    { userId: 'f4', exercise: 'pushup', value: 42, source: 'camera', setAt: '2026-12-20' }, { userId: ME, exercise: 'pushup', value: 30, source: 'camera', setAt: '2026-12-21' },
    { userId: 'f1', exercise: 'pushup', value: 18, source: 'camera', setAt: '2026-12-19' }, { userId: 'f1', exercise: 'plank', value: 95, source: 'camera', setAt: '2026-12-19' }, { userId: ME, exercise: 'plank', value: 70, source: 'camera', setAt: '2026-12-21' }, { userId: 'f4', exercise: 'squat', value: 55, source: 'camera', setAt: '2026-12-20' },
  ],
  weekly: [{ userId: 'f1', exercise: 'pushup', value: 18, source: 'camera', setAt: '2026-12-21' }, { userId: ME, exercise: 'pushup', value: 30, source: 'camera', setAt: '2026-12-21' }],
  duels: [
    { id: 'du1', challenger: 'f4', opponent: ME, exercise: 'pushup', target: 42, createdAt: new Date(now - 4 * 3600e3).toISOString(), expiresAt: new Date(now + 20 * 3600e3).toISOString(), status: 'open', beatValue: null },
    { id: 'du2', challenger: ME, opponent: 'f1', exercise: 'plank', target: 70, createdAt: new Date(now - 30 * 3600e3).toISOString(), expiresAt: new Date(now - 6 * 3600e3).toISOString(), status: 'open', beatValue: null },
  ],
  weeks: [
    { userId: 'f4', weekStart: '2026-12-07', weekXp: 520 }, { userId: 'f4', weekStart: '2026-12-14', weekXp: 610 }, { userId: 'f4', weekStart: '2026-12-21', weekXp: 410 },
    { userId: 'f1', weekStart: '2026-12-07', weekXp: 300 }, { userId: 'f1', weekStart: '2026-12-14', weekXp: 450 }, { userId: 'f1', weekStart: '2026-12-21', weekXp: 340 },
    { userId: 'f5', weekStart: '2026-12-14', weekXp: 220 }, { userId: 'f5', weekStart: '2026-12-21', weekXp: 180 },
    { userId: ME, weekStart: '2026-12-07', weekXp: 380 }, { userId: ME, weekStart: '2026-12-14', weekXp: 420 },
  ],
  feed: [
    { id: 6, userId: 'f4', kind: 'workout', body: 'finished Upper body', at: new Date(now - 25 * 60e3).toISOString() },
    { id: 5, userId: 'f1', kind: 'record', body: 'set a new record: 95 s plank', at: new Date(now - 3 * 3600e3).toISOString() },
    { id: 4, userId: ME, kind: 'workout', body: 'finished Legs and core', at: new Date(now - 5 * 3600e3).toISOString() },
    { id: 3, userId: 'f4', kind: 'duel', body: 'won a duel with 42 push-ups', at: new Date(now - 20 * 3600e3).toISOString() },
    { id: 2, userId: 'f1', kind: 'workout', body: 'finished Full body', at: new Date(now - 28 * 3600e3).toISOString() },
    { id: 1, userId: ME, kind: 'record', body: 'set a new record: 30 push-ups', at: new Date(now - 50 * 3600e3).toISOString() },
  ],
  loadedAt: now,
};
export async function call(action?: string, body: any = {}): Promise<any> {
  await new Promise((r) => setTimeout(r, 300));
  if (action === 'createDuel') return { ok: true, id: 'du3', target: 30 };
  if (action === 'setRecord') {
    const old = state.records?.find((r) => r.userId === ME && r.exercise === body.exercise);
    if (old && old.value >= body.value) return { ok: true, improved: false, best: old.value };
    state = { ...state, records: [...(state.records ?? []).filter((r) => !(r.userId === ME && r.exercise === body.exercise)), { userId: ME, exercise: body.exercise, value: body.value, source: body.source, setAt: '2026-12-21' }] };
    return { ok: true, improved: true, best: body.value, previous: old?.value ?? null };
  }
  return { ok: true, id: 'c2' };
}
export async function loadState(): Promise<FriendsState> { await new Promise((r) => setTimeout(r, 300)); return { ...state, loadedAt: Date.now() }; }
export async function syncMine() {}
export async function readCache() { return state; }
export async function writeCache() {}
export async function clearCache() {}
