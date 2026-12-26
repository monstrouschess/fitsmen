// Duels, weekly records, beaten alerts, sleep extras, level-up plan, bonus XP, rank-up, mobility, dark mode, Home layout.
import { readFileSync } from 'fs';
import { duelResult, duelBonuses, duelLine, beatenAlerts, recordBoard, DUEL_XP, type Duel } from '../src/lib/friendsLogic';
import { ACTIONS } from '../supabase/functions/friends/handler';
import { windDownTimes, triesLine, validBedtime } from '../src/lib/lockLogic';
import { levelUpPlan, levelUpDue, levelUpChanges } from '../src/lib/levelUp';
import { bonusTotal, xpTotal, dateStr } from '../src/lib/progress';
import { lightColors, dark } from '../src/theme';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const H = 3_600_000, now = Date.parse('2026-12-21T12:00:00Z');
const duel = (o: Partial<Duel>): Duel => ({ id: 'd1', challenger: 'me', opponent: 'kai', exercise: 'pushup', target: 30, createdAt: new Date(now - 2 * H).toISOString(), expiresAt: new Date(now + 22 * H).toISOString(), status: 'open', beatValue: null, ...o });

// Duels
ok('an open duel is open for both sides', duelResult(duel({}), 'me', now) === 'open' && duelResult(duel({}), 'kai', now) === 'open');
ok('beating the target wins for the opponent', duelResult(duel({ status: 'beaten', beatValue: 31 }), 'kai', now) === 'won' && duelResult(duel({ status: 'beaten', beatValue: 31 }), 'me', now) === 'lost');
ok('time running out wins for the challenger', duelResult(duel({ expiresAt: new Date(now - 1).toISOString() }), 'me', now) === 'won');
ok('duel wins pay XP once', JSON.stringify(duelBonuses([duel({ status: 'beaten', beatValue: 31 })], 'kai', now)) === JSON.stringify({ 'duel:d1': DUEL_XP })
  && Object.keys(duelBonuses([duel({ status: 'beaten', beatValue: 31 })], 'kai', now, { 'duel:d1': 30 })).length === 0);
ok('lost and open duels pay nothing', Object.keys(duelBonuses([duel({}), duel({ id: 'd2', status: 'beaten', beatValue: 40 })], 'me', now)).length === 0);
ok('duel lines read right from both sides', duelLine(duel({}), 'me', 'kai', now) === 'kai has 22 h to beat your 30 push-ups.' && duelLine(duel({}), 'kai', 'zaid', now) === "Beat zaid's 30 push-ups in the next 22 h.");
const args = (b: any) => { try { return ACTIONS.createDuel.args(b); } catch { return 'BAD'; } };
ok('createDuel needs a real friend id and a record exercise', args({ opponentId: '11111111-1111-1111-1111-111111111111', exercise: 'plank' }) !== 'BAD' && args({ opponentId: 'x', exercise: 'pushup' }) === 'BAD' && args({ opponentId: '11111111-1111-1111-1111-111111111111', exercise: 'bench' }) === 'BAD');
const sql = src('supabase/migrations/0006_weekly_records_duels.sql');
ok('duels: only friends, only on your own record, one open per pair, max 5 open', /return jsonb_build_object\('error', 'not_friends'\)/.test(sql) && /'no_record'/.test(sql) && /'duel_open'/.test(sql) && />= 5 then/.test(sql));
ok('a camera set beats open duels and keeps the weekly best', /update duels set status = 'beaten'[\s\S]*p_value > target/.test(sql) && /greatest\(record_weekly\.value, excluded\.value\)/.test(sql));
ok('duels are visible only to the two people; weekly records only to friends', /du_read[\s\S]*auth\.uid\(\) in \(challenger, opponent\)/.test(sql) && /rw_read[\s\S]*private\.friend_of_me\(user_id\)/.test(sql) && /revoke insert, update, delete, truncate on public\.duels/.test(sql));

// Weekly board uses the same board logic
const b = recordBoard('pushup', { id: 'me', username: 'zaid', avatar: 'flash' }, [{ id: 'kai', username: 'kai', avatar: 'flash' }], [{ userId: 'kai', exercise: 'pushup', value: 12, source: 'camera', setAt: '2026-12-21' }]);
ok('weekly board: a friend with a score this week is top, you show 00', b[0].userId === 'kai' && b[1].value === 0 && !b[1].tried);

