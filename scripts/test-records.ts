import { readFileSync } from 'fs';
import { recordBoard, toBeat, recordMessage, RECORD_EXERCISES } from '../src/lib/friendsLogic';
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
ok('the three record exercises are the camera-countable ones', RECORD_EXERCISES.map((e) => e.id).join(',') === 'pushup,squat,situp');

// Messages
ok('new record message', recordMessage({ improved: true, best: 31, previous: 30 }, 'pushup', 42) === 'New record: 31 push-ups. Up from 30.');
ok('beating everyone says so', recordMessage({ improved: true, best: 43, previous: 30 }, 'pushup', 42) === 'New record: 43 push-ups. You are top of your friends now.');
ok('a lower set keeps the old record, kindly', recordMessage({ improved: false, best: 30 }, 'pushup', 42) === 'Good set. Your record is still 30 push-ups.');

// Server action
const args = (b: any) => { try { return ACTIONS.setRecord.args(b); } catch { return 'BAD'; } };
ok('setRecord passes exercise, value and source', JSON.stringify(args({ exercise: 'pushup', value: 30, source: 'camera' })) === JSON.stringify({ p_exercise: 'pushup', p_value: 30, p_source: 'camera' }));
ok('unknown exercise, 0, 501, fractions and odd sources are refused', [{ exercise: 'bench', value: 5, source: 'camera' }, { exercise: 'pushup', value: 0, source: 'camera' }, { exercise: 'pushup', value: 501, source: 'camera' }, { exercise: 'pushup', value: 2.5, source: 'camera' }, { exercise: 'pushup', value: 5, source: 'robot' }].every((x) => args(x) === 'BAD'));
ok('the caller id never comes from the request body', !('p_caller' in (args({ exercise: 'pushup', value: 5, source: 'manual', p_caller: 'x' }) as any)));
const sql = src('supabase/migrations/0004_records.sql');
ok('records are readable only by you and accepted, unblocked friends', /using \(\s*user_id = auth\.uid\(\) or \(private\.friend_of_me\(user_id\) and not private\.blocked_with_me\(user_id\)\)\)/.test(sql));
ok('nobody can write records directly', /revoke insert, update, delete, truncate on public\.records from anon, authenticated/.test(sql) && /enable row level security/.test(sql));
ok('only a higher score replaces your record', /if old is not null and old >= p_value then/.test(sql));
ok('records are deleted with the account', /references auth\.users\(id\) on delete cascade/.test(sql));

// Screens
const board = src('src/screens/RecordsBoard.tsx'), cam = src('src/screens/CameraCounter.tsx'), friendsScreen = src('src/screens/Friends.tsx');
ok('Friends opens on Records, with Set a record', /useState<Tab>\('records'\)/.test(friendsScreen) && /label="Set a record"/.test(board));
ok('the board says your best is shared when you save it', /Your best set is shared with your friends when you save it/.test(board));
ok('record attempts carry a safety note', /stop when your form breaks or anything hurts/.test(board) && /A record is never worth an injury/.test(cam));
ok('camera record mode has no target cap and saves the count', /record\?: \{ toBeat: number \| null \}/.test(cam) && /Save \$\{view\.reps\} as my record/.test(cam));
ok('zero shows as 00 for people who have not tried', /padStart\(2, '0'\)/.test(board) && /Not tried yet/.test(board));

// Menu
const tabs = src('src/navigation/Tabs.tsx');
ok('Coach is a real tab in the menu, in the middle', /name="Train"[\s\S]*name="Coach" component=\{CoachScreen\} \/>[\s\S]*name="Friends"/.test(tabs) && !/tabBarButton: \(\) => null/.test(tabs));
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

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
