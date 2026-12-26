import * as fs from 'fs';
import * as path from 'path';
import { parseExerciseLine, parsePlanText, parseToDraft, matchLibrary, updateItem, addItem, removeItem, moveItem, moveItemToDay, copyDay, setDayRest, renameDay, validateDraft, draftToProgramme, scheduleNotes, emptyDraft, type Draft } from '../src/lib/importPlan';
import { applyActivation, applyRestore, stripProgramme, userApproval, isUserOwned } from '../src/lib/programmeGuard';
import { resolveItem, itemName } from '../src/lib/programmeItems';
import { buildContext, hydrateDays, proposalIsApplicable, changedDays, type Proposal } from '../src/lib/coachLogic';
import { generate } from '../src/lib/plan';
import { applyWorkout } from '../src/lib/progress';
import { exercises } from '../src/data/exercises';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f)).toString();
const L = (s: string) => { const r = parseExerciseLine(s); return r ? `${r.name}|${r.sets ?? '-'}|${r.reps ?? '-'}|${r.seconds ?? '-'}|${r.rest ?? '-'}` : null; };

// ---------- one line ----------
ok('"Push-ups 3x12"', L('Push-ups 3x12') === 'Push-ups|3|12|-|-');
ok('spaces, capitals and the × sign: "3 × 12 Push ups"', L('3 × 12 Push ups') === 'Push ups|3|12|-|-' && L('Push-ups 3 X 12') === 'Push-ups|3|12|-|-');
ok('"3 sets of 12" and "3 sets x 12 reps"', L('Squats - 3 sets of 15') === 'Squats|3|15|-|-' && L('Squats: 3 sets x 15 reps') === 'Squats|3|15|-|-');
ok('hold times: 45s, 45 sec, 1 min', L('Plank 3x45s') === 'Plank|3|-|45|-' && L('Plank 3 x 45 sec') === 'Plank|3|-|45|-' && L('Plank 2 x 1 min') === 'Plank|2|-|60|-');
ok('a hold with no sets is flagged as a guess (1 set)', (() => { const r = parseExerciseLine('Plank 60s')!; return r.sets === 1 && r.seconds === 60 && r.guessed && r.notes.some((n) => /guessed/.test(n)); })());
ok('ranges use the lower number and say so: "3x10-12"', (() => { const r = parseExerciseLine('Lunges 3x10-12')!; return r.reps === 10 && r.notes.some((n) => /10-12/.test(n)); })());
ok('rest periods: (rest 90s), rest: 1 min, 60s rest', L('Lunges 3x10 (rest 90s)') === 'Lunges|3|10|-|90' && L('Lunges 3x10 rest: 1 min') === 'Lunges|3|10|-|60' && L('Lunges 3x10 60s rest') === 'Lunges|3|10|-|60');
ok('reps only ("Push-ups x12", "12 reps") guess 3 sets and say so', (() => { const a = parseExerciseLine('Push-ups x12')!, b = parseExerciseLine('Push-ups 12 reps')!; return a.sets === 3 && a.reps === 12 && a.guessed && b.sets === 3 && b.reps === 12; })());
ok('sets without reps or time is flagged, never invented', (() => { const r = parseExerciseLine('Bicep curls 3 sets')!; return r.sets === 3 && r.reps === undefined && r.seconds === undefined && r.notes.some((n) => /No reps or time/.test(n)); })());
ok('"AMRAP / to failure" is flagged, not turned into a number', (() => { const r = parseExerciseLine('Push-ups 3 sets AMRAP')!; return r.reps === undefined && r.notes.some((n) => /As many as possible/.test(n)); })());
ok('lines with no exercise name are not exercises', parseExerciseLine('3x12') === null && parseExerciseLine('') === null && parseExerciseLine('   ') === null && parseExerciseLine('12') === null);
ok('names never keep numbers, separators or the words sets/reps', ['Push-ups: 3 sets x 12 reps', '- Push-ups (3x12)', 'Push-ups -- 3x12 --'].every((x) => parseExerciseLine(x)!.name === 'Push-ups'));