// Beaten alerts
const rows: any[] = [{ userId: 'me', exercise: 'pushup', value: 30, source: 'camera', setAt: '2026-12-20T10:00:00Z' }, { userId: 'kai', exercise: 'pushup', value: 43, source: 'camera', setAt: '2026-12-21T09:00:00Z' }];
ok('first run never floods you with old news', beatenAlerts(rows, [], 'me', { kai: 'kai' }, null).length === 0);
ok('a friend passing your record since you last looked sends one alert', (() => { const a = beatenAlerts(rows, [], 'me', { kai: 'kai' }, '2026-12-21T08:00:00Z'); return a.length === 1 && a[0].body === 'kai just did 43 push-ups. Your move.'; })());
ok('older beats and exercises you never did stay quiet', beatenAlerts(rows, [], 'me', { kai: 'kai' }, '2026-12-21T10:00:00Z').length === 0 && beatenAlerts([rows[1]], [], 'me', { kai: 'kai' }, '2026-12-21T08:00:00Z').length === 0);
ok('a lost duel alerts once', beatenAlerts([], [duel({ status: 'beaten', beatValue: 31 })], 'me', { kai: 'kai' }, 'x').length === 1 && beatenAlerts([], [duel({ status: 'beaten', beatValue: 31 })], 'me', { kai: 'kai' }, 'x', ['d1']).length === 0);
ok('beaten checks never ask for notification permission', !/requestPermissions/.test(src('src/lib/beatenWatch.ts')) && /getPermissionsAsync\(\)\)\.granted/.test(src('src/lib/beatenWatch.ts')));

// Sleep
const wd = windDownTimes({ bed: 23 * 60 });
ok('wind-down warning 30 minutes before every night', wd.length === 7 && wd.every((t) => t.hour === 22 && t.minute === 30));
const wd2 = windDownTimes({ bed: 22 * 60, weekendBed: 24 * 60 });
ok('Friday and Saturday warnings use the weekend bedtime (midnight -> 11:30 pm)', wd2.filter((t) => t.weekday === 6 || t.weekday === 7).every((t) => t.hour === 23 && t.minute === 30) && wd2.find((t) => t.weekday === 2)!.hour === 21);
ok('weekend times follow the same limits', validBedtime({ bed: 1320, wake: 420, weekendBed: 1440, weekendWake: 540 }) && !validBedtime({ bed: 1320, wake: 420, weekendBed: 1500, weekendWake: 540 }) && !validBedtime({ bed: 1320, wake: 420, weekendBed: 1440, weekendWake: 600 }));
ok('last-night tries line', triesLine({ endedAt: now - 5 * H, count: 3 }, now) === 'Last night you tried to open a locked app 3 times.' && triesLine({ endedAt: now - 5 * H, count: 1 }, now)!.endsWith('1 time.') && triesLine({ endedAt: now - 40 * H, count: 3 }, now) === null && triesLine(null, now) === null);
ok('zero tries gets a kind line', /didn't try/.test(triesLine({ endedAt: now - 2 * H, count: 0 }, now)!));
const kt = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/Bedtime.kt');
ok('the phone uses weekend times on Friday and Saturday nights', /dow == Calendar\.FRIDAY \|\| dow == Calendar\.SATURDAY/.test(kt) && /!valid\(bed, wake\) \|\| !valid\(weekendBed, weekendWake\)/.test(kt));
ok('tries are counted only during a bedtime lock, once per attempt', /if \(kind\(ctx\) != "bedtime"\) return/.test(src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/LockState.kt')) && /now - lastShown > 5_000\) LockState\.countTry/.test(src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/FocusLockService.kt')));

