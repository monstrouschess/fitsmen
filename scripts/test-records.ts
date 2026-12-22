import { readFileSync } from 'fs';
import { recordBoard, toBeat, recordMessage, RECORD_EXERCISES } from '../src/lib/friendsLogic';
import { createCounter, step, PLANK_BREAK_MS } from '../src/lib/repCounter';
import { ACTIONS } from '../supabase/functions/friends/handler';
import { generate, rankIntensity } from '../src/lib/plan';
import { buildContext } from '../src/lib/coachLogic';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const me = { id: 'me', username: 'sam', avatar: 'flash' };
const friends = [{ id: 'a', username: 'ali', avatar: 'flash' }, { id: 'b', username: 'ben', avatar: 'flash' }, { id: 'c', username: 'cam', avatar: 'flash' }];
const row = (userId: string, value: number, exercise: any = 'pushup', source: any = 'camera') => ({ userId, exercise, value, source, setAt: '2026-12-20' });

// Board
let b = recordBoard('pushup', me, friends, [row('me', 30), row('a', 42, 'pushup', 'manual'), row('b', 12, 'squat')]);
ok('everyone is on the board, best first', b.map((e) => e.userId).join(',') === 'a,me,b,c');
ok('friends who have not tried show 0 and no place', b[2].value === 0 && !b[2].tried && b[2].place === null && b[3].value === 0);
ok('places count from 1', b[0].place === 1 && b[1].place === 2);
ok('only this exercise counts (a squat record is not a push-up record)', b.find((e) => e.userId === 'b')!.value === 0);
ok('camera and hand-entered scores are told apart', b[0].source === 'manual' && b[1].source === 'camera');
ok('to beat is the best friend score', toBeat(b) === 42);
b = recordBoard('pushup', me, friends, [row('me', 30), row('a', 30)]);
ok('a tie shares the place, and you are listed first', b[0].you && b[0].place === 1 && b[1].place === 1);
ok('nobody tried -> nothing to beat', toBeat(recordBoard('situp', me, friends, [])) === null);
ok('record exercises: push-ups, squats, sit-ups and plank', RECORD_EXERCISES.map((e) => e.id).join(',') === 'pushup,squat,situp,plank');

// Messages
ok('new record message', recordMessage({ improved: true, best: 31, previous: 30 }, 'pushup', 42) === 'New record: 31 push-ups. Up from 30.');
ok('beating everyone says so', recordMessage({ improved: true, best: 43, previous: 30 }, 'pushup', 42) === 'New record: 43 push-ups. You are top of your friends now.');
ok('a lower set keeps the old record, kindly', recordMessage({ improved: false, best: 30 }, 'pushup', 42) === 'Good effort. Your record is still 30 push-ups.');
ok('plank records read as seconds', recordMessage({ improved: true, best: 75, previous: 60 }, 'plank', null) === 'New record: 75 s plank. Up from 60.');

