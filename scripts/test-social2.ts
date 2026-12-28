/**
 * Real-Postgres (PGlite) tests for migrations 0004-0009: raids, cheers, the friends' week, nudges and notifications.
 * Same Supabase-like setup as test-friends-db (roles, auth.uid(), default grants), so RLS and revokes are what is tested.
 */
import { readFileSync } from 'fs';
import { makeDb } from './friendsDb';
import { createCounter, step } from '../src/lib/repCounter';
import { addFoods, daySlots, removeFood, SLOT_LABEL } from '../src/lib/meals';
import { dayTotals } from '../src/lib/calories';
import { requiredSetup } from '../src/lib/lockLogic';
import { findFood, estimateLocal, amountText, suggestFoods, COMMON_FOODS } from '../src/lib/foodEstimate';
import { parseEstimate } from '../supabase/functions/coach/food';
import { weekActivity } from '../src/lib/progress';
import { alarmStatus, time12, workoutLockProblem } from '../src/lib/reminderFlow';
import { weekMarks, canNudge, newAlerts, NOTIF_ICON } from '../src/lib/friendsLogic';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';

(async () => {
  const db = await makeDb();
  const later = ['0004_records.sql', '0005_records_camera_plank.sql', '0006_weekly_records_duels.sql', '0007_activity_feed.sql', '0008_raids_cheers.sql', '0009_week_nudges_notifications.sql', '0010_record_notifications.sql'];
  let applied = true; try { for (const f of later) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8')); } catch (e) { applied = false; console.log(e); }
  ok('migrations 0004-0010 apply on top of 0001-0003', applied);
  let rerun = true; try { for (const f of later.slice(-3)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8')); } catch (e) { rerun = false; console.log(e); }
  ok('0008, 0009 and 0010 can be run twice', rerun);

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

  // New records tell friends (0010)
  const recN = async (u: string) => rows(await as(u, `select body from public.notifications where kind = 'record' order by id`));
  ok('B sets 4 push-ups: friend A (no record yet) is told', (await server('fs_set_record', [B, 'pushup', 4, 'camera'])).improved === true && (await recN(A)).some((n) => n.body === 'rrrr set a new record: 4 push-ups 🏆'));
  ok('strangers are not told', (await recN(C)).length === 0);
  ok('the same or a lower value tells nobody again', (await server('fs_set_record', [B, 'pushup', 3, 'camera'])).improved === false && (await recN(A)).length === 1);
  await server('fs_set_record', [A, 'pushup', 2, 'camera']);
  ok('a friend whose record is beaten is left to "Your record got beaten" (no double alert)', (await server('fs_set_record', [B, 'pushup', 6, 'camera'])).improved === true && (await recN(A)).length === 1);
  ok('a friend with a higher record is told', (await server('fs_set_record', [A, 'squat', 30, 'camera'])) && (await server('fs_set_record', [B, 'squat', 10, 'camera'])) && (await recN(A)).some((n) => n.body === 'rrrr set a new record: 10 squats 🏆'));
  ok('record alerts show on the phone and have an icon', newAlerts([{ id: 9, kind: 'record', body: 'x' }], 0).length === 1 && NOTIF_ICON.record === 'trophy');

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
  ok('Home: workout time passed, says when (does not claim it rang)', alarmStatus(inf([null, '07:00', null, null, null, null, null]), false, tue(9)).title === 'Workout time was 7 AM');
  ok('Home: says the apps stay locked when the workout lock is on', alarmStatus(inf([null, '07:00', null, null, null, null, null]), false, tue(9), true).detail === "Your apps stay locked until today's whole workout is done.");
  ok('Home: warns when the lock cannot work', workoutLockProblem({ available: false, usageAccess: true, overlay: true, apps: 3 })?.fix === 'update' && workoutLockProblem({ available: true, usageAccess: true, overlay: false, apps: 3 })?.fix === 'overlay' && workoutLockProblem({ available: true, usageAccess: true, overlay: true, apps: 0 })?.fix === 'apps' && workoutLockProblem({ available: true, usageAccess: true, overlay: true, apps: 2 }) === null);
  ok('Home: rest day points to the next alarm', alarmStatus(inf(['08:00', null, null, null, null, null, null]), false, tue(9)).detail === 'Next one Monday at 8 AM');
  ok('Home: no alarms at all says where to set one', alarmStatus(inf([null, null, null, null, null, null, null]), false, tue(9)).kind === 'none');
  ok('Home shows the alarm line in the Today card', readFileSync('src/screens/HomeScreen.tsx', 'utf8').includes('alarmStatus(dayInfos(data), doneToday'));

  // Strict days and the workout lock
  const rec = (date: string, status: 'completed' | 'partial') => ({ id: date + status, date, status, setsCompleted: 2 } as any);
  const wk = weekActivity([rec('2026-12-22', 'partial')], '2026-12-21');
  ok('a workout ended early does not tick the day', wk[1].workouts === 0 && wk[1].sets === 2);
  ok('a whole workout ticks the day', weekActivity([rec('2026-12-22', 'completed')], '2026-12-21')[1].workouts === 1);
  const nat = (f: string) => readFileSync('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/' + f, 'utf8');
  const wt = nat('WorkoutTime.kt');
  ok('the workout alarm locks the chosen apps (same day, not when already done)', /ACTION_FIRE -> \{[\s\S]*?doneToday\(c\)[\s\S]*?WorkoutTime\.lock\(c\)/.test(wt) && wt.includes('"workout")'));
  ok('the workout lock ends when the whole workout is done, otherwise at midnight', wt.includes('fun markDone') && wt.includes('FocusLockService.stop(c)') && wt.includes('midnight(now)'));
  ok('the workout lock survives a phone restart', /BOOT_COMPLETED[\s\S]*?isWorkout\(c\)[\s\S]*?FocusLockService\.start/.test(wt));
  ok('the workout lock cannot be ended early or replaced', nat('FocusLockService.kt').includes('if (LockState.isStrict(ctx)) return false') && nat('FitsmenFocusLockModule.kt').includes('if (LockState.isStrict(c) || !hasUsageAccess(c)'));
  ok('the block screen says workout first with a Start my workout button and no countdown', nat('BlockActivity.kt').includes('"WORKOUT FIRST"') && nat('BlockActivity.kt').includes('"Start my workout"') && nat('BlockActivity.kt').includes('countdown.visibility = View.GONE'));
  ok('the app tells the phone the apps and when the workout is done', app.includes('setWorkoutApps(') && app.includes('workoutDone(today)') && app.includes('doneOn(data, today)') && readFileSync('src/lib/dayPass.ts', 'utf8').includes("w.status === 'completed'"));

  // Add what you ate
  ok('typing banana finds it, in pieces', findFood('banana')?.unit === 'piece' && findFood('Bananas')?.name === 'Banana' && findFood('chapati')?.name === 'Roti');
  ok('1 banana is about 105 kcal', estimateLocal(findFood('banana'), 1, 'piece')?.kcal === 105);
  ok('2 bowls of rice, half a plate of biryani, 150 g of chicken all work out', estimateLocal(findFood('rice'), 2, 'bowl')?.kcal === 520 && estimateLocal(findFood('biryani'), 0.5, 'plate')?.kcal === 298 && estimateLocal(findFood('chicken breast'), 150, 'g')?.kcal === 248);
  ok('a piece of something unknown goes to the coach', estimateLocal(null, 1, 'piece') === null && estimateLocal(findFood('rice'), 1, 'piece') === null);
  ok('amounts read naturally', amountText(1, 'piece') === '1 piece' && amountText(2, 'bowl') === '2 bowls' && amountText(0.5, 'plate') === '0.5 plate' && amountText(150, 'g') === '150 g');
  ok('suggestions while typing', suggestFoods('chi').some((f) => f.name === 'Chicken curry') && suggestFoods('c').length === 0);
  ok('the food list is halal (no pork or alcohol)', !COMMON_FOODS.some((f) => /pork|bacon|ham\b|wine|beer/i.test([f.name, ...(f.alias ?? [])].join(' '))));
  ok('the coach estimate reply is read safely', parseEstimate('{"kcal": 410, "protein_g": 22, "grams": 300, "food": "nihari"}')?.kcal === 410 && parseEstimate('{"kcal": 0}') === null && parseEstimate('nonsense') === null && parseEstimate('{"kcal": 99999}') === null);
  const fs2 = readFileSync('src/screens/FoodScreen.tsx', 'utf8'), nut = readFileSync('src/screens/Nutrition.tsx', 'utf8'), af = readFileSync('src/screens/AddFood.tsx', 'utf8');
  ok('Add what you ate opens the new screen and adds to today', fs2.includes("onAdd={(slot?: MealSlot) => { setAdded(''); setView({ v: 'addFood', slot }); }}") && af.includes('addFoods(l, ymd(Date.now()), slot') && af.includes('Add to today'));
  ok('a scanned plate is added in one tap, with the button right under the calories', fs2.includes('Added your plate to') && nut.indexOf('label="Add to today"') < nut.indexOf('title="Balance"'));
  ok('the coach server can estimate a typed food', readFileSync('supabase/functions/coach/handler.ts', 'utf8').includes("body.action === 'estimate'"));

  // Required setup: no skipping
  const all = { usageAccess: true, overlay: true, notifications: true, exactAlarms: true, battery: true, maker: 'google', autoStartPage: false };
  ok('setup is complete only when every permission is on', requiredSetup(all, false).every((s) => s.done) && requiredSetup({ ...all, overlay: false }, false).some((s) => s.id === 'overlay' && !s.done) && requiredSetup(all, false).length === 5);
  ok('OPPO and similar phones also need Auto launch, confirmed by the person', requiredSetup({ ...all, maker: 'oppo' }, false).some((s) => s.id === 'autostart' && !s.done) && requiredSetup({ ...all, maker: 'oppo' }, true).every((s) => s.done));
  const pg = readFileSync('src/screens/PermissionGate.tsx', 'utf8');
  ok('the setup screen has no skip and Back does not get past it', !/skip|not now|later/i.test(pg.replace(/You can't skip this/g, '').replace(/\/\/.*$/gm, '')) && pg.includes("addEventListener('hardwareBackPress', () => true)"));
  ok('the setup screen checks again when you come back from settings', pg.includes("if (s === 'active') check()"));
  ok('the whole app sits behind the setup screen, alarms keep syncing', /<BedtimeSync \/><PermissionGate><ReminderProvider>/.test(app));

  // Meals by type: breakfast, lunch, dinner, snack, dessert, several foods each
  let ml: any[] = [];
  const addT = (slot: any, food: any) => { const r = addFoods(ml, '2026-12-22', slot, [food], Date.now()); if (r.ok) ml = r.meals; return r.ok; };
  ok('a banana goes into breakfast, then eggs join it', addT('breakfast', { name: 'Banana', amount: '1 piece', kcal: 105, source: 'typed' }) && addT('breakfast', { name: 'Egg', amount: '2 pieces', kcal: 155, source: 'typed' }) && ml.length === 1);
  ok('dessert is its own meal', addT('dessert', { name: 'Ice cream', kcal: 145 }) && SLOT_LABEL.dessert === 'Dessert');
  const g = daySlots(ml as any, '2026-12-22');
  ok('Today lists breakfast, lunch, dinner, snack and dessert in order, with foods and totals', g.map((x) => x.slot).join() === 'breakfast,lunch,dinner,snack,dessert' && g[0].foods.length === 2 && g[0].kcal === 260 && g[4].kcal === 145);
  ok('the day total counts every meal', dayTotals(ml as any, '2026-12-22').kcal === 405);
  const rm = removeFood(ml as any, g[0].foods[0].mealId, 0, Date.now());
  ok('one food can be removed; the meal goes when empty', rm.ok && daySlots(rm.meals, '2026-12-22')[0].kcal === 155 && (() => { const r2 = removeFood(rm.ok ? rm.meals : [], g[0].foods[0].mealId, 0, Date.now()); return r2.ok && !r2.meals.some((m) => m.slot === 'breakfast'); })());
  const fsT = readFileSync('src/screens/FoodScreen.tsx', 'utf8');
  ok('each meal on Today has its own add button that opens Add to that meal', fsT.includes('onPress={() => onAdd(g.slot)}') && fsT.includes("setView({ v: 'addFood', slot })") && readFileSync('src/screens/AddFood.tsx', 'utf8').includes("useState<MealSlot>(startSlot ??"));

  // Camera crash: the pose library rebuilds its frame processor whenever its handlers change
  const cc2 = readFileSync('src/screens/CameraCounter.tsx', 'utf8');
  ok('the pose camera gets handlers that never change (no frame processor rebuilds while frames run)', /const onResults = useCallback\([\s\S]*?\}, \[\]\);/.test(cc2) && cc2.includes('usePoseDetection(handlers,') && cc2.includes('const PoseCamera = React.memo(PoseCameraInner)'));
  ok('the counter passes stable handlers to the camera', cc2.includes('<PoseCamera facing={facing} onFrame={onFrameStable} onError={onPoseError} onSilent={onSilentStable} />') && /const onFrameStable = useCallback\([^]*?, \[\]\);/.test(cc2));
  ok('the setup screen keeps the app mounted underneath (nothing running is torn down)', /if \(!blocking\) return <View style=\{\{ flex: 1 \}\}>\{children\}<\/View>;/.test(readFileSync('src/screens/PermissionGate.tsx', 'utf8')));

  // Crash guard and notes
  const cc3 = readFileSync('src/screens/CameraCounter.tsx', 'utf8'), cl = readFileSync('src/lib/crashLog.ts', 'utf8');
  ok('the camera screen is wrapped so a JavaScript error shows a message instead of closing the app', cc3.includes('export default function CameraCounterSafe') && cc3.includes('<ErrorBoundary where="camera"') && cc3.includes('The camera hit a problem'));
  ok('a bad camera frame is skipped and noted, never fatal', cc3.includes("try { onFrameUnsafe(lm, w, h); } catch (e) { saveError(e, 'camera frame'); }"));
  ok('the last crash is saved with the update id and shown before the camera starts', cl.includes('setGlobalHandler') && cl.includes("kind: 'camera_closed'") && cc3.includes('Last time the camera crashed') && app.includes('installCrashLog()'));
  ok('no test harness left in the camera screen', !cc3.includes('a push-up every 2 s'));

  // Push-ups: quick real-world reps count, half reps do not
  const pushSet = (n: number, bottom: number, top: number, periodMs: number) => {
    let c = createCounter('pushup', 50, 0); let counted = 0; const L = 0.12;
    const frame = (t: number, elbowDeg: number) => {
      const d = 2 * L * Math.sin((elbowDeg * Math.PI) / 360);
      const wr = { x: 0.3, y: 0.78 }, sh = { x: 0.3, y: 0.78 - d }, an = { x: 0.85, y: 0.74 };
      const off = Math.sqrt(Math.max(0, L * L - (d / 2) ** 2)), el = { x: 0.3 + off, y: (sh.y + wr.y) / 2 };
      const lerp = (a: any, b: any, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
      const lm = Array.from({ length: 33 }, () => ({ x: 0.2, y: 0.5, visibility: 0.9 }));
      const put = (i: number, q: any) => { lm[i] = { x: q.x, y: q.y, visibility: 0.95 }; };
      put(0, { x: 0.22, y: sh.y }); [[11, sh], [12, sh], [13, el], [14, el], [15, wr], [16, wr], [23, lerp(sh, an, 0.45)], [24, lerp(sh, an, 0.45)], [25, lerp(sh, an, 0.72)], [26, lerp(sh, an, 0.72)], [27, an], [28, an]].forEach(([i, q]: any) => put(i, q));
      const r = step(c, { t, lm, w: 1000, h: 1000 }); c = r.counter; if (r.counted) counted++;
    };
    let t = 0; for (let i = 0; i < 20; i++) { frame(t, top); t += 66; }   // get set
    for (let k = 0; k < n; k++) for (let ms = 0; ms < periodMs; ms += 66) { t += 66; frame(t, top - (top - bottom) * (1 - Math.cos((ms / periodMs) * 2 * Math.PI)) / 2); }
    for (let i = 0; i < 10; i++) { t += 66; frame(t, top); }
    return counted;
  };
  ok('7 quick push-ups (1.1 s each, elbows to 110 degrees, arms to 145) all count', pushSet(7, 110, 145, 1100) === 7);
  ok('7 slower push-ups to 95 degrees all count', pushSet(7, 95, 155, 2000) === 7);
  ok('half reps that only bend the arms to 135 degrees do not count', pushSet(7, 135, 150, 1100) === 0);

  // Squats, planks and sit-ups: form from the side or facing the camera
  type Pt = { x: number; y: number };
  const body = (pts: Record<number, Pt>, other: Record<number, Pt> | null) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.05 }));
    for (const [i, p] of Object.entries(pts)) lm[Number(i)] = { x: p.x, y: p.y, visibility: 0.95 };
    if (other) for (const [i, p] of Object.entries(other)) lm[Number(i)] = { x: p.x, y: p.y, visibility: 0.95 };
    return lm;
  };
  const rad = (d: number) => (d * Math.PI) / 180;
  // Side-on squat: knee angle and back lean (degrees forward from upright). Left side visible only.
  const squatSide = (knee: number, lean: number) => {
    const a = rad((180 - knee) / 2), an = { x: 0.5, y: 0.9 };
    const kn = { x: an.x + 0.2 * Math.sin(a), y: an.y - 0.2 * Math.cos(a) }, hp = { x: kn.x - 0.2 * Math.sin(a), y: kn.y - 0.2 * Math.cos(a) };
    const sh = { x: hp.x + 0.3 * Math.sin(rad(lean)), y: hp.y - 0.3 * Math.cos(rad(lean)) };
    return body({ 11: sh, 23: hp, 25: kn, 27: an }, null);
  };
  // Facing the camera: hips drop with the knee bend; the torso looks shorter as the back leans; knees can cave in.
  const squatFront = (knee: number, lean: number, kneesIn = false) => {
    const drop = 0.4 * Math.sin(rad(knee / 2)), hipY = 0.9 - drop, shY = hipY - 0.3 * Math.cos(rad(lean));
    const L = { 11: { x: 0.38, y: shY }, 23: { x: 0.42, y: hipY }, 25: { x: kneesIn ? 0.47 : 0.41, y: hipY + drop / 2 }, 27: { x: 0.4, y: 0.9 } };
    const R = { 12: { x: 0.62, y: shY }, 24: { x: 0.58, y: hipY }, 26: { x: kneesIn ? 0.53 : 0.59, y: hipY + drop / 2 }, 28: { x: 0.6, y: 0.9 } };
    return body(L, R);
  };
  const play = (ex: any, target: number, frameAt: (k: number) => any[], nFrames: number) => {
    let c = createCounter(ex, target, 0); const msgs = new Set<string>();
    for (let k = 0; k < nFrames; k++) { const r = step(c, { t: k * 66, lm: frameAt(k), w: 1000, h: 1000 }); c = r.counter; msgs.add(c.message); }
    return { reps: c.reps, msgs: [...msgs].join(' | '), c };
  };
  // 5 reps: 25 frames standing, then 1.6 s per rep.
  const repsOf = (fn: (knee: number, lean: number) => any[], bottomKnee: number, bottomLean: number) => play('squat', 20, (k) => {
    if (k < 25) return fn(170, 5);
    const ph = ((k - 25) * 66) / 1600; if (ph >= 5) return fn(170, 5);
    const d = (1 - Math.cos(ph * 2 * Math.PI)) / 2; return fn(170 - (170 - bottomKnee) * d, 5 + (bottomLean - 5) * d);
  }, 25 + Math.ceil((5 * 1600) / 66) + 15);
  const sGood = repsOf(squatSide, 90, 40), sFold = repsOf(squatSide, 90, 80);
  ok('squat side-on: 5 good squats (back leaning 40 degrees at the bottom) count', sGood.reps === 5);
  ok('squat side-on: folding forward (80 degrees) does not count and says why', sFold.reps === 0 && sFold.msgs.includes('Keep your chest up and your back straight'));
  const fGood = repsOf((k, l) => squatFront(k, l), 90, 35), fFold = repsOf((k, l) => squatFront(k, l), 90, 78);
  ok('squat facing the camera: 5 good squats count', fGood.reps === 5);
  ok('squat facing the camera: folding forward does not count', fFold.reps === 0 && fFold.msgs.includes('Keep your chest up'));
  ok('squat facing the camera: knees caving in gets a cue', repsOf((k, l) => squatFront(k, l, k < 150), 90, 30).msgs.includes('Push your knees out over your toes'));
  // Plank, side-on: shoulder, hip, knee, ankle; sag lowers the hips, kneeling drops the knee.
  const plankSide = (sag = 0, kneel = 0) => body({ 11: { x: 0.25, y: 0.6 }, 23: { x: 0.52, y: 0.62 + sag }, 25: { x: 0.68, y: 0.635 + kneel }, 27: { x: 0.85, y: 0.65 } }, null);
  const hold = (fr: () => any[], secs: number) => play('plank', 3600, () => fr(), Math.ceil((secs * 1000) / 66));
  ok('plank side-on: a straight hold counts the seconds', hold(() => plankSide(), 6).reps >= 5);
  const sagged = hold(() => plankSide(0.09), 6);
  ok('plank side-on: sagging hips do not count, and it says lift your hips', sagged.reps === 0 && sagged.msgs.includes('Lift your hips'));
  const knelt = hold(() => plankSide(0, 0.12), 6);
  ok('plank side-on: kneeling (legs bent) does not count, and it says straighten your legs', knelt.reps === 0 && knelt.msgs.includes('Straighten your legs'));
  // Plank facing the phone (camera at the head end, low): feet further away, so higher on screen than the shoulders.
  const plankHead = (sag = 0) => body({ 11: { x: 0.4, y: 0.75 }, 23: { x: 0.45 + sag, y: 0.6 }, 27: { x: 0.48, y: 0.5 } }, { 12: { x: 0.6, y: 0.75 }, 24: { x: 0.55 + sag, y: 0.6 }, 28: { x: 0.52, y: 0.5 } });
  ok('plank facing the phone: a straight hold counts the seconds', hold(() => plankHead(), 6).reps >= 5);
  ok('plank facing the phone: hips out of line do not count', hold(() => plankHead(0.08), 6).reps === 0);
  const standing = body({ 11: { x: 0.4, y: 0.3 }, 23: { x: 0.45, y: 0.55 }, 27: { x: 0.47, y: 0.9 } }, { 12: { x: 0.6, y: 0.3 }, 24: { x: 0.55, y: 0.55 }, 28: { x: 0.53, y: 0.9 } });
  ok('standing up facing the camera is never counted as a plank', hold(() => standing, 6).reps === 0);
  // Sit-ups filmed from the feet: shoulders 0.2 apart; the torso rises on screen as you sit up.
  const situpFront = (torsoDeg: number) => { const rise = 1.3 * 0.2 * Math.sin(rad(torsoDeg)); return body({ 11: { x: 0.4, y: 0.7 - rise }, 23: { x: 0.43, y: 0.7 }, 25: { x: 0.44, y: 0.6 } }, { 12: { x: 0.6, y: 0.7 - rise }, 24: { x: 0.57, y: 0.7 }, 26: { x: 0.56, y: 0.6 } }); };
  const situps = (top: number) => play('situp', 20, (k) => { if (k < 25) return situpFront(5); const ph = ((k - 25) * 66) / 1800; if (ph >= 5) return situpFront(5); return situpFront(5 + (top - 5) * (1 - Math.cos(ph * 2 * Math.PI)) / 2); }, 25 + Math.ceil((5 * 1800) / 66) + 15);
  ok('sit-ups filmed from the feet: 5 full sit-ups count', situps(80).reps === 5);
  ok('sit-ups filmed from the feet: small crunches do not count', situps(30).reps === 0);

  // Screen stays on while training hands-free
  const aw = (f: string) => readFileSync(f, 'utf8');
  ok('the screen stays on through the warm-up, sets and rests', aw('src/screens/TrainScreen.tsx').includes('useAwake(inWorkout || warm)'));
  ok('the screen stays on while the camera counts, and in breathing, mobility and cook mode', aw('src/screens/CameraCounter.tsx').includes('useAwake(true)') && aw('src/screens/Breathing.tsx').includes('useAwake(visible)') && aw('src/components/Mobility.tsx').includes('useAwake(visible)') && aw('src/screens/RecipeLibrary.tsx').includes('useAwake(true)'));
  ok('keep-awake is released when the screen closes, and pinned to the version built into the app', aw('src/lib/awake.ts').includes('deactivateKeepAwake(tag)') && JSON.parse(aw('package.json')).dependencies['expo-keep-awake'] === '15.0.8');

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
