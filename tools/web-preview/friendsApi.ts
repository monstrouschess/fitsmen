// WEB DESIGN PREVIEW ONLY (FITSMEN_PREVIEW_FRIENDS=1). Demo people, never real data, never bundled for Android.
import type { FriendsState } from '../../src/lib/friendsApi';
export { FriendsError } from './friendsError';
const ME = '00000000-0000-0000-0000-0000000000a1';
const now = Date.now();
let state: FriendsState = {
  me: { id: ME, username: 'zaid', avatar: 'flash', border: 1, level: 3, rank: 'Gym Rookie', inviteCode: 'K7M2Q9XA', shareLevel: true, shareXp: false, shareWorkouts: true, shareRecords: false },
  friends: [
    { id: 'f1', username: 'maya_runs', avatar: 'leaf', border: 1, level: 6, rank: 'Rep Goblin', shareLevel: true, shareXp: true, shareWorkouts: true, shareRecords: true,
      stats: { xp: 1260, workouts: 3, records: [{ name: 'Push-ups', value: 18, unit: 'reps' }, { name: 'Plank', value: 75, unit: 's' }] } },
    { id: 'f2', username: 'sam_lifts', avatar: 'barbell', border: 1, level: null, rank: null, shareLevel: false, shareXp: false, shareWorkouts: false, shareRecords: false, stats: null },
  ],
  incoming: [{ id: 'r1', userId: 'f3', createdAt: new Date(now).toISOString(), user: { id: 'f3', username: 'jo_moves', avatar: 'rocket', border: 1, level: 2, rank: 'Couch Gremlin', shareLevel: true, shareXp: false, shareWorkouts: false, shareRecords: false } }],
  outgoing: [],
  blocked: [],
  challenges: [{ id: 'c1', kind: 'workouts', weekStart: '2026-12-14', active: true, total: 7, entries: [
    { userId: 'f1', username: 'maya_runs', avatar: 'leaf', value: 3, you: false }, { userId: 'f2', username: 'sam_lifts', avatar: 'barbell', value: 0, you: false }, { userId: ME, username: 'zaid', avatar: 'flash', value: 4, you: true }] }],
  loadedAt: now,
};
export async function call(): Promise<any> { await new Promise((r) => setTimeout(r, 300)); return { ok: true, id: 'c2' }; }
export async function loadState(): Promise<FriendsState> { await new Promise((r) => setTimeout(r, 300)); return { ...state, loadedAt: Date.now() }; }
export async function syncMine() {}
export async function readCache() { return state; }
export async function writeCache() {}
export async function clearCache() {}
