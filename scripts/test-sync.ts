/**
 * Multi-device sync: simulated phones sharing one fake cloud row that enforces the same compare-and-swap rule as the
 * real update (`.eq('updated_at', expected)`). Checks that nothing is lost and that failures never touch the phone.
 */
import { merge, stamp, syncOnce, syncStatus, emptyMeta, sectionOf, type SyncIO, type SyncMeta } from '../src/lib/sync';
import { cloudPayload } from '../src/lib/privacy';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };

let clock = 1_800_000_000_000;
const tick = () => (clock += 1000);
type Phone = { data: any; meta: SyncMeta };
const phone = (d: any): Phone => ({ data: d, meta: emptyMeta() });
const edit = (p: Phone, f: (d: any) => any) => { const next = f(p.data); p.meta = stamp(p.meta, p.data, next, tick()); p.data = next; };
const wk = (id: string, t: number): any => ({ id, startedAt: t, endedAt: t + 1, date: '2026-12-01', name: 'W ' + id, status: 'completed', plannedSets: 1, exercises: [], durationSec: 60, setsCompleted: 1, xp: 10, prs: [] });
const entry = (id: string, text: string, t: number): any => ({ id, date: '2026-12-01', kind: 'note', text, createdAt: t, updatedAt: t });
const habit = (id: string, name: string, deletedAt?: string): any => ({ id, name, description: '', days: [0, 1, 2, 3, 4, 5, 6], createdAt: '2026-12-01', ...(deletedAt ? { deletedAt } : {}) });
const plan = (title: string): any => ({ source: 'manual', days: [{ title, items: [{ id: 'pushup', sets: 3, reps: 10 }] }, null, null, null, null, null, null] });

/** One shared cloud row with compare-and-swap, plus switches to simulate failures and interleaved writes. */
function cloud() {
  let row: { data: any; updated_at: string } | null = null;
  const c = {
    get row() { return row; }, set row(r) { row = r; },
    failRead: false, failWrite: false, beforeWrite: null as null | (() => void), writes: 0,
    io(): SyncIO {
      return {
        read: async () => { if (c.failRead) throw new Error('Network request failed'); return row ? JSON.parse(JSON.stringify(row)) : null; },
        update: async (data, expected, next) => {
          if (c.failWrite) throw new Error('Network request failed');
          if (c.beforeWrite) { const f = c.beforeWrite; c.beforeWrite = null; f(); }
          if (!row || row.updated_at !== expected) return false;
          row = { data: JSON.parse(JSON.stringify(data)), updated_at: next }; c.writes++; return true;
        },
        insert: async (data, next) => { if (c.failWrite) throw new Error('Network request failed'); if (row) return false; row = { data: JSON.parse(JSON.stringify(data)), updated_at: next }; c.writes++; return true; },
      };
    },
  };
  return c;
}
const sync = async (p: Phone, c: ReturnType<typeof cloud>) => { const r = await syncOnce(c.io(), p.data, p.meta, () => tick()); if (r.ok) { p.data = r.data; p.meta = r.meta; } return r; };