// Server action
const args = (b: any) => { try { return ACTIONS.setRecord.args(b); } catch { return 'BAD'; } };
ok('setRecord passes exercise, value and source', JSON.stringify(args({ exercise: 'pushup', value: 30, source: 'camera' })) === JSON.stringify({ p_exercise: 'pushup', p_value: 30, p_source: 'camera' }));
ok('typed (manual) records are refused by the server', args({ exercise: 'pushup', value: 200, source: 'manual' }) === 'BAD');
ok('plank allows up to an hour of seconds; reps stay capped at 500', args({ exercise: 'plank', value: 3600, source: 'camera' }) !== 'BAD' && args({ exercise: 'plank', value: 3601, source: 'camera' }) === 'BAD' && args({ exercise: 'pushup', value: 501, source: 'camera' }) === 'BAD');
ok('unknown exercise, 0, 501, fractions and odd sources are refused', [{ exercise: 'bench', value: 5, source: 'camera' }, { exercise: 'pushup', value: 0, source: 'camera' }, { exercise: 'pushup', value: 501, source: 'camera' }, { exercise: 'pushup', value: 2.5, source: 'camera' }, { exercise: 'pushup', value: 5, source: 'robot' }].every((x) => args(x) === 'BAD'));
ok('the caller id never comes from the request body', !('p_caller' in (args({ exercise: 'pushup', value: 5, source: 'camera', p_caller: 'x' }) as any)));
const sql5 = src('supabase/migrations/0005_records_camera_plank.sql');
ok('the database only accepts camera records and removes typed ones', /check \(source = 'camera'\)/.test(sql5) && /delete from public\.records where source <> 'camera'/.test(sql5) && /p_source is distinct from 'camera'/.test(sql5));
ok('the database accepts plank up to 3600 seconds', /'plank'\)\)/.test(sql5) && /case when exercise = 'plank' then 3600 else 500 end/.test(sql5));
const sql = src('supabase/migrations/0004_records.sql');
ok('records are readable only by you and accepted, unblocked friends', /using \(\s*user_id = auth\.uid\(\) or \(private\.friend_of_me\(user_id\) and not private\.blocked_with_me\(user_id\)\)\)/.test(sql));
ok('nobody can write records directly', /revoke insert, update, delete, truncate on public\.records from anon, authenticated/.test(sql) && /enable row level security/.test(sql));
ok('only a higher score replaces your record', /if old is not null and old >= p_value then/.test(sql));
ok('records are deleted with the account', /references auth\.users\(id\) on delete cascade/.test(sql));

