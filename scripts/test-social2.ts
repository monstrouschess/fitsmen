/**
 * Real-Postgres (PGlite) tests for migrations 0004-0009: raids, cheers, the friends' week, nudges and notifications.
 * Same Supabase-like setup as test-friends-db (roles, auth.uid(), default grants), so RLS and revokes are what is tested.
 */
import { readFileSync } from 'fs';
import { makeDb } from './friendsDb';
import { alarmStatus, time12 } from '../src/lib/reminderFlow';
import { weekMarks, canNudge, newAlerts, NOTIF_ICON } from '../src/lib/friendsLogic';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';

(async () => {
  const db = await makeDb();
  const later = ['0004_records.sql', '0005_records_camera_plank.sql', '0006_weekly_records_duels.sql', '0007_activity_feed.sql', '0008_raids_cheers.sql', '0009_week_nudges_notifications.sql'];
  let applied = true; try { for (const f of later) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8')); } catch (e) { applied = false; console.log(e); }
  ok('migrations 0004-0009 apply on top of 0001-0003', applied);
  let rerun = true; try { for (const f of later.slice(-2)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8')); } catch (e) { rerun = false; console.log(e); }
  ok('0008 and 0009 can be run twice', rerun);

  for (const [id, n] of [[A, 'a'], [B, 'b'], [C, 'c']]) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${n}@test.local`]);
  const as = async (user: string | null, sql: string, params: unknown[] = []): Promise<any[] | string> => {
    await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false);`);
    try { return (await db.query(sql, params)).rows as any[]; } catch (e: any) { return String(e.message ?? e); } finally { await db.exec('reset role'); }
  };
  const server = async (fn: string, args: unknown[]): Promise<any> => {
    await db.exec('set role service_role');
    try { const ph = args.map((_, i) => `$${i + 1}`).join(', '); return ((await db.query(`select public.${fn}(${ph}) as r`, args)).rows[0] as any).r; } finally { await db.exec('reset role'); }
  };
  const rows = (r: any[] | string) => (Array.isArray(r) ? r : []);
  const denied = (r: any[] | string) => typeof r === 'string' && /permission denied/i.test(r);

  await server('fs_upsert_profile', [A, 'asfan', 'flash', 1, true, false, true, false]);   // A shares workouts
  await server('fs_upsert_profile', [B, 'rrrr', 'flash', 1, true, false, false, false]);   // B does not
  await server('fs_upsert_profile', [C, 'carl', 'flash', 1, true, false, true, false]);    // C: a stranger

  // Friend request and accept write notifications
  ok('sending a friend request works', (await server('fs_send_request', [B, 'asfan', null])).ok === true);
  const nA = rows(await as(A, 'select kind, body from public.notifications'));
  ok('the other person gets "rrrr sent you a friend request"', nA.length === 1 && nA[0].kind === 'request' && nA[0].body === 'rrrr sent you a friend request');
  const req = rows(await as(A, 'select id from public.friendships'))[0];
  ok('accepting works', (await server('fs_respond', [A, req.id, true])).ok === true);
  const nB = rows(await as(B, 'select kind, body from public.notifications'));
  ok('the sender gets "asfan accepted your friend request"', nB.some((n) => n.kind === 'accepted' && n.body === 'asfan accepted your friend request'));
  ok('nobody can read someone else\'s notifications', rows(await as(C, 'select * from public.notifications')).length === 0 && rows(await as(A, 'select * from public.notifications where user_id = $1', [B])).length === 0);
  ok('phones cannot write notifications or call the new functions directly', denied(await as(A, `insert into public.notifications (user_id, kind, body) values ($1, 'nudge', 'x')`, [B]))
    && denied(await as(A, `select public.fs_nudge($1, $2, current_date)`, [B, A])) && denied(await as(A, `select public.fs_log_days($1, array[current_date])`, [B])));

  // The week
  const today = (await db.query('select current_date::text as d')).rows[0] as any;
  ok('logging workout days works (only recent days)', (await server('fs_log_days', [A, [today.d, '2001-01-01']])).added === 1 && (await server('fs_log_days', [B, [today.d]])).ok === true);
  ok('friends see the days of someone who shares workouts', rows(await as(B, 'select day from public.workout_days where user_id = $1', [A])).length === 1);
  ok('friends do not see the days of someone who does not share workouts', rows(await as(A, 'select day from public.workout_days where user_id = $1', [B])).length === 0);
  ok('strangers see nobody\'s days', rows(await as(C, 'select day from public.workout_days where user_id = $1', [A])).length === 0);

  // Nudges
  ok('no nudge for a friend who already trained today', (await server('fs_nudge', [B, A, today.d])).error === 'already_done');
  await db.query('delete from public.workout_days where user_id = $1', [A]);
  ok('a nudge works, once a day', (await server('fs_nudge', [B, A, today.d])).ok === true && (await server('fs_nudge', [B, A, today.d])).error === 'already_nudged');
  ok('the nudged friend gets "rrrr nudged you: time for today\'s workout"', rows(await as(A, `select body from public.notifications where kind = 'nudge'`)).some((n) => n.body.startsWith('rrrr nudged you: time for today')));
  ok('strangers cannot nudge', (await server('fs_nudge', [C, A, today.d])).error === 'not_friends');
  ok('nudges can be turned off', (await server('fs_set_nudges', [B, false])).ok === true && (await server('fs_nudge', [A, B, today.d])).error === 'nudges_off');
  ok('marking notifications read works', (await server('fs_notifications_read', [A])).ok === true && rows(await as(A, 'select * from public.notifications where read_at is null')).length === 0);

  // Raids and cheers (0008)
  const ch = await server('fs_challenge_create', [B, 'raid', [A]]);
  ok('a squad raid can be created and the friend is told', ch.ok === true && rows(await as(A, `select body from public.notifications where kind = 'challenge'`)).some((n) => n.body === 'rrrr added you to a squad raid'));
  await server('fs_challenge_progress', [B, ch.id, 30]);
  const st = await server('fs_challenge_progress', [A, ch.id, 31]);
  const stand = await server('fs_challenge_standings', [A, ch.id]);
  ok('the boss has 30 HP per member and goes down once', st.defeated === true && stand.hp === 60 && !!stand.defeatedAt && (await server('fs_challenge_progress', [A, ch.id, 35])).defeated === false);
  const act = rows(await db.query(`select id from public.activity where user_id = $1 and kind = 'raid'`, [A]).then((r) => r.rows as any[]));
  ok('a defeated boss posts to the feed', act.length === 1);
  ok('a friend can cheer it and the owner is told', (await server('fs_cheer', [B, act[0].id, 'fire'])).on === true && rows(await as(A, `select body from public.notifications where kind = 'cheer'`)).some((n) => n.body.startsWith('rrrr cheered your post')));
  ok('you cannot cheer your own post', (await server('fs_cheer', [A, act[0].id, 'fire'])).error === 'bad_input');

  // App side: week grid, nudge button, notifications screen, phone alerts, compact camera counter
  const wm = weekMarks(['2026-12-21', '2026-12-23'], '2026-12-21', '2026-12-23');
  ok('week grid: Monday done, Tuesday missed, today done, rest to come', wm.join() === 'done,missed,done,future,future,future,future');
  const wm2 = weekMarks([], '2026-12-21', '2026-12-22');
  ok('week grid: today not yet is marked today', wm2[1] === 'today' && wm2[0] === 'missed');
  ok('nudge only when they have not trained today, not already nudged, and nudges on', canNudge('today', false, true) && !canNudge('done', false, true) && !canNudge('today', true, true) && !canNudge('today', false, false));
  const al = newAlerts([{ id: 5, kind: 'accepted', body: 'Asfan accepted your friend request' }, { id: 4, kind: 'nudge', body: 'x' }, { id: 6, kind: 'duel_beaten', body: 'y' }, { id: 7, kind: 'cheer', body: 'z', read_at: 'now' }, { id: 3, kind: 'request', body: 'old' }], 3);
  ok('phone alerts: only new unread ones, oldest first, beaten records left to the records alert', al.map((a) => a.id).join() === '4,5');
  ok('phone alerts: at most 3 at once', newAlerts([1, 2, 3, 4, 5].map((i) => ({ id: i, kind: 'nudge', body: '' })), 0).length === 3);
  ok('every notification kind has an icon', ['request', 'accepted', 'nudge', 'cheer', 'duel', 'duel_beaten', 'challenge'].every((k) => !!(NOTIF_ICON as any)[k]));
  const fr = readFileSync('src/screens/Friends.tsx', 'utf8'), app = readFileSync('App.tsx', 'utf8'), cam = readFileSync('src/screens/CameraCounter.tsx', 'utf8');
  ok('Friends has the This week card with a Nudge button', fr.includes('function WeekCard') && fr.includes('Nudge ${p.name}') && fr.includes('<WeekCard'));
  ok('Friends has a notifications bell with an unread count and a list', fr.includes('notifications-outline') && fr.includes('function NotificationsView') && fr.includes('readNotifications()'));
  ok('privacy has Let friends nudge me', fr.includes('Let friends nudge me') && fr.includes('setNudges('));
  ok('the app checks friend notifications while open', app.includes('<FriendAlerts />') && app.includes('startFriendAlerts'));
  ok('camera counter sits in one solid bar with the coach (not see-through)', cam.includes('rgba(14,14,20,0.94)') && /count:\s*\{[^}]*fontSize:\s*56/.test(cam) && cam.includes('CoachAvatar'));

  // Home: today's workout alarm (Monday = 0; 2026-12-22 is a Tuesday)
  const inf = (times: (string | null)[]) => times.map((t, i) => ({ dayIndex: i, time: t, title: i === 1 ? 'Push day' : 'Your workout' }));
  const tue = (h: number, m = 0) => new Date(2026, 11, 22, h, m);
  ok('Home: alarm later today says the time', alarmStatus(inf([null, '17:00', null, null, null, null, null]), false, tue(9)).title === 'Workout alarm at 5 PM today');
  ok('Home: 12-hour times with minutes', time12('17:30') === '5:30 PM' && time12('00:05') === '12:05 AM' && time12('12:00') === '12 PM');
  ok('Home: workout done today says good job and the next alarm', (() => { const a = alarmStatus(inf([null, '17:00', '18:00', null, null, null, null]), true, tue(9)); return a.kind === 'done' && a.title === 'Workout done today. Good job.' && a.detail === 'Next workout alarm tomorrow at 6 PM'; })());
  ok('Home: alarm already rang is calm, no pressure', alarmStatus(inf([null, '07:00', null, null, null, null, null]), false, tue(9)).title === 'Workout alarm rang at 7 AM');
  ok('Home: rest day points to the next alarm', alarmStatus(inf(['08:00', null, null, null, null, null, null]), false, tue(9)).detail === 'Next one Monday at 8 AM');
  ok('Home: no alarms at all says where to set one', alarmStatus(inf([null, null, null, null, null, null, null]), false, tue(9)).kind === 'none');
  ok('Home shows the alarm line in the Today card', readFileSync('src/screens/HomeScreen.tsx', 'utf8').includes('alarmStatus(dayInfos(data), doneToday'));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
