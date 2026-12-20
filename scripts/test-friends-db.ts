/**
 * Row-level security and server-function tests for the Friends schema, run against a REAL Postgres
 * (PGlite: the Postgres source compiled to WebAssembly, in-process, no server or Docker needed).
 * Supabase's environment is reproduced: anon / authenticated / service_role roles, auth.users, auth.uid()
 * read from the JWT claims, and Supabase's default grants (everything granted, so the migration's own
 * revokes and policies are what is being tested).
 */
import { readFileSync } from 'fs';
import { makeDb } from './friendsDb';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c', D = '00000000-0000-0000-0000-00000000000d';

(async () => {
  const db = await makeDb();
  // Re-running the migrations must be safe.
  let rerun = true; try { await db.exec(readFileSync('supabase/migrations/0001_profiles.sql', 'utf8')); await db.exec(readFileSync('supabase/migrations/0002_social.sql', 'utf8')); await db.exec(readFileSync('supabase/migrations/0003_leaderboard.sql', 'utf8')); } catch (e) { rerun = false; console.log(e); }
  ok('migrations are idempotent (running them twice works)', rerun);

  for (const [id, n] of [[A, 'a'], [B, 'b'], [C, 'c'], [D, 'd']]) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${n}@test.local`]);
  for (const id of [A, B, C, D]) await db.query(`insert into public.profiles (id, data) values ($1, $2)`, [id, JSON.stringify({ journal: [{ text: `secret of ${id}` }], daily: { habits: ['h'] }, workouts: [{ id: 'w' }] })]);

  /** Run SQL as a signed-in user (role authenticated, auth.uid() = user). Returns rows, or the error message. */
  const as = async (user: string | null, sql: string, params: unknown[] = []): Promise<any[] | string> => {
    await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false);`);
    try { return (await db.query(sql, params)).rows as any[]; } catch (e: any) { return String(e.message ?? e); } finally { await db.exec('reset role'); }
  };
  /** Call a server function the way the Edge Function does (service_role, caller id passed in). */
  const server = async (fn: string, args: unknown[]): Promise<any> => {
    await db.exec('set role service_role');
    try { const ph = args.map((_, i) => `$${i + 1}`).join(', '); return ((await db.query(`select public.${fn}(${ph}) as r`, args)).rows[0] as any).r; } finally { await db.exec('reset role'); }
  };
  const rows = (r: any[] | string) => (Array.isArray(r) ? r : []);
  const denied = (r: any[] | string) => typeof r === 'string' && /permission denied/i.test(r);

  // ---------- private data ----------
  const own = await as(A, 'select id, data from public.profiles');
  ok('user A reads only their own profiles row (private data of B, C, D invisible)', rows(own).length === 1 && rows(own)[0].id === A);
  ok("user A cannot read B's profiles.data even when asking for it directly", rows(await as(A, 'select data from public.profiles where id = $1', [B])).length === 0);
  ok('anon (not signed in) cannot read any profile data', rows(await as(null, 'select * from public.profiles')).length === 0);

  // ---------- server functions are not callable by clients ----------
  ok('a signed-in client cannot call server functions directly (could fake the caller id)', denied(await as(A, `select public.fs_send_request($1, 'b', null)`, [C])) && denied(await as(A, `select public.fs_respond($1, $2, true)`, [B, A])) && denied(await as(A, `select public.fs_challenge_progress($1, $2, 5)`, [B, A])));
  ok('anon cannot call server functions either', denied(await as(null, `select public.fs_upsert_profile($1, 'x_x', 'flash', 1, true, false, false, false)`, [A])));

  // ---------- profiles ----------
  const up = (id: string, u: string, flags: [boolean, boolean, boolean, boolean] = [true, false, false, false]) => server('fs_upsert_profile', [id, u, 'flash', 1, ...flags]);
  ok('usernames are validated (3-20 lowercase letters, digits, underscore)', (await up(A, 'A')).error === 'bad_username' && (await up(A, 'has space')).error === 'bad_username' && (await up(A, "x'; drop table x;--")).error === 'bad_username');
  ok('profile created; username stored lowercase', (await up(A, '  Alice_1 ')).username === 'alice_1');
  await up(B, 'bob'); await up(C, 'carol'); await up(D, 'dan');
  ok('usernames are unique', (await up(C, 'bob')).error === 'username_taken');
  ok('privacy defaults: only level is shared', (() => true)() && rows(await as(A, 'select share_level, share_xp, share_workouts, share_records from public.public_profiles where id = $1', [A]))[0]?.share_level === true
    && rows(await as(A, 'select share_xp, share_workouts, share_records from public.public_profiles where id = $1', [A])).every((r) => !r.share_xp && !r.share_workouts && !r.share_records));
  ok("strangers cannot see each other's public profile", rows(await as(A, 'select * from public.public_profiles where id <> $1', [A])).length === 0 && rows(await as(C, 'select username from public.public_profiles')).length === 1);
  ok('clients cannot write profiles, friendships, stats or challenges directly',
    denied(await as(A, `update public.public_profiles set username = 'hacked' where id = $1`, [A])) && denied(await as(A, `insert into public.friendships (requester, addressee, status) values ($1, $2, 'accepted')`, [A, B]))
    && denied(await as(A, `insert into public.weekly_stats (user_id, week_start, xp) values ($1, current_date, 999)`, [B])) && denied(await as(A, `delete from public.blocks`)));

  // ---------- requests ----------
  ok('request to an unknown username says not_found', (await server('fs_send_request', [A, 'nobody_here', null])).error === 'not_found');
  ok('cannot befriend yourself', (await server('fs_send_request', [A, 'alice_1', null])).error === 'self');
  ok('request by username works and is pending', (await server('fs_send_request', [A, 'bob', null])).status === 'pending');
  ok('sending the same request twice is refused', (await server('fs_send_request', [A, 'bob', null])).error === 'already_pending');
  const reqB = rows(await as(B, 'select id, requester, addressee, status from public.friendships'));
  ok('a pending request is visible to the two people involved', reqB.length === 1 && reqB[0].requester === A && rows(await as(A, 'select id from public.friendships')).length === 1);
  ok('a pending request is invisible to everyone else', rows(await as(C, 'select id from public.friendships')).length === 0 && rows(await as(null, 'select id from public.friendships')).length === 0);
  ok('the two people in a pending request can see each other\'s public profile; others cannot', rows(await as(B, 'select username from public.public_profiles where id = $1', [A])).length === 1 && rows(await as(C, 'select username from public.public_profiles where id = $1', [A])).length === 0);
  ok('pending is not friendship: no shared stats are visible yet', (await server('fs_publish_stats', [A, 3, 'Gym Rookie', 250, 2, null])).ok === true && rows(await as(B, 'select * from public.weekly_stats where user_id = $1', [A])).length === 0);
  ok('a user cannot accept a request addressed to someone else', (await server('fs_respond', [C, reqB[0].id, true])).error === 'not_found' && rows(await as(B, 'select status from public.friendships'))[0].status === 'pending');
  ok('the sender cannot accept their own request', (await server('fs_respond', [A, reqB[0].id, true])).error === 'not_found');
  ok('the addressee can accept', (await server('fs_respond', [B, reqB[0].id, true])).ok === true && rows(await as(A, 'select status from public.friendships'))[0].status === 'accepted');
  ok('accepting again does nothing', (await server('fs_respond', [B, reqB[0].id, true])).error === 'not_found');
  ok('friends can request again? no: already_friends', (await server('fs_send_request', [B, 'alice_1', null])).error === 'already_friends');

  // ---------- invite code + crossing requests ----------
  const code = rows(await as(D, 'select invite_code from public.public_profiles where id = $1', [D]))[0].invite_code;
  ok('request by invite code works', (await server('fs_send_request', [A, null, code.toLowerCase()])).status === 'pending');
  ok('if they already asked you, asking back accepts it', (await server('fs_send_request', [D, 'alice_1', null])).status === 'accepted');

  // ---------- declined cooldown ----------
  await server('fs_send_request', [C, 'bob', null]);
  const reqC = rows(await as(B, `select id from public.friendships where requester = $1`, [C]))[0];
  await server('fs_respond', [B, reqC.id, false]);
  ok('after a decline the sender must wait before asking again', (await server('fs_send_request', [C, 'bob', null])).error === 'try_later');
  ok('a declined request does not make them friends', rows(await as(C, 'select * from public.weekly_stats where user_id = $1', [B])).length === 0);

  // ---------- shared stats ----------
  await server('fs_publish_stats', [B, 4, 'Gym Rookie', 400, 3, JSON.stringify([{ name: 'Push-ups', value: 20, unit: 'reps' }])]);
  let bs = rows(await as(A, 'select xp, workouts, records from public.weekly_stats where user_id = $1', [B]))[0];
  ok('friends see only what was shared: XP, workouts and records are hidden by default', bs && bs.xp === null && bs.workouts === null && bs.records === null);
  ok('level is shared by default', rows(await as(A, 'select level from public.public_profiles where id = $1', [B]))[0].level === 4);
  await up(B, 'bob', [true, true, true, true]);
  await server('fs_publish_stats', [B, 4, 'Gym Rookie', 400, 3, JSON.stringify([{ name: 'Push-ups', value: 20, unit: 'reps' }])]);
  bs = rows(await as(A, 'select xp, workouts, records from public.weekly_stats where user_id = $1', [B]))[0];
  ok('after opting in, friends see XP, workouts this week and records', bs.xp === 400 && bs.workouts === 3 && bs.records[0].value === 20);
  ok('non-friends still see nothing', rows(await as(C, 'select * from public.weekly_stats where user_id = $1', [B])).length === 0);
  await up(B, 'bob', [false, false, true, false]);
  bs = rows(await as(A, 'select xp, workouts, records from public.weekly_stats where user_id = $1', [B]))[0];
  ok('turning sharing off removes the already-published numbers', bs.xp === null && bs.workouts === 3 && bs.records === null && rows(await as(A, 'select level from public.public_profiles where id = $1', [B]))[0].level === null);
  ok('stats are validated (no negative or absurd values, bounded records)', (await server('fs_publish_stats', [B, 4, 'x', -5, 3, null])).error === 'bad_input' && (await server('fs_publish_stats', [B, 4, 'x', 1, 99, null])).error === 'bad_input'
    && (await server('fs_publish_stats', [B, 4, 'x', 1, 1, JSON.stringify([{ name: 'x', value: 'lots', unit: 'reps' }])])).error === 'bad_input');

  // ---------- leaderboard (weekly XP, 0003) ----------
  await up(B, 'bob', [true, false, true, false]);
  await server('fs_publish_stats', [B, 4, 'Gym Rookie', 400, 3, null, 120]);
  ok('weekly XP is hidden unless the person shares XP (not on the leaderboard by default)', rows(await as(A, 'select week_xp from public.weekly_stats where user_id = $1', [B]))[0].week_xp === null);
  await up(B, 'bob', [true, true, true, false]);
  await server('fs_publish_stats', [B, 4, 'Gym Rookie', 400, 3, null, 120]);
  ok('after joining, friends see weekly XP; strangers still see nothing', rows(await as(A, 'select week_xp from public.weekly_stats where user_id = $1', [B]))[0].week_xp === 120 && rows(await as(C, 'select * from public.weekly_stats where user_id = $1', [B])).length === 0);
  ok('weekly XP is validated (not negative, not above total XP)', (await server('fs_publish_stats', [B, 4, 'x', 400, 3, null, -1])).error === 'bad_input' && (await server('fs_publish_stats', [B, 4, 'x', 400, 3, null, 401])).error === 'bad_input');
  await up(B, 'bob', [true, false, true, false]);
  ok('leaving the leaderboard clears weekly XP straight away', rows(await as(A, 'select week_xp, xp from public.weekly_stats where user_id = $1', [B]))[0].week_xp === null);
  ok('the new publish function is server-only too', denied(await as(A, `select public.fs_publish_stats($1, 3, 'x', 1, 1, null, 1)`, [A])));

  // ---------- challenges ----------
  ok('a challenge can only include friends', (await server('fs_challenge_create', [A, 'workouts', [C]])).error === 'not_friends');
  const ch = await server('fs_challenge_create', [A, 'workouts', [B, D]]);
  ok('a weekly challenge is created with friends', ch.ok === true && rows(await as(B, 'select id from public.challenges')).length === 1);
  ok('participants see the challenge; outsiders do not', rows(await as(C, 'select id from public.challenges')).length === 0 && rows(await as(C, 'select * from public.challenge_progress')).length === 0 && (await server('fs_challenge_standings', [C, ch.id])).error === 'not_found');
  ok('a participant updates their own progress', (await server('fs_challenge_progress', [B, ch.id, 3])).ok === true);
  ok('progress is capped per challenge type', (await server('fs_challenge_progress', [B, ch.id, 50])).error === 'bad_value' && (await server('fs_challenge_progress', [B, ch.id, -1])).error === 'bad_value');
  ok('a user cannot inflate another user\'s progress (no direct writes; the server writes only the caller\'s row)',
    denied(await as(A, 'update public.challenge_progress set value = 21 where user_id = $1', [B])) && denied(await as(A, 'insert into public.challenge_progress (challenge_id, user_id, value) values ($1, $2, 21)', [ch.id, B]))
    && (await server('fs_challenge_progress', [A, ch.id, 2])).ok === true && rows(await as(B, 'select value from public.challenge_progress where user_id = $1', [B]))[0].value === 3);
  ok('an outsider cannot post progress into a challenge', (await server('fs_challenge_progress', [C, ch.id, 5])).error === 'not_found');
  const st = await server('fs_challenge_standings', [A, ch.id]);
  ok('standings are alphabetical (not a ranking), include a group total and mark you', st.total === 5 && st.entries.map((e: any) => e.username).join() === 'alice_1,bob,dan' && st.entries.find((e: any) => e.you).username === 'alice_1');

  // ---------- blocking ----------
  ok('blocking works', (await server('fs_block', [B, A])).ok === true);
  ok('a block ends the friendship and hides both profiles from each other', rows(await as(A, 'select * from public.friendships where requester = $1 or addressee = $1', [B])).length === 0
    && rows(await as(A, 'select * from public.public_profiles where id = $1', [B])).length === 0 && rows(await as(B, 'select * from public.public_profiles where id = $1', [A])).length === 0);
  ok('blocked users cannot see each other\'s stats or challenge progress', rows(await as(A, 'select * from public.weekly_stats where user_id = $1', [B])).length === 0
    && rows(await as(A, 'select * from public.challenge_progress where user_id = $1', [B])).length === 0 && !(await server('fs_challenge_standings', [A, ch.id])).entries.some((e: any) => e.username === 'bob'));
  ok('a blocked user cannot send a request (looks like not_found, so the block is not revealed)', (await server('fs_send_request', [A, 'bob', null])).error === 'not_found' && (await server('fs_send_request', [B, 'alice_1', null])).error === 'not_found');
  ok('only the blocker can see the block', rows(await as(B, 'select * from public.blocks')).length === 1 && rows(await as(A, 'select * from public.blocks')).length === 0);
  // Defence in depth: even if a friendship row somehow survived a block, the policies still hide everything.
  await db.query(`insert into public.friendships (requester, addressee, status) values ($1, $2, 'accepted')`, [A, B]);
  ok('even with a leftover friendship row, a block still hides profile and stats (policy layer, not just cleanup)', rows(await as(A, 'select * from public.public_profiles where id = $1', [B])).length === 0
    && rows(await as(A, 'select * from public.weekly_stats where user_id = $1', [B])).length === 0);
  await db.query(`delete from public.friendships where least(requester, addressee) = least($1::uuid, $2::uuid) and greatest(requester, addressee) = greatest($1::uuid, $2::uuid)`, [A, B]);
  ok('unblocking lifts the block but does not restore the friendship', (await server('fs_unblock', [B, A])).ok === true && rows(await as(A, 'select * from public.public_profiles where id = $1', [B])).length === 0);

  // ---------- remove, report ----------
  ok('removing a friend works and hides their stats again', (await server('fs_remove', [A, D])).ok === true && rows(await as(A, 'select * from public.weekly_stats where user_id = $1', [D])).length === 0);
  ok('reports are stored, validated and visible only to the reporter', (await server('fs_report', [C, B, 'spam', 'test'])).ok === true && (await server('fs_report', [C, B, 'nonsense', ''])).error === 'bad_input'
    && rows(await as(C, 'select * from public.reports')).length === 1 && rows(await as(B, 'select * from public.reports')).length === 0);

  // ---------- account deletion ----------
  await db.query('delete from auth.users where id = $1', [C]);
  ok('deleting an account removes its social rows too (cascade)', (await db.query('select count(*)::int as n from public.public_profiles where id = $1', [C])).rows[0] && ((await db.query('select count(*)::int as n from public.public_profiles where id = $1', [C])).rows[0] as any).n === 0
    && ((await db.query('select count(*)::int as n from public.reports where reporter = $1', [C])).rows[0] as any).n === 0);

  await db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) throw new Error('tests failed');
})();