(async () => {
  const base = { ...empty, onboarded: true, username: 'zaid', cloudSync: true, journalSync: true, programme: plan('Mine') };

  // ---------- stamping ----------
  const s0 = phone(base);
  edit(s0, (d) => ({ ...d, workouts: [wk('w1', 1)] }));
  ok('only the changed section is stamped', s0.meta.sections.workouts !== undefined && s0.meta.sections.profile === undefined && s0.meta.sections.journal === undefined);
  ok('device-only flags never sync (local mode stays per phone)', sectionOf('localOnly') === null && sectionOf('username') === 'profile' && sectionOf('programme') === 'programme');

  // ---------- two phones, workouts on both ----------
  const c = cloud();
  const A = phone({ ...base, workouts: [] }), B = phone({ ...base, workouts: [] });
  edit(A, (d) => ({ ...d, workouts: [wk('a1', 100)] }));
  await sync(A, c);
  edit(B, (d) => ({ ...d, workouts: [wk('b1', 200)] }));
  await sync(B, c);
  await sync(A, c);
  ok('workouts logged on two phones end up on both, nothing overwritten', A.data.workouts.map((w: any) => w.id).join() === 'a1,b1' && B.data.workouts.map((w: any) => w.id).join() === 'a1,b1' && c.row!.data.workouts.length === 2);

  // ---------- profile: newer wins ----------
  edit(B, (d) => ({ ...d, duration: 30 }));
  await sync(B, c);
  edit(A, (d) => ({ ...d, username: 'zaid_r' }));
  await sync(A, c); await sync(B, c);
  ok('profile changes: the newest edit wins on every phone', A.data.username === 'zaid_r' && B.data.username === 'zaid_r');

  // ---------- journal: edits, deletions ----------
  edit(A, (d) => ({ ...d, journal: [entry('j1', 'first', 300), entry('j2', 'second', 300)] }));
  await sync(A, c); await sync(B, c);
  ok('journal entries reach the other phone', B.data.journal.length === 2);
  edit(A, (d) => ({ ...d, journal: d.journal.filter((e: any) => e.id !== 'j1') }));
  edit(B, (d) => ({ ...d, journal: d.journal.map((e: any) => (e.id === 'j2' ? { ...e, text: 'edited on B', updatedAt: clock } : e)) }));
  await sync(A, c); await sync(B, c); await sync(A, c);
  ok('a journal entry deleted on one phone stays deleted (not brought back by the other)', !A.data.journal.some((e: any) => e.id === 'j1') && !B.data.journal.some((e: any) => e.id === 'j1') && !c.row!.data.journal.some((e: any) => e.id === 'j1'));
  ok('the newer edit of a journal entry wins', A.data.journal.find((e: any) => e.id === 'j2').text === 'edited on B');

  // ---------- journal sync off on one phone ----------
  const c2 = cloud();
  const P = phone({ ...base, journal: [entry('p1', 'synced from P', 10)] });
  await sync(P, c2);
  const Q = phone({ ...base, journalSync: false, journal: [entry('q1', 'private on Q', 20)] });
  await sync(Q, c2);
  ok('a phone with journal sync off never uploads its journal', !JSON.stringify(c2.row!.data.journal).includes('private on Q'));
  ok('...and never wipes the journal another phone synced (old bug)', c2.row!.data.journal.some((e: any) => e.id === 'p1'));
  ok('...and keeps its own private entries on the phone', Q.data.journal.length === 1 && Q.data.journal[0].id === 'q1');
  ok('the cloud payload still drops the journal when sync is off and nothing was synced before', cloudPayload({ ...base, journalSync: false, journal: [entry('x', 'secret', 1)] } as any).journal.length === 0);

  // ---------- programme ownership ----------
  const c3 = cloud();
  const M = phone({ ...base, programme: plan('Plan on M') });
  await sync(M, c3);
  const N = phone({ ...base, programme: plan('Plan on N') });
  edit(N, (d) => ({ ...d, username: 'n_user' }));
  await sync(N, c3); await sync(M, c3);
  ok('a merge never replaces the active programme on a phone', M.data.programme.days[0].title === 'Plan on M' && N.data.programme.days[0].title === 'Plan on N');
  const fresh = phone({ ...empty, cloudSync: true });
  await sync(fresh, c3);
  ok('a new phone (not set up) gets the profile, programme and history from the cloud', fresh.data.onboarded === true && !!fresh.data.programme && fresh.data.username === 'n_user');

  // ---------- habits and achievements ----------
  const c4 = cloud();
  const H1 = phone({ ...base, daily: { ...empty.daily, habits: [habit('h3', 'Read')] }, achievements: { first_workout: '2026-12-05' } });
  await sync(H1, c4);
  const H2 = phone({ ...base, daily: { ...empty.daily, habits: [habit('h3', 'Read')] }, achievements: { first_workout: '2026-12-02', first_pr: '2026-12-09' } });
  edit(H1, (d) => ({ ...d, daily: { ...d.daily, habits: [...d.daily.habits.map((h: any) => (h.id === 'h3' ? { ...h, deletedAt: '2026-12-10' } : h)), habit('h1', 'Stretch')], xp: { 'h|2026-12-10|h1': { xp: 5, date: '2026-12-10', kind: 'habit', name: 'Stretch' } } } }));
  edit(H2, (d) => ({ ...d, daily: { ...d.daily, habits: [...d.daily.habits, habit('h2', 'Water')], done: { 'h|2026-12-10|h2': true }, xp: { 'h|2026-12-10|h2': { xp: 5, date: '2026-12-10', kind: 'habit', name: 'Water' } } } }));
  await sync(H1, c4); await sync(H2, c4); await sync(H1, c4);
  const ids = (p: Phone) => p.data.daily.habits.map((h: any) => h.id).sort().join();
  ok('habits added on different phones are all kept', ids(H1) === 'h1,h2,h3' && ids(H2) === 'h1,h2,h3');
  ok('a habit deleted on one phone stays deleted', H1.data.daily.habits.find((h: any) => h.id === 'h3').deletedAt && H2.data.daily.habits.find((h: any) => h.id === 'h3').deletedAt);
  ok('check-ins and once-only XP from both phones are kept', H1.data.daily.done['h|2026-12-10|h2'] === true && Object.keys(H1.data.daily.xp).length === 2);
  ok('achievements are united, keeping the earliest unlock date', H1.data.achievements.first_workout === '2026-12-02' && H1.data.achievements.first_pr === '2026-12-09');

  // ---------- failures never touch the phone ----------
  const c5 = cloud();
  const F = phone({ ...base, workouts: [wk('f1', 1)] });
  const before = JSON.stringify(F.data); const ref = F.data;
  c5.failRead = true;
  const r1 = await sync(F, c5);
  c5.failRead = false; c5.failWrite = true;
  const r2 = await sync(F, c5);
  ok('offline: sync reports failure and the phone keeps exactly what it had', !r1.ok && r1.reason === 'offline' && !r2.ok && F.data === ref && JSON.stringify(F.data) === before);
  ok('status text never claims "synced" after a failure', !/^Synced/.test(syncStatus(r2, true, true, true)) && /safe on this phone/.test(syncStatus(r2, true, true, true)));
  c5.failWrite = false;
  const r3 = await sync(F, c5);
  ok('when the connection is back, the same data syncs normally', r3.ok && c5.row!.data.workouts[0].id === 'f1' && /^Synced/.test(syncStatus(r3, true, true, true)));

  // ---------- conflicting writes ----------
  const c6 = cloud();
  const X = phone({ ...base, workouts: [wk('x1', 1)] }), Y = phone({ ...base, workouts: [wk('y1', 2)] });
  await sync(X, c6);
  c6.beforeWrite = () => { c6.row = { data: { ...c6.row!.data, workouts: [...c6.row!.data.workouts, wk('z1', 3)] }, updated_at: new Date(tick()).toISOString() }; };   // another phone writes in between
  const r4 = await sync(Y, c6);
  ok('if another phone writes in between, the upload is retried and nothing it wrote is lost', r4.ok && ['x1', 'y1', 'z1'].every((id) => c6.row!.data.workouts.some((w: any) => w.id === id)) && Y.data.workouts.length === 3);

  // ---------- old cloud rows (before this fix) ----------
  const c7 = cloud();
  c7.row = { data: { ...base, workouts: [wk('old1', 1)], username: 'old_name' }, updated_at: new Date(clock - 5000).toISOString() };
  const L = phone({ ...base, workouts: [wk('new1', 2)] });
  edit(L, (d) => ({ ...d, username: 'new_name' }));
  await sync(L, c7);
  ok('an old cloud copy without sync data is merged, not overwritten, and newer local edits win', L.data.workouts.length === 2 && c7.row!.data.workouts.length === 2 && c7.row!.data.username === 'new_name');

  ok('merge with no cloud copy returns the phone data unchanged', merge(base as any, emptyMeta(), null, null).changed === false);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) throw new Error('tests failed');
})();