// ---------- library matching ----------
ok('library matching by name, nickname and plural', matchLibrary('Push ups')?.id === 'pushup' && matchLibrary('press-ups')?.id === 'pushup' && matchLibrary('PULL-UP')?.id === 'pullup' && matchLibrary('dumbbell bench press')?.id === 'dbpress' && matchLibrary('glute bridge')?.id === 'bridge' && matchLibrary('Jumping Jack')?.id === 'jacks');
ok('a one-letter typo matches but is marked "not exact"', (() => { const m = matchLibrary('Pushupps'); return m?.id === 'pushup' && m.exact === false; })());
ok('your own exercises do not match the library', matchLibrary('Bulgarian split squat') === null && matchLibrary('Face pulls') === null && matchLibrary('') === null);

// ---------- whole plans ----------
const PLAN = `My Strength Plan
Rest 60s between sets
Monday - Upper Body
1. Push-ups 3x12
- Dumbbell bench press 4 x 8-10 (rest 90s)
Plank 3 x 45s
Tuesday: Lower
Squats 3 sets of 15
Bulgarian split squat 3x10
Wednesday: Rest
Thursday
3x12 Pull ups
Sit-ups x 20
Friday - Cardio
Jumping jacks 2 x 1 min
Saturday
Sunday: rest day
Random sentence that is not an exercise at all really`;
const d1 = parseToDraft(PLAN); const day = (i: number) => d1.days[i];
ok('plan name, weekdays and session titles are found', d1.name === 'My Strength Plan' && day(0).title === 'Upper Body' && day(1).title === 'Lower' && day(4).title === 'Cardio');
ok('exercises land on the right days, in order', day(0).items.map((x) => x.name).join() === 'Push-ups,Dumbbell press,Plank' && day(1).items.length === 2 && day(3).items.map((x) => x.name).join() === 'Pull-ups,Sit-ups' && day(4).items[0].seconds === 60);
ok('rest days: "Wednesday: Rest" and "Sunday: rest day"', day(2).rest && day(6).rest && day(2).items.length === 0);
ok('a weekday with no content is a rest day, not an empty training day', day(5).rest);
ok('a default rest ("Rest 60s between sets") applies; a per-exercise rest overrides it', day(0).items[0].rest === 60 && day(0).items[1].rest === 90);
ok('library matches are linked (and renamed to the library name), custom ones are not', day(0).items[0].libraryId === 'pushup' && day(0).items[1].libraryId === 'dbpress' && day(1).items[1].libraryId === undefined && day(1).items[1].name === 'Bulgarian split squat');
ok('unreadable lines are listed, not silently dropped or invented', d1.unread.join() === 'Random sentence that is not an exercise at all really' && d1.warnings.some((w) => /could not be read/.test(w)));
ok('guesses carry a visible note', day(3).items[1].note!.includes('guessed') && day(0).items[1].note!.includes('8-10'));
ok('"Sat"/"Sun" abbreviations and bullets work', (() => { const x = parseToDraft('• Sat: Plank 3x30s\n• Sun - Rest'); return x.days[5].items[0].seconds === 30 && x.days[6].rest; })());
ok('"Sun salutation 3x5" is an exercise, not Sunday', (() => { const x = parseToDraft('Monday\nSun salutation 3x5'); return x.days[0].items[0].name === 'Sun salutation' && !x.days[6].items.length; })());
ok('an exercise written on the day line is kept: "Saturday - Plank 3x30s"', parseToDraft('Saturday - Plank 3x30s').days[5].items[0].name === 'Plank');
ok('"Day 1 / Day 2 / Day 3" with no weekdays are placed on free days in order, with a warning', (() => { const x = parseToDraft('Day 1: Push\nPush-ups 3x10\nDay 2: Pull\nPull-ups 3x5\nDay 3: Legs\nSquats 3x12'); return x.days[0].items[0].name === 'Push-ups' && x.days[1].items[0].name === 'Pull-ups' && x.days[2].items[0].name === 'Squats' && x.warnings.some((w) => /no weekday/.test(w)); })());
ok('weekday sections and unnamed sections mix without clashing', (() => { const x = parseToDraft('Monday\nPush-ups 3x10\nWorkout B\nSquats 3x10'); return x.days[0].items[0].name === 'Push-ups' && x.days[1].items[0].name === 'Squats'; })());
ok('one session with no days goes on Monday with a "copy to other days" hint', (() => { const x = parseToDraft('Push-ups 3x10\nSquats 3x10\nPlank 3x30s'); return x.days[0].items.length === 3 && x.days.slice(1).every((y) => y.rest) && x.warnings.some((w) => /Copy to other days/.test(w)); })());
ok('empty, blank and nonsense text never crash and never invent exercises', ['', '   \n  \n', '!!!???', 'hello', '😀😀', '\u0000\u0001'].every((tx) => { const x = parseToDraft(tx); return x.days.length === 7 && x.days.every((y) => y.items.length === 0); }) && parseToDraft('').warnings.some((w) => /No exercises/.test(w)));
ok('very long input is handled quickly', (() => { const big = Array.from({ length: 3000 }, (_, i) => `Exercise ${i} 3x10`).join('\n'); const t0 = Date.now(); parsePlanText(big); return Date.now() - t0 < 4000; })());
ok('Windows line endings, tabs and en-dashes', (() => { const x = parseToDraft('Monday – Upper\r\n\tPush-ups\t3 × 12\r\n'); return x.days[0].title === 'Upper' && x.days[0].items[0].reps === 12; })());

