import { applyWorkout, levelInfo, rankFor, totalXp, evaluateAchievements, weekActivity, weeklyCounts, stats, bests, coachHistory, weekStart, dateStr, SET_XP, COMPLETE_XP, PR_XP } from '../src/lib/progress';
import { buildContext } from '../src/lib/coachLogic';
import { handle } from '../supabase/functions/coach/handler';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime(); // 2026-01-05 is a Monday
const draft = (id: string, ts: number, status: 'completed' | 'partial' = 'completed', reps = 12, day?: number): any => ({
  id, startedAt: ts, endedAt: ts + 25 * 60000, name: 'Upper body', status, plannedSets: 6, programmeDay: day,
  exercises: [{ id: 'pushup', name: 'Push-ups', sets: [1, 2, 3].map((n) => ({ exerciseId: 'pushup', set: n, reps })) }, { id: 'plank', name: 'Plank', sets: [{ exerciseId: 'plank', set: 1, seconds: 30 }] }],
});
const save = (d: any, w: any) => applyWorkout(d, w);

// Empty states
const e0: any = { ...empty };
ok('empty: zero XP, level 1, rank 0 Dog', totalXp(e0.workouts) === 0 && levelInfo(0).level === 1 && rankFor(1) === 'Dog');
ok('empty: stats are all zero, no records or bests', JSON.stringify(stats([])) === JSON.stringify({ completed: 0, partial: 0, sets: 0, minutes: 0, weeksTrained: 0, xp: 0 }) && bests([]).length === 0);
ok('empty: weekly bars all zero', weekActivity([], '2026-01-05').every((d) => d.sets === 0) && weeklyCounts([], '2026-01-07').every((w) => w.count === 0));
ok('empty: no achievements', evaluateAchievements([], e0).length === 0);
ok('empty: coach told nothing is recorded', (coachHistory(e0) as any).completedWorkouts === 'not recorded yet' && (coachHistory(e0) as any).note.includes('not enough recorded'));

// Saving + XP
const r1 = save(e0, draft('w-1', at(2026, 1, 5)))!;
const rec = r1.result.record;
ok('completed workout saved with date, name, sets, duration', rec.date === '2026-01-05' && rec.name === 'Upper body' && rec.setsCompleted === 4 && rec.durationSec === 1500 && r1.data.workouts.length === 1);
ok('XP = sets x5 + 50 completion bonus', rec.xp === 4 * SET_XP + COMPLETE_XP && totalXp(r1.data.workouts) === 70);
ok('input data not mutated', e0.workouts.length === 0);
ok('duplicate id is rejected (double tap)', save(r1.data, draft('w-1', at(2026, 1, 5))) === null);
ok('workout with zero sets is not saved', save(e0, { ...draft('w-0', at(2026, 1, 5)), exercises: [{ id: 'pushup', name: 'Push-ups', sets: [] }] }) === null);
const part = save(e0, draft('w-p', at(2026, 1, 5), 'partial'))!.result.record;
ok('partial workout: set XP only, no completion bonus', part.xp === 4 * SET_XP && part.status === 'partial');
ok('partial workout does not unlock First Workout', Object.keys(save(e0, draft('w-p', at(2026, 1, 5), 'partial'))!.data.achievements).length === 0);

// Levels
ok('level thresholds: 0->1, 100->2, 250->3, 450->4', levelInfo(99).level === 1 && levelInfo(100).level === 2 && levelInfo(249).level === 2 && levelInfo(250).level === 3 && levelInfo(450).level === 4);
ok('level progress bar values', levelInfo(175).into === 75 && levelInfo(175).needed === 150 && Math.abs(levelInfo(175).pct - 0.5) < 1e-9);
ok('rank names progress with level, 0 to 20, Dog to GOAT', rankFor(3) === 'Rabbit' && rankFor(20) === 'Titan' && rankFor(21) === 'GOAT' && rankFor(99) === 'GOAT');
const r2 = save(r1.data, draft('w-2', at(2026, 1, 6)))!;
ok('level-up reported (70 XP -> 140 XP crosses level 2)', r2.result.levelBefore === 1 && r2.result.levelAfter === 2);

// PRs
const noPr = save(r1.data, draft('w-3', at(2026, 1, 7), 'completed', 12))!.result.record;
const pr = save(r1.data, draft('w-3', at(2026, 1, 7), 'completed', 15))!;
ok('same reps as before is not a PR', noPr.prs.length === 0);
ok('beating earlier best is a PR, +25 XP, unlocks First PR', pr.result.record.prs.join() === 'pushup' && pr.result.record.xp === 4 * SET_XP + COMPLETE_XP + PR_XP && pr.result.newAchievements.includes('first_pr'));
ok('first time ever doing an exercise is a baseline, not a PR', r1.result.record.prs.length === 0);