// Level-up plan
const prog: any = { source: 'rules', days: [{ title: 'A', items: [{ id: 'pushup', sets: 3, reps: 12 }, { id: 'plank', sets: 2, seconds: 30 }, { id: 'stretch', sets: 1, seconds: 60 }] }, null, { title: 'B', items: [{ id: 'squat', sets: 3, reps: 5 }] }, null, null, null, null] };
const up = levelUpPlan(prog);
ok('about 10% harder, at least +1 rep or +5 s', up.days[0]!.items[0].reps === 13 && up.days[0]!.items[1].seconds === 35 && up.days[2]!.items[0].reps === 6);
ok('sets, rest days and recovery never change', up.days[0]!.items[0].sets === 3 && up.days[1] === null && up.days[0]!.items[2].seconds === 60);
const w = (daysAgo: number, status = 'completed') => ({ date: dateStr(now - daysAgo * 86_400_000), status }) as any;
ok('offered after doing every planned session in 7 days', levelUpDue({ programme: prog, workouts: [w(1), w(3)] }, now) && !levelUpDue({ programme: prog, workouts: [w(1)] }, now));
ok('partial and old workouts do not count', !levelUpDue({ programme: prog, workouts: [w(1), w(2, 'partial')] }, now) && !levelUpDue({ programme: prog, workouts: [w(1), w(9)] }, now));
ok('not offered twice in one week', !levelUpDue({ programme: prog, workouts: [w(1), w(3)], levelUpWeek: (() => { const d = new Date(now); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return dateStr(d.getTime()); })() }, now));
ok('changes are listed before approving', levelUpChanges(prog, up, (id) => id).join('|') === 'pushup: 3 × 12 reps → 3 × 13 reps|plank: 2 × 30 seconds → 2 × 35 seconds|squat: 3 × 5 reps → 3 × 6 reps');
ok('the harder plan needs approval', /activateProgramme\(\{ \.\.\.next, source: data\.programme!\.source \}, userApproval\(true\)\)/.test(src('src/screens/LevelUpCard.tsx')));

// Bonus XP
ok('bonus XP counts towards rank, capped per item', bonusTotal({ a: 30, b: 30 }) === 60 && bonusTotal({ a: 1e9 }) === 100 && bonusTotal({ a: -5 }) === 0 && xpTotal({ workouts: [], bonusXp: { a: 30 } } as any) === 30);

// Rank-up, mobility, share card, Home
const ru = src('src/components/RankUp.tsx');
ok('rank-up shows once per new rank, never on a brand-new account', /if \(data\.seenRank === undefined\) \{ set\(\{ seenRank: rank \}\); return; \}/.test(ru) && /return rankNow > seen \? rankNow : null/.test(ru));
const mob = src('src/components/Mobility.tsx');
ok('rest-day mobility is about 8 minutes, optional and gives no XP', /secs: 60/.test(mob) && !/\bxp\b/i.test(mob.split('\n').slice(1).join('\n')) && /optional/i.test(src('src/screens/HomeScreen.tsx')));
ok('a share card appears after a workout', /<ShareCard /.test(src('src/screens/TrainScreen.tsx')) && /captureRef/.test(src('src/components/ShareCard.tsx')));
const home = src('src/screens/HomeScreen.tsx');
ok('Home leads with today: the workout card comes before rank and bedtime', home.indexOf('Today: the one thing') < home.indexOf('<RankCard') && home.indexOf('<RankCard') < home.indexOf('<BedtimeCard'));
ok('Home shows the week as dots inside the today card', /s\.weekStrip/.test(home) && /moon-outline/.test(home));

// Dark mode
const lum = (hex: string) => { const n = hex.replace('#', ''); const c = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const cr = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
ok('dark mode text passes WCAG AA on every dark surface', [dark.bg, dark.surface, dark.surfaceHigh].every((bg) => [dark.text, dark.textDim, dark.textFaint].every((t) => cr(t, bg) >= 4.5)));
ok('dark mode accents and status colours are readable', [dark.purpleBright, dark.success, dark.warning, dark.danger].every((c) => cr(c, dark.surface) >= 4.5) && cr(dark.onInk, dark.ink) >= 7);
ok('light mode is unchanged', lightColors.bg === '#F4F4F6' && lightColors.text === '#0B0B0F');
ok('the app follows the phone setting', /"userInterfaceStyle": "automatic"/.test(src('app.json')) && /getColorScheme\?\.\(\) === 'dark'/.test(src('src/theme/index.ts')));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