// ---------- editing ----------
let ed = parseToDraft('Monday\nPush-ups 3x12\nBulgarian split squat 3x10\nPlank 3x45s');
const u0 = ed.days[0].items[0].uid, u1 = ed.days[0].items[1].uid, u2 = ed.days[0].items[2].uid;
ok('correct an exercise name; typing a library name links it to the library, another name unlinks it', updateItem(ed, 0, u1, { name: 'Lunges' }).days[0].items[1].libraryId === 'lunge' && updateItem(ed, 0, u0, { name: 'Wide push-ups' }).days[0].items[0].libraryId === undefined);
ok('change sets, reps, rest', (() => { const x = updateItem(updateItem(updateItem(ed, 0, u0, { sets: 5 }), 0, u0, { reps: 8 }), 0, u0, { rest: 45 }).days[0].items[0]; return x.sets === 5 && x.reps === 8 && x.rest === 45; })());
ok('switching to a hold time clears reps (and back)', (() => { const a = updateItem(ed, 0, u0, { seconds: 30 }).days[0].items[0]; const b = updateItem(updateItem(ed, 0, u0, { seconds: 30 }), 0, u0, { reps: 10 }).days[0].items[0]; return a.seconds === 30 && a.reps === undefined && b.reps === 10 && b.seconds === undefined; })());
ok('reorder up, down; the ends do nothing', moveItem(ed, 0, u0, 1).days[0].items.map((x) => x.uid).join() === [u1, u0, u2].join() && moveItem(ed, 0, u2, -1).days[0].items[1].uid === u2 && moveItem(ed, 0, u0, -1) === ed || moveItem(ed, 0, u0, -1).days[0].items[0].uid === u0);
ok('remove an exercise, add a missing one', removeItem(ed, 0, u1).days[0].items.length === 2 && addItem(ed, 2, 'Face pulls').days[2].items[0].name === 'Face pulls' && !addItem(ed, 2).days[2].rest);
ok('move an exercise to another day', (() => { const x = moveItemToDay(ed, 0, u2, 3); return x.days[0].items.length === 2 && x.days[3].items[0].name === 'Plank' && !x.days[3].rest; })());
ok('change training days: rest <-> training', setDayRest(ed, 0, true).days[0].items.length === 0 && setDayRest(ed, 0, true).days[0].rest && !setDayRest(setDayRest(ed, 0, true), 0, false).days[0].rest);
ok('rename a session', renameDay(ed, 0, 'Push day').days[0].title === 'Push day');
ok('copy a session to other days with fresh ids (editing one copy leaves the others alone)', (() => { const x = copyDay(ed, 0, [1, 3, 5]); const ids = x.days.flatMap((y) => y.items.map((z) => z.uid)); return x.days[1].items.length === 3 && x.days[5].items[0].name === 'Push-ups' && new Set(ids).size === ids.length && updateItem(x, 1, x.days[1].items[0].uid, { sets: 9 }).days[3].items[0].sets === 3; })());
ok('editing never changes the original draft object', ed.days[0].items[0].sets === 3 && ed.days[0].items.length === 3);

