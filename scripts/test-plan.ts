// Plans: holds are always seconds, "each side" runs both sides, every named move finds its guide and 3D video.
import { readFileSync } from 'fs';
import { parseToDraft, validateDraft, draftToProgramme, updateItem, addItem, emptyDraft } from '../src/lib/importPlan';
import { itemAmount, itemName, resolveItem } from '../src/lib/programmeItems';
import { amountOf, fixItem, isHold, splitSides } from '../src/lib/holds';
import { getExercise, guideFor, matchLibrary } from '../src/lib/library';
import { levelUpPlan } from '../src/lib/levelUp';
import { generate } from '../src/lib/plan';
import { exercises } from '../src/data/exercises';
import { empty } from './emptyData';
import { doneOn, passOffered, PASS_DAYS } from '../src/lib/dayPass';
import { isLong, shortenPlan } from '../src/lib/shorten';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const src = (f: string) => readFileSync(f, 'utf8');

// ---- a 45-rep plank ----
ok('a saved plank with 45 reps runs as 45 seconds', (() => { const e = resolveItem({ id: 'plank', sets: 2, reps: 45 }); return e.seconds === 45 && e.reps === undefined && e.sets === 2; })());
ok('the same for your own holds, by name', ['Plank hold', 'Wall sit', 'Dead hang', 'Superman holds', 'Couch stretch', 'Squat hold'].every((name) => resolveItem({ id: 'custom:x', name, sets: 2, reps: 45 }).seconds === 45));
ok('a hold with a tiny rep count gets a sensible time, never 1 second', fixItem({ id: 'plank', reps: 3 }).seconds === 20);
ok('rep exercises and moves that only sound like holds keep their reps', ['Push-ups', 'Plank jacks', 'Plank taps', 'Hanging leg raises', 'Neck curls', 'Dead bugs', 'Dips', 'Plank to push-up'].every((n) => !isHold('custom:x', n)) && resolveItem({ id: 'pushup', sets: 3, reps: 12 }).reps === 12 && resolveItem({ id: 'jacks', sets: 2, reps: 20 }).reps === 20);
ok('the saved plan itself is not changed (only you can change it)', (() => { const it = { id: 'plank', sets: 2, reps: 45 }; resolveItem(it); return it.reps === 45 && !('seconds' in it); })());
let ed = addItem(emptyDraft(), 0); const uid = ed.days[0].items[0].uid;
ed = updateItem(ed, 0, uid, { name: 'Plank' });
ok('typing "Plank" in the editor switches it to a timed hold', ed.days[0].items[0].seconds === 30 && ed.days[0].items[0].reps === undefined);
ed = updateItem(ed, 0, uid, { reps: 45 });
ok('a hold can never be saved with reps', ed.days[0].items[0].seconds === 45 && ed.days[0].items[0].reps === undefined && validateDraft(ed).length === 0);
const p1 = parseToDraft('Monday\nPlank 3x45\nPush-ups 3x12');
ok('"Plank 3x45" in a pasted plan is read as 45 seconds, and says so', p1.days[0].items[0].seconds === 45 && /read as seconds/.test(p1.days[0].items[0].note ?? '') && p1.days[0].items[1].reps === 12);
ok('levelling up a 45-rep plank gives more seconds, not reps', (() => { const it = levelUpPlan({ source: 'imported', days: [{ title: 'x', items: [{ id: 'plank', sets: 2, reps: 45 }] }, null, null, null, null, null, null] }).days[0]!.items[0]; return it.seconds === 50 && it.reps === undefined; })());
ok('levelling up leaves gentle stretches alone, also your own', levelUpPlan({ source: 'imported', days: [{ title: 'x', items: [{ id: 'custom:h', name: 'Hip flexor stretch each side', sets: 1, seconds: 20 }] }, null, null, null, null, null, null] }).days[0]!.items[0].seconds === 20);