// Screens
const board = src('src/screens/RecordsBoard.tsx'), cam = src('src/screens/CameraCounter.tsx'), friendsScreen = src('src/screens/Friends.tsx');
ok('Friends opens on Records, with Set a record', /useState<Tab>\('records'\)/.test(friendsScreen) && /label="Set a record"/.test(board));
ok('the board says records are camera-only and shared on save', /Records are counted by the camera only/.test(board) && /shared with friends when you save it/.test(board));
ok('there is no way to type a record in', !/Enter my reps by hand/.test(board) && !/<Field/.test(board) && !/'manual'/.test(board));
ok('the camera screen hides manual counting during a record', /\{!rec && <Pressable.{0,200}accessibilityLabel="Count by hand"/.test(cam) && /\{!rec && <Button size="sm" label="Use manual counting instead"/.test(cam));
ok('record attempts carry a safety note', /stop when your form breaks or anything hurts/.test(board) && /A record is never worth an injury/.test(cam));
ok('Home shows the bedtime lock with a Change button', /<BedtimeCard \/>/.test(src('src/screens/HomeScreen.tsx')) && />Change<\/Text>/.test(src('src/components/BedtimeCard.tsx')));
ok('camera record mode has no target cap and saves the count', /record\?: \{ toBeat: number \| null \}/.test(cam) && /Save \$\{view\.reps\}\$\{p\.exercise === .plank. \? . seconds. : ..\} as my record/.test(cam));
ok('zero shows as 00 for people who have not tried', /padStart\(2, '0'\)/.test(board) && /Not tried yet/.test(board));

// Menu
const tabs = src('src/navigation/Tabs.tsx');
ok('Coach is a real tab in the menu, in the middle (only Profile is hidden from the bar)', /name="Train"[\s\S]*name="Coach" component=\{CoachScreen\} \/>[\s\S]*name="Friends"/.test(tabs) && (tabs.match(/tabBarButton: \(\) => null/g) ?? []).length === 1 && /name="Profile"[^\n]*tabBarButton: \(\) => null/.test(tabs));
ok('Profile is still in the menu', /name="Profile" component=\{ProfileScreen\}/.test(tabs));

// Rank sets intensity
const d: any = { ...empty, days: 5, restDays: [5, 6], equipment: [], experience: 'beginner', duration: 40 };
const xpFor = (target: number) => [{ id: 'w1', xp: target, date: '2026-12-01', startedAt: 1, endedAt: 2, name: 'Test', status: 'completed', plannedSets: 1, exercises: [], prs: [], durationSec: 60, setsCompleted: 1 }];
const atRank = (xp: number) => rankIntensity({ ...d, workouts: xpFor(xp) as any });
ok('new people get the standard plan', atRank(0).pct === 0 && atRank(0).name === 'Dog');
ok('rank 5 adds 10%, rank 10 adds 20%, rank 15+ adds 30% and no more', (() => { const lv = (l: number) => { let x = 0; for (let i = 1; i < l; i++) x += 100 + 50 * (i - 1); return x; }; return atRank(lv(6)).pct === 10 && atRank(lv(11)).pct === 20 && atRank(lv(16)).pct === 30 && atRank(lv(21)).pct === 30; })());
const base = generate(d), higher = generate({ ...d, workouts: xpFor(100000) as any });
const firstReps = (p: any) => p.days.find((x: any) => x)!.items.find((i: any) => i.reps)!.reps;
ok('a higher rank gives more reps in the quick draft', firstReps(higher) === Math.round(firstReps(base) * 1.3));
ok('rank never changes rest days', JSON.stringify(base.days.map((x: any) => x === null)) === JSON.stringify(higher.days.map((x: any) => x === null)));
ok('the coach is told the rank and how hard to make the plan', (buildContext({ ...d, workouts: xpFor(100000) as any }).profile as any).rank.planIntensity.includes('30%'));
ok('the AI programme asks the coach to match the rank', /match the intensity to my rank/.test(src('src/lib/aiProgramme.ts')));

// Plank hold timer (camera)
const pose = (straight: boolean, level = true) => { const lm: any[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
  // side view, 1000x600 frame: shoulder, hip and ankle on one line (or hips sagging); body flat or standing
  const sh = level ? { x: 0.2, y: 0.5 } : { x: 0.5, y: 0.2 }, an = level ? { x: 0.8, y: 0.55 } : { x: 0.5, y: 0.9 };
  const hip = straight ? { x: (sh.x + an.x) / 2, y: (sh.y + an.y) / 2 } : { x: (sh.x + an.x) / 2, y: (sh.y + an.y) / 2 + 0.15 };
  for (const i of [11, 12]) lm[i] = { ...sh, visibility: 0.99 }; for (const i of [23, 24]) lm[i] = { ...hip, visibility: 0.99 }; for (const i of [27, 28]) lm[i] = { ...an, visibility: 0.99 };
  // knees between hips and ankles, like a real body (the plank now also checks the legs are straight)
  for (const i of [25, 26]) lm[i] = { x: (hip.x + an.x) / 2, y: (hip.y + an.y) / 2, visibility: 0.99 };
  return lm; };
let pc = createCounter('plank', 3600); let t = 0; let counted = 0;
const feed = (ms: number, lm: any, every = 100) => { for (let k = 0; k < ms; k += every) { t += every; const r = step(pc, { t, lm, w: 1000, h: 600 }); pc = r.counter; if (r.counted) counted++; } };
feed(400, pose(false)); ok('a sagging plank does not start the clock', pc.reps === 0 && !pc.armed);
feed(400, pose(true, false)); ok('standing up does not start the clock', pc.reps === 0 && !pc.armed);
feed(10600, pose(true)); ok('a straight plank is timed in whole seconds', pc.armed && pc.reps === 10 && counted === 10);
feed(1000, pose(false)); ok('sagging for under 2 s pauses the clock without ending the hold', pc.reps === 10 && pc.status !== 'reached');
feed(3000, pose(true)); ok('straightening up continues the clock', pc.reps === 13);
feed(PLANK_BREAK_MS + 200, null); ok('out of view for 2 s ends the hold and keeps the time', pc.status === 'reached' && pc.reps === 13);
feed(5000, pose(true)); ok('after the hold ends, no more time is added', pc.reps === 13);
pc = createCounter('plank', 3600); t = 0; feed(600, pose(true)); t += 60000; const jump = step(pc, { t, lm: pose(true), w: 1000, h: 600 }).counter;
ok('a frozen camera cannot add a minute in one jump', jump.reps <= 1);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