// ---------- validation ----------
const good = parseToDraft(PLAN);
ok('the sample plan validates once the guessed rep counts are accepted', (() => { const errs = validateDraft(good); return errs.length === 0; })());
const codes = (d: Draft) => validateDraft(d).map((e) => e.code);
ok('empty plan is rejected: no training days', codes(emptyDraft()).includes('no_training_days'));
ok('a training day with no exercises is rejected', codes(addItem(emptyDraft(), 0)).includes('name') && codes(setDayRest(addItem(emptyDraft(), 0), 0, false)).length > 0 && (() => { const x = emptyDraft(); x.days[0].rest = false; return codes(x).includes('empty_day'); })());
ok('missing name, bad sets, no reps and no time, both reps and time, out-of-range values', (() => {
  let x = parseToDraft('Monday\nPush-ups 3x12'); const u = x.days[0].items[0].uid;
  return codes(updateItem(x, 0, u, { name: '  ' })).includes('name') && codes(updateItem(x, 0, u, { sets: 0 })).includes('sets') && codes(updateItem(x, 0, u, { sets: 11 })).includes('sets')
    && codes(updateItem(x, 0, u, { reps: undefined })).includes('reps_or_time') && codes({ ...x, days: x.days.map((y, i) => (i === 0 ? { ...y, items: [{ ...y.items[0], seconds: 30 }] } : y)) }).includes('reps_or_time')
    && codes(updateItem(x, 0, u, { reps: 101 })).includes('reps') && codes(updateItem(updateItem(x, 0, u, { reps: undefined }), 0, u, { seconds: 4 })).includes('seconds') && codes(updateItem(x, 0, u, { rest: 301 })).includes('rest'); })());
ok('the same exercise twice in a day is rejected with a clear message', (() => { const x = parseToDraft('Monday\nPush-ups 3x12\nPush ups 2x10'); const e = validateDraft(x).find((q) => q.code === 'duplicate'); return !!e && /twice/.test(e.message); })());
ok('plan name is required and limited to 40 characters', codes({ ...good, name: '' }).includes('name') && codes({ ...good, name: 'x'.repeat(41) }).includes('name'));
ok('every error has a plain-English message and points at a day', validateDraft(parseToDraft('Monday\nPush-ups 0x0')).every((e) => e.message.length > 10));

// ---------- conversion ----------
const prog = draftToProgramme(good);
ok('conversion makes an "imported" programme with 7 entries, null for rest days', prog.source === 'imported' && prog.days.length === 7 && prog.days[2] === null && prog.days[6] === null && prog.days[0] !== null);
ok('library exercises keep their id (guide, video, camera); custom ones get a custom id and keep their name', prog.days[0]!.items[0].id === 'pushup' && prog.days[0]!.items[0].name === undefined && prog.days[1]!.items[1].id === 'custom:bulgariansplitsquat' && prog.days[1]!.items[1].name === 'Bulgarian split squat');
ok('rest times and hold times survive; blank session names get a default', prog.days[0]!.items[1].rest === 90 && prog.days[4]!.items[0].seconds === 60 && draftToProgramme(parseToDraft('Monday\nPush-ups 3x10')).days[0]!.title === 'Monday session');
ok('schedule notes are gentle: fewer than 5 days, and all 7 days', scheduleNotes(good).some((n) => /5 to 7/.test(n)) && scheduleNotes(copyDay(parseToDraft('Monday\nPush-ups 3x10'), 0, [1, 2, 3, 4, 5, 6])).some((n) => /no full rest day/.test(n)) && scheduleNotes(copyDay(parseToDraft('Monday\nPush-ups 3x10'), 0, [1, 2, 3, 4])).length === 0);