// ---- each side ----
ok('"each leg", "per side" and "each arm" are read out of the name', JSON.stringify([splitSides('Reverse lunges each leg'), splitSides('Side plank per side'), splitSides('Rows (each arm)'), splitSides('Squats')]) === JSON.stringify([{ name: 'Reverse lunges', sides: 'leg' }, { name: 'Side plank', sides: 'side' }, { name: 'Rows', sides: 'arm' }, { name: 'Squats' }]));
const d2 = parseToDraft('Monday - Strength\nReverse lunges: 2 × 8 each leg\nHip flexor stretch: 20-30 seconds each side\nSide plank: 2 × 15 seconds each side\nKnees to chest stretch: 1 x 20 seconds\nKnees to chest hold: 1 × 60 seconds\nPuppy pose: 1–2 × 20–40 seconds'); const pr = draftToProgramme(d2); const it = pr.days[0]!.items;
ok('a pasted "each leg" line is kept as each leg', itemName(it[0]) === 'Reverse lunges' && itemAmount(it[0]) === '2 × 8 reps each leg' && resolveItem(it[0]).sides === 'leg');
ok('a time range uses the lower number and leaves the name clean', itemName(it[1]) === 'Hip flexor stretch' && resolveItem(it[1]).seconds === 20 && itemName(it[5]) === 'Puppy pose' && it[5].sets === 1 && it[5].seconds === 20);
ok('older saved plans with "each leg" inside the name work too', (() => { const e = resolveItem({ id: 'custom:reverselungeseachleg', name: 'Reverse lunges each leg', sets: 2, reps: 8 }); return e.name === 'Reverse lunges' && e.sides === 'leg' && e.guide === 'reverselunge' && amountOf(e) === '8 reps each leg'; })());
ok('two lines that mean the same move never share an id on one day', new Set(it.map((x) => x.id)).size === it.length && validateDraft(d2).length === 0);
const train = src('src/screens/TrainScreen.tsx');
ok('the player does both sides before a set counts, with 5 seconds to change over', /if \(ex\.sides && sideRef\.current === 1\) \{[\s\S]{0,260}setPhase\('switch'\); tick\(SWITCH_SECS, otherSide\); return;\s*\}\s*run\.current\.logs\.push/.test(train) && /SWITCH_SECS = 5/.test(train));
ok('every new set starts on the first side again', (train.match(/setSide\(1\)/g) ?? []).length >= 3);
ok('the screen stays on and Back is still guarded while switching sides', /phase === 'switch';\s*\n\s*useAwake\(inWorkout/.test(train));

// ---- advice is not an exercise ----
const tips = parseToDraft('Monday\nSquats 3x10\nSunday - Rest\nRelax and enjoy the day.\nWORKOUT TIPS\nWarm up for around 5 minutes before exercising.\nRest around 60-90 seconds between strength sets.');
ok('"Workout tips" and rest-day text never become exercises, and are listed as not read', tips.days[0].items.length === 1 && tips.days[6].rest && tips.days.flatMap((x) => x.items).length === 1 && tips.unread.length >= 3);
ok('a very long plan title still gives a valid plan', validateDraft(parseToDraft('My extremely long home training plan with parallettes and bodyweight\nMonday\nSquats 3x10')).length === 0);

// ---- guides and videos ----
const mine = ['Parallette push-ups', 'Standard push-ups', 'Squats', 'Reverse lunges', 'Glute bridges', 'Plank', 'Hip flexor stretch', 'Reverse plank', 'Reverse snow angels', 'Neck curls', 'Leg raises', 'Knees to chest', 'Knees to chest hold', 'High knees', 'Jumping jacks', 'Mountain climbers', 'Dead bugs', 'Bird dogs', 'Knees to chest stretch', 'Pike push-ups', 'Superman holds', 'Side plank'];
ok('a home plan with 22 different moves finds an exact guide for each', mine.every((n) => { const g = guideFor(n); return !!g && !g.close && !!getExercise(g.id); }));
ok('a move without its own guide shows the nearest one and says so', guideFor('Glute bridge swings')?.id === 'bridge' && guideFor('Glute bridge swings')?.close === true && resolveItem({ id: 'custom:g', name: 'Glute bridge swings', sets: 2, reps: 10 }).close === true && /There is no exact guide for/.test(src('src/screens/ExerciseDetail.tsx')) && /Closest match/.test(src('src/components/DemoVideo.tsx')));
ok('an unknown move gets no made-up guide', guideFor('Face pulls') === null && matchLibrary('Bulgarian split squat') === null);
const map = src('src/data/videos.ts');
ok('every exercise in the app has a 3D video and picture', exercises.every((e) => map.includes(`videos/${e.id}.mp4`) && map.includes(`posters/${e.id}.png`)));
ok('the workout list and the player show the previews', /<MiniDemo id=\{shown\.guide \?\? shown\.id\}/.test(train) && /POSTERS\[e\.guide \?\? e\.id\]/.test(train));
ok('the quick draft and starter session still use only the basic moves', generate({ ...empty, days: 7, duration: 60, equipment: ['Parallettes'] } as any).days.every((d) => !d || d.items.every((i) => !exercises.find((e) => e.id === i.id)!.more)) && /allExercises\.filter\(\(e\) => !e\.more\)/.test(train));
// ---- a shorter plan ----
const DAILY = ['Reverse plank', 'Neck curls', 'Leg raises', 'Reverse snow angels', 'Hip flexor stretch', 'Face pulls'];
const item = (name: string) => ({ id: 'custom:' + name.replace(/ /g, ''), name, sets: 2, reps: 10 });
const dayOf = (own: string[]) => ({ title: 'x', items: [...own, ...DAILY].map(item) });
const long: any = { source: 'imported', days: [dayOf(['Push-ups', 'Squats', 'Lunges', 'Rows']), dayOf(['High knees', 'Jacks', 'Climbers', 'Dead bugs']), dayOf([]), dayOf(['Push-ups', 'Pike push-ups', 'Squats', 'Side plank']), dayOf(['High knees', 'Jacks']), dayOf(['Rows', 'Bird dogs']), null] };
const short = shortenPlan(long);
ok('a long plan is noticed; a normal one is left alone', isLong(long) && !isLong(short.programme) && !isLong(null));
ok('the shorter plan has 1 to 6 exercises a day and the same rest days', short.programme.days.every((d, i) => (long.days[i] === null ? d === null : !!d && d.items.length >= 1 && d.items.length <= 6)));
ok('no move is lost, nothing new is added, sets and reps stay the same', short.leftOut.length === 0 && short.programme.days.every((d, i) => !d || d.items.every((x) => long.days[i].items.includes(x))));
ok('moves that were on every day are not on two days in a row any more', DAILY.every((n) => { const on = short.programme.days.flatMap((d, i) => (d?.items.some((x) => x.name === n) ? [i] : [])); return on.length >= 1 && on.every((x, k) => k === 0 || x - on[k - 1] > 1); }));
const cards = src('src/screens/TodayCards.tsx');
ok('the plan only changes after seeing it and tapping Use the shorter plan', /label="Use the shorter plan" onPress=\{\(\) => \{ const r = activateProgramme\(next, userApproval\(true\)\)/.test(cards) && !/userApproval\(/.test(src('src/lib/shorten.ts')));

// ---- the one-day pass (owner, 28 December 2026) ----
const D0 = '2026-12-28', base: any = { workouts: [], programme: long, programmeBackup: null };
ok('the pass exists for one day only', PASS_DAYS.join() === D0 && passOffered(base, D0) && !passOffered(base, '2026-12-29') && !passOffered(base, '2027-01-04'));
ok('only for a session of 10 or more exercises; normal plans never see it', !passOffered({ ...base, programme: short.programme }, D0) && !passOffered({ ...base, programme: null }, D0));
ok('switching to the shorter plan first does not take it away', passOffered({ ...base, programme: short.programme, programmeBackup: long }, D0));
ok('using it ticks that day, once, and no other day', doneOn({ workouts: [], dayPass: { [D0]: true } }, D0) && !doneOn({ workouts: [], dayPass: { [D0]: true } }, '2026-12-29') && !passOffered({ ...base, dayPass: { [D0]: true } }, D0));
ok('it unlocks the apps and makes up no workout, sets or XP', /workoutDone\(today\); set\(\{ dayPass:/.test(cards) && !/completeWorkout|postWorkout|bonusXp/.test(cards));
ok('an unfinished workout still does not tick any other day', !doneOn({ workouts: [{ date: '2026-12-29', status: 'partial' }] as any }, '2026-12-29'));
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