// Achievements
let d: any = e0; const ids: string[][] = [];
for (const [i, day] of [5, 6, 7, 8, 9].entries()) { const r = save(d, draft(`a-${i}`, at(2026, 1, day), 'completed', 12, i))!; d = r.data; ids.push(r.result.newAchievements); }
ok('First Workout unlocks on first completed workout only', ids[0].join() === 'first_workout' && !ids[1].includes('first_workout'));
ok('First Week unlocks on 3rd completed workout in one week', ids[2].includes('first_week') && !ids[1].includes('first_week'));
ok('Five Workouts unlocks on 5th', ids[4].includes('five_workouts') && !ids[3].includes('five_workouts'));
ok('achievements saved once with date, not re-awarded', d.achievements.first_workout === '2026-01-05' && save(d, draft('a-9', at(2026, 1, 10)))!.result.newAchievements.length === 0);
let c = e0; for (const [i, day] of [5, 12, 19, 26].entries()) c = save(c, draft(`c-${i}`, at(2026, 1, day)))!.data;
ok('Consistency: 4 different weeks, gaps allowed', c.achievements.consistency !== undefined && evaluateAchievements(c.workouts.slice(0, 3), e0).indexOf('consistency') === -1);
let p: any = { ...e0, days: 5, restDays: [5, 6] };  // training days Mon-Fri = 0..4
for (const [i, day] of [5, 6, 7, 8].entries()) p = save(p, draft(`p-${i}`, at(2026, 1, day), 'completed', 12, i))!.data;
ok('Programme Completed needs every scheduled session in a week', p.achievements.programme_completed === undefined);
p = save(p, draft('p-4', at(2026, 1, 9), 'completed', 12, 4))!.data;
ok('Programme Completed unlocks after the last scheduled session', p.achievements.programme_completed === '2026-01-09');

// Weekly + history views from real records
const wk = weekActivity(d.workouts, weekStart('2026-01-07'));
ok('weekly bars match saved sets (Mon..Fri 4 sets each, weekend 0)', wk.slice(0, 5).every((x) => x.sets === 4) && wk[5].sets === 0 && wk[6].workouts === 0);
ok('8-week consistency counts the right week', weeklyCounts(d.workouts, '2026-01-07', 8).at(-1)!.count === 5 && weeklyCounts(d.workouts, '2026-01-07', 8)[0].count === 0);
ok('best recorded set per exercise', bests(d.workouts).find((b) => b.id === 'pushup')!.value === 12 && bests(d.workouts).find((b) => b.id === 'plank')!.unit === 's');
ok('weekStart is Monday', weekStart('2026-01-11') === '2026-01-05' && weekStart('2026-01-12') === '2026-01-12');

// Coach context from real records
const ctx: any = buildContext({ ...d, days: 5, restDays: [5, 6], programme: null, goals: [], equipment: [], reminders: [], limitations: '', customGoal: '', preferences: '', age: '30', heightCm: '' });
const h = ctx.history;
ok('coach context carries real counts, level, XP and recent workouts', h.completedWorkouts === 5 && h.totalXp === totalXp(d.workouts) && h.level === levelInfo(h.totalXp).level && h.recentWorkouts.length === 5 && h.recentWorkouts[0].date === '2026-01-09');
ok('coach context lists unlocked achievements and bests', h.achievementsUnlocked.includes('First Workout') && h.bestRecordedSets.includes('Push-ups: 12 reps'));
ok('coach context never includes invented history for empty users', buildContext({ ...e0, goals: [], equipment: [], reminders: [], limitations: '', customGoal: '', preferences: '', age: '', heightCm: '' } as any).history.completedWorkouts === 'not recorded yet');
const many: any = { ...d, workouts: Array.from({ length: 40 }, (_, i) => ({ ...d.workouts[i % 5], id: `m-${i}`, startedAt: at(2026, 1, 5) + i * 86400000 })) };
const big = buildContext({ ...many, goals: ['Build strength', 'Improve fitness'], equipment: ['Dumbbells', 'Pull-up bar'], reminders: [], limitations: 'x'.repeat(300), customGoal: '', preferences: 'y'.repeat(300), age: '30', heightCm: '', programme: null } as any);
ok('coach context stays under server size limit with heavy history', JSON.stringify(big).length < 12000 && big.history.recentWorkouts.length === 10);

(async () => {
  const jwt = 'h.' + Buffer.from(JSON.stringify({ sub: 'u-prog' })).toString('base64url') + '.s';
  let sys = '';
  const res = await handle(new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` }, body: JSON.stringify({ messages: [{ role: 'user', content: 'How did I do this week?' }], context: ctx, personality: 0 }) }),
    { COACH_API_KEY: 'k' }, (async (_u: any, i: any) => { sys = JSON.parse(i.body).system; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 }); }) as any);
  ok('server accepts history context and puts real records in the prompt', res.status === 200 && sys.includes('"completedWorkouts":5') && sys.includes('Push-ups') && sys.includes('not enough recorded information'));
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