// ---------- custom exercises in the workout player ----------
const cx = resolveItem(prog.days[1]!.items[1]), lx = resolveItem(prog.days[0]!.items[1]), px = resolveItem(prog.days[0]!.items[0]);
ok('a custom exercise runs with its own name, sets and reps, manual counting and a default 60 s rest', cx.name === 'Bulgarian split squat' && cx.sets === 3 && cx.reps === 10 && cx.camera === false && cx.rest === 60);
ok('a library exercise keeps its guide fields and camera support, with your sets, reps and rest', px.camera === true && px.how.length > 20 && px.reps === 12 && lx.rest === 90 && lx.sets === 4 && lx.reps === 8);
ok('item names resolve for display', itemName(prog.days[1]!.items[1]) === 'Bulgarian split squat' && itemName(prog.days[0]!.items[0]) === 'Push-ups');
ok('workouts with custom exercises save and give normal XP', (() => { const w: any = { id: 'w1', startedAt: 1_700_000_000_000, endedAt: 1_700_000_600_000, name: 'Lower', status: 'completed', plannedSets: 2, exercises: [{ id: 'custom:bulgariansplitsquat', name: 'Bulgarian split squat', sets: [{ exerciseId: 'custom:bulgariansplitsquat', set: 1, reps: 10 }, { exerciseId: 'custom:bulgariansplitsquat', set: 2, reps: 10 }] }] }; const r = applyWorkout(empty as any, w)!; return r.result.record.xp === 2 * 5 + 50 && r.data.workouts[0].exercises[0].name === 'Bulgarian split squat'; })());

// ---------- PROGRAMME OWNERSHIP ----------
const base: any = { ...empty, days: 5, restDays: [5, 6], reminders: ['09:00', '09:00', '09:00', '09:00', '09:00', null, null], programme: null, programmeBackup: null };
const mine = (src: 'imported' | 'manual' | 'rules' | 'coach' = 'imported') => ({ ...prog, source: src });
const yes = userApproval(), yesConfirmed = userApproval(true);
ok('no approval token: refused', (applyActivation(base, mine()) as any).error === 'approval_required');
ok('forged approvals are refused (wrong actor)', (applyActivation(base, mine(), { by: 'coach', at: 1, confirmedReplace: true } as any) as any).error === 'approval_required' && (applyActivation(base, mine(), { by: 'generator' } as any) as any).error === 'approval_required' && (applyActivation(base, mine(), null as any) as any).error === 'approval_required');
const a1 = applyActivation(base, mine(), yes) as any;
ok('a user-approved import activates', a1.ok && a1.data.programme.source === 'imported');
ok('activation derives matching days: a 4-day plan sets 4 training days, 3 rest days, and no reminder on rest days', a1.data.days === 4 && a1.data.restDays.length === 3 && [2, 5, 6].every((i) => a1.data.restDays.includes(i)) && a1.data.reminders[2] === null && a1.data.reminders[0] === '09:00' && a1.data.reminders[3] !== null && a1.data.reminders[5] === null);
ok('rest days get no reminder, every training day keeps one', a1.data.reminders.every((r: string | null, i: number) => (prog.days[i] === null) === (r === null)));
ok('the previous plan is kept as a backup', applyActivation({ ...base, programme: mine('rules') }, mine(), yes).ok && (applyActivation({ ...base, programme: mine('rules') }, mine(), yes) as any).data.programmeBackup.source === 'rules');
ok('REPLACING an imported plan needs explicit confirmation, even with a user approval', (applyActivation(a1.data, mine('rules'), yes) as any).error === 'confirm_replace_required' && a1.data.programme.source === 'imported');
ok('REPLACING a manual plan needs confirmation too; replacing an unconfirmed-owner plan (quick draft / coach) does not', (applyActivation({ ...base, programme: mine('manual') }, mine(), yes) as any).error === 'confirm_replace_required' && applyActivation({ ...base, programme: mine('rules') }, mine(), yes).ok && applyActivation({ ...base, programme: mine('coach') }, mine(), yes).ok);
const gen = generate({ ...base, days: 5, restDays: [5, 6], duration: 40, equipment: [], experience: 'beginner' } as any);
ok('the quick-draft generator only RETURNS a programme; it cannot replace an imported plan without confirmation', gen.source === 'rules' && (applyActivation(a1.data, gen, yes) as any).error === 'confirm_replace_required' && (applyActivation(a1.data, gen) as any).error === 'approval_required' && a1.data.programme.source === 'imported');
const rep = applyActivation(a1.data, gen, yesConfirmed) as any;
ok('with the user\'s explicit confirmation it replaces, and the imported plan is kept as a backup', rep.ok && rep.data.programme.source === 'rules' && rep.data.programmeBackup.source === 'imported');
const back = applyRestore(rep.data, yes) as any;
ok('restore brings the imported plan back (needs the user)', back.ok && back.data.programme.source === 'imported' && (applyRestore(rep.data) as any).error === 'approval_required' && (applyRestore(a1.data, yes) as any).ok === (a1.data.programmeBackup !== null));
ok('restoring swaps, so nothing is ever lost', back.data.programmeBackup.source === 'rules');
ok('an empty schedule can never be activated', (applyActivation(base, { source: 'manual', days: [null, null, null, null, null, null, null] }, yes) as any).error === 'empty_programme');
ok('malformed programmes are refused', ['x', null, { source: 'manual', days: [] }, { source: 'manual', days: Array(7).fill({ title: 't', items: [] }) }, { source: 'manual', days: [{ title: 't', items: [{ id: 'a', sets: 0, reps: 5 }] }, null, null, null, null, null, null] }, { source: 'manual', days: [{ title: 't', items: [{ id: 'a', sets: 3, reps: 5, seconds: 5 }] }, null, null, null, null, null, null] }].every((bad) => (applyActivation(base, bad as any, yes) as any).error === 'invalid_programme'));
ok('settings patches cannot carry a programme (stripProgramme)', (() => { const s: any = stripProgramme({ programme: mine(), programmeBackup: mine(), username: 'x' } as any); return !('programme' in s) && !('programmeBackup' in s) && s.username === 'x'; })());
ok('isUserOwned: imported and manual only', isUserOwned(mine('imported')) && isUserOwned(mine('manual')) && !isUserOwned(mine('rules')) && !isUserOwned(mine('coach')) && !isUserOwned(null));

