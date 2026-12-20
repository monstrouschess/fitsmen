/**
 * Friends: pure client logic, the Edge Function handler with fake dependencies, and the REAL handler wired to a
 * real Postgres (PGlite) as service_role, which is exactly how it runs in Supabase.
 */
import { handle, ACTIONS } from '../supabase/functions/friends/handler';
import { makeDb } from './friendsDb';
import { empty } from './emptyData';
import { readFileSync } from 'fs';
import {
  validateUsername, suggestUsername, parseInvite, inviteLink, classifyInvoke, errorText, ERROR_TEXT, weekStartLocal, weekDates, weekNumbers,
  challengeValue, CAPS, shareableRecords, statsPayload, challengeLine, KIND, BANNED_SOCIAL, DEFAULT_PRIVACY, type ChallengeKind,
} from '../src/lib/friendsLogic';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const env = { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' };
const req = (body: unknown, token = 'tok-a', method = 'POST') => new Request('http://x', { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: method === 'POST' ? JSON.stringify(body) : undefined });

(async () => {
  // ================= pure logic =================
  ok('username validation explains each problem', validateUsername('ab') !== null && validateUsername('a'.repeat(21)) !== null && validateUsername('Bad Name') !== null && validateUsername('good_name1') === null && validateUsername(' Good_Name1 ') === null);
  ok('username suggestion is always valid', ['Zaid R', 'ÄÖ', '', '!!', 'a', 'Super-Long Name That Goes On And On'].every((x) => validateUsername(suggestUsername(x)) === null));
  ok('invite codes are read from a code or a link, nothing else', parseInvite('ab12cd34') === 'AB12CD34' && parseInvite(inviteLink('AB12CD34')) === 'AB12CD34' && parseInvite('join me: fitsmen://invite/ZZ99YY88 thanks') === 'ZZ99YY88' && parseInvite('hello') === null && parseInvite('AB12CD3') === null);
  ok('privacy is off by default except level', DEFAULT_PRIVACY.shareLevel && !DEFAULT_PRIVACY.shareXp && !DEFAULT_PRIVACY.shareWorkouts && !DEFAULT_PRIVACY.shareRecords);
  ok('network failures are told apart: offline, timeout, expired session, not configured, server',
    classifyInvoke({ errorName: 'FunctionsFetchError' }) === 'offline' && classifyInvoke({ timedOut: true }) === 'timeout' && classifyInvoke({ errorName: 'FunctionsHttpError', status: 401 }) === 'session_expired'
    && classifyInvoke({ errorName: 'FunctionsHttpError', status: 500, bodyError: 'not_configured' }) === 'not_configured' && classifyInvoke({ errorName: 'FunctionsRelayError' }) === 'server'
    && classifyInvoke({ dataError: 'not_found' }) === 'not_found' && classifyInvoke({}) === null);
  const serverCodes = [...readFileSync('supabase/migrations/0002_social.sql', 'utf8').matchAll(/'error', '([a-z_]+)'/g)].map((m) => m[1]);
  ok('every error the server can return has a plain-language message', serverCodes.length > 10 && serverCodes.every((c) => ERROR_TEXT[c]) && ['not_signed_in'].every((c) => errorText(c).length > 5));
  ok('weeks start on Monday (local time)', weekStartLocal(new Date(2026, 11, 20, 23, 30).getTime()) === '2026-12-14' && weekStartLocal(new Date(2026, 11, 21, 0, 5).getTime()) === '2026-12-21' && weekDates(new Date(2026, 11, 16).getTime())[6] === '2026-12-20');

  const now = new Date(2026, 11, 17, 12).getTime(); // Thursday
  const w = (id: string, date: string, status: 'completed' | 'partial', sets: number, reps: number[] = [10]): any => ({ id, date, status, setsCompleted: sets, startedAt: new Date(date + 'T10:00:00').getTime(), xp: 30, name: 'W',
    exercises: [{ id: 'pushup', name: 'Push-ups', sets: reps.map((r, i) => ({ exerciseId: 'pushup', set: i + 1, reps: r })) }] });
  const data: any = { ...empty, workouts: [w('1', '2026-12-08', 'completed', 6, [8]), w('2', '2026-12-14', 'completed', 6, [10]), w('3', '2026-12-16', 'partial', 3, [12])],
    daily: { ...empty.daily, done: { 'h|2026-12-14|a': true, 'h|2026-12-15|a': true, 'h|2026-12-07|a': true, 'r|2026-12-15|r1': true } } };
  const n = weekNumbers(data, now);
  ok("this week's numbers count only this week: completed workouts, all sets, habit check-ins", n.workouts === 1 && n.sets === 9 && n.habitCheckins === 2);
  ok('challenge values are capped to what the server accepts', (['workouts', 'sets', 'habit_checkins'] as ChallengeKind[]).every((k) => challengeValue(k, { workouts: 999, sets: 9999, habitCheckins: 9999 }) === CAPS[k]) && challengeValue('sets', { workouts: 0, sets: -4, habitCheckins: 0 }) === 0);
  const recs = shareableRecords(data);
  ok('shared records come only from saved sets (best push-ups is 12)', recs.length === 1 && recs[0].value === 12 && recs[0].unit === 'reps');
  const sp = statsPayload(data, now);
  ok('stats payload stays inside the server limits', sp.level >= 1 && sp.xp >= 0 && sp.workouts <= 21 && sp.records.length <= 20 && sp.rank.length <= 40);

  const lines = (['workouts', 'sets', 'habit_checkins'] as ChallengeKind[]).flatMap((k) => [challengeLine(k, 0, 0, true, 3), challengeLine(k, 7, 0, true, 3), challengeLine(k, 7, 2, true, 3), challengeLine(k, 1, 1, true, 1), challengeLine(k, 9, 0, false, 3), challengeLine(k, 0, 0, false, 3), KIND[k].title]);
  ok('challenge wording is cooperative: never ranks, shames or pressures', lines.every((l) => !BANNED_SOCIAL.test(l)) && lines.every((l) => !/\b(1st|2nd|3rd|first place|winner|lead)\b/i.test(l)));
  ok('someone who logged nothing is invited, not called out', /Join in whenever/.test(challengeLine('workouts', 7, 0, true, 3)) && /rest days count/.test(challengeLine('workouts', 0, 0, true, 3)));
  ok('singular and plural are right', /1 workout\b/.test(challengeLine('workouts', 1, 1, true, 1)) && /7 workouts/.test(challengeLine('workouts', 7, 0, true, 3)));
  ok('the banned-word check really catches shaming copy', BANNED_SOCIAL.test('You are in last place') && BANNED_SOCIAL.test("Don't be lazy") && BANNED_SOCIAL.test('keep your streak'));
  const screen = (() => { try { return readFileSync('src/screens/Friends.tsx', 'utf8'); } catch { return ''; } })();
  ok('Friends screens: no shaming copy; the leaderboard is opt-in and never says last (static check)', screen.length > 0 && !BANNED_SOCIAL.test(screen.replace(/BANNED_SOCIAL/g, '')) && /Join the leaderboard/.test(screen) && /Only friends who chose to share appear/.test(screen) && !/\blast\b/i.test(screen.replace(/lastDone|loadedAt|last good/g, '')));

  const apiSrc = readFileSync('src/lib/friendsApi.ts', 'utf8');
  ok('Friends data cached on the phone is removed by "Delete my data" (keys use the fitsmen: prefix)', apiSrc.includes("`fitsmen:friends:${uid}`") && /BLOCKED_NAMES = 'fitsmen:/.test(screen));
  ok('every Friends network call has a timeout and plain-language errors', /Promise\.race/.test(apiSrc) && /new FriendsError\('timeout'\)/.test(apiSrc) && /new FriendsError\('offline'\)/.test(apiSrc));
  ok('local mode and a missing server get an explanation, not a broken screen', /Friends needs an account/.test(screen) && /Friends is not connected yet/.test(screen) && /Showing what was loaded/.test(screen));

  // ================= handler with fake dependencies =================
  const calls: { fn: string; args: any }[] = [];
  const fake = { userFromToken: async (t: string) => (t === 'tok-a' ? A : t === 'tok-b' ? B : null), rpc: async (fn: string, args: any) => { calls.push({ fn, args }); return { ok: true }; } };
  ok('no token -> 401', (await handle(req({ action: 'status' }, ''), env, fake)).status === 401);
  ok('invalid token -> 401', (await handle(req({ action: 'status' }, 'forged'), env, fake)).status === 401);
  ok('missing server config -> not_configured, never a crash', (await (await handle(req({ action: 'status' }), {}, fake)).json()).error === 'not_configured' && (await handle(req({ action: 'status' }), env, null)).status === 500);
  ok('only POST is accepted (OPTIONS answers CORS)', (await handle(req(null, 'tok-a', 'GET'), env, fake)).status === 405 && (await handle(new Request('http://x', { method: 'OPTIONS' }), env, fake)).status === 200);
  ok('unknown action and malformed JSON are rejected', (await handle(req({ action: 'dropTables' }), env, fake)).status === 400 && (await handle(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer tok-a' }, body: '{nope' }), env, fake)).status === 400);
  calls.length = 0;
  await handle(req({ action: 'respond', requestId: '11111111-1111-1111-1111-111111111111', accept: true, p_caller: B, caller: B }), env, fake);
  ok('the caller id always comes from the verified token, never from the request body', calls.length === 1 && calls[0].args.p_caller === A);
  const bads: [string, any][] = [
    ['respond', { requestId: 'not-a-uuid', accept: true }], ['respond', { requestId: A, accept: 'yes' }], ['block', { userId: "x' or 1=1" }],
    ['sendRequest', {}], ['sendRequest', { username: 'a'.repeat(200) }], ['report', { userId: B, category: 'spam', details: 'x'.repeat(501) }],
    ['publishStats', { level: 0, rank: 'x', xp: 1, workouts: 1 }], ['publishStats', { level: 3, rank: 'x', xp: 1.5, workouts: 1 }], ['publishStats', { level: 3, rank: 'x', xp: 1, workouts: 1, records: 'lots' }],
    ['createChallenge', { kind: 'workouts', friendIds: [] }], ['createChallenge', { kind: 'workouts', friendIds: Array(10).fill(B) }], ['challengeProgress', { challengeId: A, value: 401 }],
    ['setProfile', { username: 'ok_name', avatar: 'flash', border: 1, shareLevel: true, shareXp: false, shareWorkouts: false }],
  ];
  calls.length = 0;
  const statuses = await Promise.all(bads.map(([action, b]) => handle(req({ action, ...b }), env, fake).then((r) => r.status)));
  ok('bad input is rejected before it reaches the database', statuses.every((s) => s === 400) && calls.length === 0);
  ok('every action maps to a server-only fs_ function', Object.values(ACTIONS).every((a) => /^fs_[a-z_]+$/.test(a.fn)));
  const failing = { ...fake, rpc: async () => { throw new Error('db down'); } };
  ok('a database failure becomes server_error, not a leak of the error', (await (await handle(req({ action: 'remove', userId: B }), env, failing)).json()).error === 'server_error');

  // ================= real handler + real Postgres (end to end) =================
  const db = await makeDb();
  const users: Record<string, string> = { 'tok-a': A, 'tok-b': B };
  for (const id of [A, B]) await db.query('insert into auth.users (id) values ($1)', [id]);
  const real = {
    userFromToken: async (t: string) => users[t] ?? null,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      await db.exec('set role service_role');
      try {
        const keys = Object.keys(args);
        const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
        const vals = keys.map((k) => (k === 'p_records' && args[k] !== null ? JSON.stringify(args[k]) : args[k]));
        return ((await db.query(sql, vals)).rows[0] as any).r;
      } finally { await db.exec('reset role'); }
    },
  };
  const api = async (token: string, action: string, body: Record<string, unknown> = {}) => (await handle(req({ action, ...body }, token), env, real)).json() as Promise<any>;
  const profile = (u: string) => ({ username: u, avatar: 'flash', border: 1, shareLevel: true, shareXp: false, shareWorkouts: true, shareRecords: false });
  ok('end to end: both set up a friends profile', (await api('tok-a', 'setProfile', profile('alice'))).ok === true && (await api('tok-b', 'setProfile', profile('bob'))).ok === true);
  ok('end to end: request, accept', (await api('tok-a', 'sendRequest', { username: 'bob' })).status === 'pending');
  const reqId = ((await db.query(`select id from public.friendships`)).rows[0] as any).id;
  ok('end to end: Alice cannot accept her own request through the API', (await api('tok-a', 'respond', { requestId: reqId, accept: true })).error === 'not_found');
  ok('end to end: Bob accepts', (await api('tok-b', 'respond', { requestId: reqId, accept: true })).ok === true);
  ok('end to end: publish stats (only shared fields stored)', (await api('tok-b', 'publishStats', { level: 4, rank: 'Gym Rookie', xp: 400, workouts: 3, records: [{ name: 'Push-ups', value: 20, unit: 'reps' }] })).ok === true
    && ((await db.query('select xp, workouts, records from public.weekly_stats where user_id = $1', [B])).rows[0] as any).xp === null);
  const ch = await api('tok-a', 'createChallenge', { kind: 'workouts', friendIds: [B] });
  ok('end to end: challenge, progress and standings', ch.ok === true && (await api('tok-b', 'challengeProgress', { challengeId: ch.id, value: 2 })).ok === true
    && (await api('tok-a', 'standings', { challengeId: ch.id })).total === 2);
  ok('end to end: a forged body caller id cannot touch Bob\'s progress', (await api('tok-a', 'challengeProgress', { challengeId: ch.id, value: 21, p_caller: B })).ok === true
    && ((await db.query('select value from public.challenge_progress where user_id = $1', [B])).rows[0] as any).value === 2);
  ok('end to end: block, then the request route says not_found', (await api('tok-b', 'block', { userId: A })).ok === true && (await api('tok-a', 'sendRequest', { username: 'bob' })).error === 'not_found');
  await db.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) throw new Error('tests failed');
})();
