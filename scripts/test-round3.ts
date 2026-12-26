// Round 3: sleep mode, workout-time screen, form score, activity feed, warm-up, swap, calendar, badges, seasons, goal ring.
import { readFileSync } from 'fs';
import { feedLines, agoShort, seasonOf, prevSeason, seasonName, seasonDaysLeft, seasonBoard, seasonAward } from '../src/lib/friendsLogic';
import { ACTIONS } from '../supabase/functions/friends/handler';
import { fmtSleep, sleepButtonTime, lastNight, workoutTimes } from '../src/lib/lockLogic';
import { repQuality, formScore, FAST_MS, createCounter } from '../src/lib/repCounter';
import { swapOptions, swapTo } from '../src/lib/swap';
import { exercises } from '../src/data/exercises';
import { ACHIEVEMENTS, badgeProgress, evaluateAchievements, weeklyGoal } from '../src/lib/progress';
import type { WorkoutRecord } from '../src/store';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const H = 3_600_000, now = Date.parse('2026-12-21T12:00:00Z');
const KT = 'modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/';

// ---- Sleep mode ----
ok('sleep time reads as hours and minutes', fmtSleep(460) === '7 h 40 min' && fmtSleep(45) === '0 h 45 min');
const bt = { bed: 22 * 60 + 30, wake: 7 * 60 };
ok('Sleeping now shows from 3 h before bed until wake-up, not in the day', sleepButtonTime(bt, 19 * 60 + 30) && sleepButtonTime(bt, 23 * 60) && sleepButtonTime(bt, 3 * 60) && !sleepButtonTime(bt, 7 * 60) && !sleepButtonTime(bt, 15 * 60));
ok('last night shows for 18 hours after waking, then goes', lastNight([{ wake: now - 5 * H, minutes: 450 }], now)?.minutes === 450 && lastNight([{ wake: now - 19 * H, minutes: 450 }], now) === null && lastNight([], now) === null);
const sleep = src(KT + 'SleepMode.kt');
ok('a late "Going to sleep?" alarm is dropped (only within 90 min of bedtime) and an untapped prompt clears itself at wake-up', /fun promptTime\(c: Context, now: Long\) = Bedtime\.nextStart\(c, now\) - now in 0L\.\.90 \* 60_000L/.test(sleep) && /SleepMode\.promptTime\(c, System\.currentTimeMillis\(\)\)/.test(sleep) && /setTimeoutAfter\(gone - now\)/.test(sleep));
ok('sleep counts 20 minutes to fall asleep', /FALL_ASLEEP_MS = 20 \* 60_000L/.test(sleep) && /val asleep = start \+ FALL_ASLEEP_MS/.test(sleep));
ok('Sleeping now locks straight away until the wake-up time and shows "Awake yet?"', /fun sleepNow[\s\S]*FocusLockService\.start\(c, pkgs, end, "bedtime"\)[\s\S]*showAwake\(c, end, loud = false\)/.test(sleep));
ok('I\'m awake before the wake-up time keeps apps locked; after it they unlock', /val stillLocked = now < end && LockState\.isActive\(c\)/.test(sleep) && !/fun awake[\s\S]*FocusLockService\.stop/.test(sleep.split('class SleepReceiver')[0]));
ok('night notifications are quiet; only the morning one pops up (as a new notification, so it really pops up)', /CH_NIGHT/.test(sleep) && /if \(!loud\) b\.setOnlyAlertOnce\(true\)/.test(sleep) && /"Good morning"/.test(sleep) && /CH_MORNING, "Good morning", NotificationManager\.IMPORTANCE_HIGH/.test(sleep) && /notify\(if \(loud\) ID_MORNING else ID_AWAKE/.test(sleep));
ok('sleep summary never judges: no "only", "not enough" or "bad"', !/only slept|not enough|bad night|too little/i.test(sleep));
ok('sleep log keeps the last 30 nights on the phone only', /length\(\) - 30/.test(sleep) && !/supabase|http/i.test(sleep));
ok('the "Going to sleep?" prompt is rescheduled when bedtime is saved and after a reboot/update', /SleepMode\.schedulePrompt\(c\)/.test(src(KT + 'Bedtime.kt')) && /SleepMode\.schedulePrompt/.test(src(KT + 'WorkoutTime.kt')));

// ---- Workout-time full screen ----
ok('workout times come from the reminder times, Monday first, with the day\'s title', JSON.stringify(workoutTimes(['18:30', null, 'bad', '7:05'], ['Upper', null, null, null])) === JSON.stringify([{ day: 0, minutes: 1110, title: 'Upper' }, { day: 3, minutes: 425, title: 'Your workout' }]));
const wt = src(KT + 'WorkoutTime.kt');
ok('workout screen: full screen, over the lock screen, with Let\'s go / Snooze only (no Not today)', /setShowWhenLocked\(true\)/.test(wt) && /"Let's go"/.test(wt) && /Snooze 15 minutes/.test(wt) && !/"Not today"/.test(wt));
ok('workout screen never says anything about missing or failing', !/missed|lazy|fail|streak/i.test(wt));
ok('the full-screen answer is remembered: Let\'s go starts the workout; Snooze stops the in-app reminder asking again (no Not today since 2026-12-22)', /WorkoutTime\.choose\(this, "go"\)/.test(wt) && /fun skip\(c: Context\) \{ choose\(c, "skip"\)/.test(wt) && !/WorkoutTime\.skip\(this\)/.test(wt) && /if \(c\?\.choice === 'go'\) checkGo\(\); else if \(!c\) act\(\{ t: 'open', dayIndex \}\)/.test(src('src/store/reminders.tsx')));
ok('Let\'s go starts the workout once: it is marked used, and an answer from the future (clock change) is ignored', /lock\.markWorkoutChoice\('started'\); startWorkout\(\)/.test(src('src/store/reminders.tsx')) && /age >= 0 && age < 10 \* 60_000/.test(src('src/store/reminders.tsx')));
ok('the in-app reminder title has room for letters like g and y', /fontSize: 40, lineHeight: 48/.test(src('src/screens/ReminderOverlay.tsx')));
// ---- Custom notification cards ----
const fsn = src(KT + 'FsNotif.kt');
const res = (p: string) => src('modules/fitsmen-focus-lock/android/src/main/res/' + p);
ok('notifications are FITSMEN cards: folded, opened and pop-up layouts, each card in its own group', /setCustomContentView\(small/.test(fsn) && /setCustomBigContentView\(big\)/.test(fsn) && /setCustomHeadsUpContentView\(heads/.test(fsn) && /DecoratedCustomViewStyle/.test(fsn) && /setGroup\(/.test(fsn));
ok('cards keep plain title and text for the lock screen and screen readers, and real buttons on old phones', /setContentTitle\(c\.title\)\.setContentText\(c\.body\)/.test(fsn) && /SDK_INT < Build\.VERSION_CODES\.N\) c\.buttons\.forEach \{ b\.addAction/.test(fsn));
ok('live timers: countdown to bedtime and to unlock, time asleep in the morning', /Clock\(untilMs = bed\)/.test(sleep) && /Clock\(untilMs = end\)/.test(sleep) && /Clock\(sinceMs = asleep\)/.test(sleep) && /setChronometerCountDown/.test(fsn));
ok('card buttons: Sleeping now / In 15 min; I\'m awake (only, no snooze in the morning); See my sleep; Start / In 15 min (no Not today)', ['"Sleeping now"', '"In 15 min"', '"I\'m awake"', '"See my sleep"'].every((b) => sleep.includes(b)) && !/10 more min|MORNING_SNOOZE/.test(sleep) && /buttons = listOf\(awakeBtn\),   \/\/ one button/.test(sleep) && ['"Start"', '"In 15 min"'].every((b) => wt.includes(b)) && !wt.includes('"Not today"'));
ok('In 15 min brings the bedtime card back once', /fun promptLater[\s\S]*15 \* 60_000L/.test(sleep) && /ACTION_PROMPT_AGAIN -> if \(Bedtime\.enabled\(c\) && !SleepMode\.sleeping\(c\)/.test(sleep));
ok('Start opens the app through a no-screen step that remembers "go" (Android blocks opening apps from notification broadcasts)', /class WorkoutGoActivity[\s\S]*choose\(this, "go"\)/.test(wt) && /PendingIntent\.getActivity\(c, 32, Intent\(c, WorkoutGoActivity/.test(wt) && /WorkoutGoActivity[\s\S]*Theme\.NoDisplay/.test(src('modules/fitsmen-focus-lock/android/src/main/AndroidManifest.xml')));
ok('the sleep card never judges: the bar is information, not a grade', /Most people need 7 to 9 hours; teens 8 to 10\./.test(sleep) && !/not enough|too little|bad|only slept/i.test(sleep));
ok('the pop-up layout fits Android\'s ~96dp: one text row and 32dp buttons', /android:layout_height="32dp"/.test(res('layout/fs_notif_heads.xml')) && !/fs_body/.test(res('layout/fs_notif_heads.xml')));
ok('no double workout reminders: the plain one is not scheduled when the FITSMEN card is available', /syncWorkoutReminders\(expoApi, nativeCard \? \[\] : days, ask\)/.test(src('src/lib/notify.ts')));
const man = src('modules/fitsmen-focus-lock/android/src/main/AndroidManifest.xml');
ok('manifest declares the sleep and workout receivers and the workout screen', /SleepReceiver/.test(man) && /WorkoutReceiver/.test(man) && /WorkoutActivity/.test(man) && /BOOT_COMPLETED/.test(man));

// ---- Form score ----
ok('a deep, controlled push-up scores 100; one that only just counts scores 70', repQuality('pushup', 90, 1500).score === 100 && repQuality('pushup', 115, 1500).score === 70);   // counting line moved 105 -> 115 on 2026-12-22
ok('a rushed rep loses 15 points and is marked fast', repQuality('pushup', 90, FAST_MS - 1).score === 85 && repQuality('pushup', 90, FAST_MS - 1).fast);
ok('squat depth scores the same way (lower knee angle is deeper)', repQuality('squat', 80, 1500).score > repQuality('squat', 100, 1500).score);
const c0 = createCounter('pushup', 10);
ok('form score waits for 2 reps and is never shown for plank', formScore({ ...c0, repScores: [90] }) === null && formScore({ ...createCounter('plank' as any, 30), repScores: [90, 90] }) === null);
ok('form score averages reps and gives one useful tip', formScore({ ...c0, repScores: [100, 90], fast: 0, shallow: 0 })?.score === 95 && formScore({ ...c0, repScores: [80, 80, 80], fast: 2, shallow: 0 })!.tip.startsWith('Slow down'));
ok('the camera screen shows the form score', /Form \$\{form\.score\}%|Form \$\{.*score\}%/.test(src('src/screens/CameraCounter.tsx')));

// ---- Activity feed ----
const me = { id: 'me', username: 'zaid', avatar: 'flash' };
const friends = [{ id: 'kai', username: 'kai_k', avatar: 'bicycle' }];
const items = [
  { id: 1, userId: 'kai', kind: 'workout', body: 'finished Upper body', at: new Date(now - 2 * H).toISOString() },
  { id: 2, userId: 'gone', kind: 'record', body: 'set a new record: 40 push-ups', at: new Date(now - H).toISOString() },
  { id: 3, userId: 'me', kind: 'record', body: 'set a new record: 30 push-ups', at: new Date(now - 10 * 60e3).toISOString() },
  { id: 4, userId: 'kai', kind: 'duel', body: 'won a duel', at: new Date(now - 20 * 86400e3).toISOString() },
];
const lines = feedLines(items, me, friends, now);
ok('feed: newest first, you shown as "You", removed or blocked people dropped, old items dropped', lines.map((l) => l.id).join() === '3,1' && lines[0].who === 'You' && lines[1].who === 'kai_k');
ok('feed times read naturally', agoShort(new Date(now - 30e3).toISOString(), now) === 'just now' && agoShort(new Date(now - 5 * 60e3).toISOString(), now) === '5 min ago' && agoShort(new Date(now - 3 * H).toISOString(), now) === '3 h ago' && agoShort(new Date(now - 30 * H).toISOString(), now) === 'yesterday');
const feedSql = src('supabase/migrations/0007_activity_feed.sql');
ok('feed: readable by you and friends who are not blocked; nobody can write it directly', /ac_read[\s\S]*private\.friend_of_me\(user_id\) and not private\.blocked_with_me\(user_id\)/.test(feedSql) && /revoke insert, update, delete, truncate on public\.activity from anon, authenticated/.test(feedSql));
ok('feed: workouts are posted only if you share workouts, at most 10 a day, server-worded', /if not p\.share_workouts then/.test(feedSql) && />= 10 then/.test(feedSql) && /'finished ' \|\| trim\(clean\)/.test(feedSql));
ok('feed: the post function runs only on the server (service role)', /revoke all on function public\.fs_post_workout\(uuid, text\) from public, anon, authenticated/.test(feedSql) && /grant execute on function public\.fs_post_workout\(uuid, text\) to service_role/.test(feedSql));
ok('feed: new records and duel wins post themselves', /create trigger records_activity/.test(feedSql) && /create trigger duels_activity/.test(feedSql));
const pw = (b: any) => { try { return ACTIONS.postWorkout.args(b); } catch { return 'BAD'; } };
ok('postWorkout needs a name and caps it', pw({}) === 'BAD' && pw({ name: 'Upper body' }) !== 'BAD');
ok('the app posts only completed workouts, and never blocks on it', /if \(status === 'completed'\) void postWorkout/.test(src('src/screens/TrainScreen.tsx')) && /catch \{ \/\* offline/.test(src('src/lib/friendsApi.ts')));
ok('journal entries never reach the feed', !/journal/i.test(feedSql) && !/journal/i.test(src('src/lib/friendsApi.ts').split('postWorkout')[1] ?? ''));

// ---- Warm-up ----
const mob = src('src/components/Mobility.tsx');
ok('warm-up: about 3 minutes, skippable, then the workout starts', /export const WARMUP = \[/.test(mob) && /skipLabel: 'Skip warm-up'/.test(mob) && /doneLabel: 'Start workout'/.test(mob));
const train = src('src/screens/TrainScreen.tsx');
ok('Start workout opens the warm-up first', /label="Start workout" icon="play" onPress=\{\(\) => setWarm\(true\)\}/.test(train) && /onDone=\{start\}/.test(train));

// ---- Swap an exercise ----
const push = exercises.find((e) => e.id === 'pushup')!;
const opts = swapOptions(push, [], ['pushup', 'squat'], 99);
ok('swap: no equipment means only bodyweight moves; never the same move or recovery; moves already in today\'s list come last', opts.length > 0 && opts.every((o) => o.equipment.length === 0) && !opts.some((o) => o.id === 'pushup') && opts.every((o) => o.category !== 'recovery') && opts[opts.length - 1].id === 'squat');
ok('swap still offers something when today already has every move', swapOptions(push, [], exercises.map((e) => e.id)).length > 0);
ok('swap: owning dumbbells offers the dumbbell press first for push-ups', swapOptions(push, ['Dumbbells'], ['pushup'])[0].id === 'dbpress');
const plank = exercises.find((e) => e.id === 'plank')!;
const toPlank = swapTo(push, (swapOptions(push, [], ['pushup']).find((o) => o.id === 'plank'))!);
ok('swap keeps your sets and rest; holds stay timed', toPlank.sets === push.sets && toPlank.rest === push.rest && toPlank.seconds !== undefined && toPlank.reps === undefined);
ok('swap from a hold to reps gives reps', swapTo(plank, swapOptions(plank, [], ['plank']).find((o) => o.id === 'situp')!).reps !== undefined);
ok('swap is for today only: the Train screen never changes the programme', !/activateProgramme|programme:\s/.test(train) && /For today only\. Your programme stays the same\./.test(train));

// ---- Calendar, badges ----
const rec = (i: number, date: string, sets = 10): WorkoutRecord => ({ id: `w${i}`, startedAt: Date.parse(date), endedAt: Date.parse(date) + 1800e3, name: 'Full body', status: 'completed', plannedSets: sets, exercises: [], date, durationSec: 1800, setsCompleted: sets, xp: 50, prs: [] });
const ten = Array.from({ length: 10 }, (_, i) => rec(i, `2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-0${1 + (i % 2) * 7}`));
ok('new badges unlock: ten workouts, hundred sets', evaluateAchievements(ten, { days: 3, restDays: [] }).includes('ten_workouts') && evaluateAchievements(ten, { days: 3, restDays: [] }).includes('hundred_sets'));
ok('badge progress counts up ("3 of 5"), capped at the goal', JSON.stringify(badgeProgress('five_workouts', ten.slice(0, 3))) === JSON.stringify({ have: 3, need: 5 }) && badgeProgress('five_workouts', ten)!.have === 5 && badgeProgress('first_pr', ten) === null);
ok('no badge is about streaks, deadlines or missing days', !ACHIEVEMENTS.some((a) => /streak|every day|in a row|consecutive|missed/i.test(a.name + ' ' + a.desc)));
const prog = src('src/screens/ProgressScreen.tsx');
ok('calendar days are tappable and show that day\'s workouts', /setPick\(sel \? null : k\)/.test(prog) && /Rest days count as part of training/.test(prog));

// ---- Seasons ----
ok('season = calendar month (UTC); previous season wraps the year', seasonOf(now) === '2026-12' && prevSeason('2026-01') === '2025-12' && prevSeason('2026-12') === '2026-11' && seasonName('2026-12') === 'December');
ok('season days left counts to the 1st', seasonDaysLeft(now) === 11);
const weeks = [
  { userId: 'me', weekStart: '2026-12-07', weekXp: 200 }, { userId: 'me', weekStart: '2026-12-14', weekXp: 100 }, { userId: 'me', weekStart: '2026-11-30', weekXp: 999 },
  { userId: 'kai', weekStart: '2026-12-14', weekXp: 250 }, { userId: 'jo', weekStart: '2026-12-07', weekXp: 400 }, { userId: 'private', weekStart: '2026-12-07', weekXp: null },
  { userId: 'stranger', weekStart: '2026-12-07', weekXp: 5000 },
];
const board = seasonBoard(weeks, '2026-12', ['kai', 'jo', 'private'], 'me');
ok('season board sums weeks in the month, only friends who share XP, highest first', board.map((r) => `${r.userId}:${r.xp}:${r.place}`).join() === 'jo:400:1,me:300:2,kai:250:3');
ok('season badge for the top 3 among 2+ people only', seasonAward(board) === 2 && seasonAward(seasonBoard(weeks, '2026-12', [], 'me')) === null);
ok('season badges are kept forever and shown in Progress', /seasonBadges: \{ \.\.\.\(data\.seasonBadges \?\? \{\}\), \[ended\]: place \}/.test(src('src/screens/Friends.tsx')) && /Season badges/.test(prog));

// ---- Goal ring ----
const ring = src('src/components/GoalRing.tsx');
ok('weekly goal ring uses the days chosen in setup and never shames', /weeklyGoal/.test(ring) && /export function weeklyGoal/.test(src('src/lib/progress.ts')) && /Weekly goal met\. Nice work\./.test(src('src/screens/HomeScreen.tsx')) && !/behind|failed|missed/i.test(ring));
ok('goal ring math: 2 of 4 is half, 5 of 4 is met and capped', weeklyGoal(2, 4).pct === 0.5 && weeklyGoal(5, 4).met && weeklyGoal(5, 4).pct === 1 && weeklyGoal(0, 0).goal === 3);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