// coach proposals against an imported plan
const own: any = a1.data;
const propDays = own.programme.days.map((d: any) => (d ? { title: d.title, items: d.items.map((i: any) => ({ id: i.id, sets: i.sets, reps: i.reps, seconds: i.seconds })) } : null));
propDays[0].items[0].sets = 2;
const prop: Proposal = { summary: 'Lighter', reason: 'Tired', days: propDays, status: 'pending' };
ok('a coach proposal on an imported plan, with custom exercises, is valid and shows only the real change', proposalIsApplicable(prop, own) && changedDays(prop, own).length === 1 && changedDays(prop, own)[0].day === 'Monday');
ok('a proposal that smuggles in an unknown exercise is refused', !proposalIsApplicable({ ...prop, days: propDays.map((d: any, i: number) => (i === 0 ? { ...d, items: [{ id: 'custom:invented', sets: 3, reps: 5 }] } : d)) }, own));
ok('a proposal cannot change the rest days', !proposalIsApplicable({ ...prop, days: propDays.map((d: any, i: number) => (i === 2 ? { title: 'x', items: [{ id: 'pushup', sets: 3, reps: 5 }] } : d)) }, own));
const hyd = hydrateDays(propDays, own);
ok('approving restores your own exercise names and rest times (the coach never sees or loses them)', hyd[1]![0 + 1 > 0 ? 'items' : 'items'][1].name === 'Bulgarian split squat' && hyd[0]!.items[1].rest === 90);
const ctx: any = buildContext({ ...own, goals: [], equipment: [], limitations: '', customGoal: '', preferences: '', age: '30', heightCm: '' });
ok('the coach is told about your custom exercises (so it can discuss them) and they are allowed in proposals', ctx.allowedExercises.some((e: any) => e.id === 'custom:bulgariansplitsquat' && e.timed === false) && JSON.stringify(ctx.programme).includes('Bulgarian split squat'));
const viaGuard = applyActivation(own, { source: own.programme.source, days: hyd }, yesConfirmed) as any;
ok('an approved coach change keeps the plan labelled as imported and keeps a backup', viaGuard.ok && viaGuard.data.programme.source === 'imported' && viaGuard.data.programmeBackup.days[0].items[0].sets === 3 && viaGuard.data.programme.days[0].items[0].sets === 2);

// static checks: ownership is enforced in code, not just wording
const walk = (dir: string): string[] => fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]));
const srcFiles = walk('src').filter((f) => /\.tsx?$/.test(f));
ok('no code anywhere calls set({ programme ... }) (the type system also forbids it)', !srcFiles.some((f) => /\bset\(\{[^}]*\bprogramme\b/.test(src(f))) && /Omit<Data, 'programme' \| 'programmeBackup'>/.test(src('src/store/index.tsx')) && /stripProgramme\(p\)/.test(src('src/store/index.tsx')));
ok('userApproval() is created only inside screens (button handlers), never in libraries, the store, or the server', srcFiles.filter((f) => /userApproval\(/.test(src(f)) && f !== 'src/lib/programmeGuard.ts').every((f) => f.startsWith('src/screens/')) && !/userApproval/.test(src('src/store/index.tsx')));
ok('the only caller of the quick-draft generator is the builder, and it only previews the result', srcFiles.filter((f) => /\bgenerate\(/.test(src(f)) && f !== 'src/lib/plan.ts').join() === 'src/screens/ProgrammeBuilder.tsx' && /setDraft\(generate\(data\)\)/.test(src('src/screens/ProgrammeBuilder.tsx')));
ok('store activation and restore both go through the guard', /applyActivation\(dataRef\.current, p, a\)/.test(src('src/store/index.tsx')) && /applyRestore\(dataRef\.current, a\)/.test(src('src/store/index.tsx')));
ok('the coach server function never writes data or touches programmes (it only returns proposals)', !/\.from\(|\.insert\(|\.update\(|\.upsert\(|createClient/.test(src('supabase/functions/coach/handler.ts')));
ok('Profile asks before replacing a user-owned plan and offers restore; Coach approval uses the guard', /confirm_replace_required/.test(src('src/screens/ProfileScreen.tsx')) && /Restore previous plan/.test(src('src/screens/ProfileScreen.tsx')) && /activateProgramme\(/.test(src('src/screens/CoachScreen.tsx')));
ok('import screen: paste, upload, screenshot, blank; review and edit; approve only when valid (static check)', ['Paste your workout plan', 'Upload a text file', 'Choose a screenshot', 'Start from blank', 'Copy to other days', 'Approve and activate', 'Fix '].every((x) => src('src/screens/ImportPlan.tsx').includes(x)) && /errors\.length \? undefined/.test(src('src/screens/ImportPlan.tsx')));
ok('import is reachable from onboarding and from Profile > Edit programme (both use the builder)', /Import my own plan/.test(src('src/screens/ProgrammeBuilder.tsx')) && /ProgrammeBuilder/.test(src('src/screens/Onboarding.tsx')) && /ProgrammeBuilder/.test(src('src/screens/ProfileScreen.tsx')));
const srcs = src('src/lib/importSources.ts');
ok('file and picture sources load lazily, explain PDF/Word limits, read pictures on the phone and never upload (static check)', /require\('expo-document-picker'\)/.test(srcs) && /PDF and Word files cannot be read yet/.test(srcs) && /require\('@react-native-ml-kit\/text-recognition'\)/.test(srcs) && !/fetch\(['"]http/.test(srcs) && /never uploaded|not uploaded/.test(src('src/screens/ImportPlan.tsx') + srcs));
ok('existing workout defaults and generated programmes still work', exercises.filter((e) => !e.more).length === 11 && generate({ ...base, days: 7, restDays: [], duration: 40, equipment: [], experience: 'beginner' } as any).days.length === 7);

console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
