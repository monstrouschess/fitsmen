import { emptyDaily, saveHabit, deleteHabit, saveRoutine, deleteRoutine, setHabitDone, setHabitSkipped, toggleStep, resetRoutine, setRoutineSkipped, addStepTo, editStepIn, removeStepFrom, moveStepIn,
  habitState, routineState, dayProgress, dayEntries, dayCell, monthDays, monthTotals, todayItems, dailyAchievements, habitXp, xpByKind, stepsDone, routineComplete,
  ymd, addDays, weekdayIndex, daysText, HABIT_XP, ROUTINE_XP, DAILY_XP_CAP, STARTER_HABITS, STARTER_ROUTINES, MAX_STEPS, type Daily, type Out } from '../src/lib/daily';
import { applyWorkout, xpTotal, xpBreakdown, levelInfo, dateStr, ACHIEVEMENTS, coachHistory } from '../src/lib/progress';
import { buildContext } from '../src/lib/coachLogic';
import { empty } from './emptyData';
import * as fs from 'fs';
import * as path from 'path';
const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f)).toString();

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
let ids = 0; const gen = () => `id${++ids}`;
const at = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min).getTime();   // 2026-01-05 is a Monday
const MON = at(2026, 1, 5), TUE = at(2026, 1, 6), SAT = at(2026, 1, 10);
const must = (r: Out) => { if (!r.ok) throw new Error('expected ok, got ' + r.error); return r; };
const all7 = [0, 1, 2, 3, 4, 5, 6];
function withHabit(now = MON, days = all7, name = 'Read') { const r = must(saveHabit(emptyDaily, { name, days }, now, gen)); return { d: r.daily, id: r.id! }; }

(async () => {
  // ---- creation ----
  let r = must(saveHabit(emptyDaily, { name: '  Read  ', description: ' a few pages ', days: [2, 0, 0, 4] }, MON, gen));
  const h = r.daily.habits[0];
  ok('create habit: trimmed name/description, de-duplicated sorted days, created today', h.name === 'Read' && h.description === 'a few pages' && h.days.join() === '0,2,4' && h.createdAt === '2026-01-05' && !!r.id);
  ok('description is optional', must(saveHabit(emptyDaily, { name: 'Stretch', days: [1] }, MON, gen)).daily.habits[0].description === '');
  ok('creating changes no XP', r.xp === 0 && habitXp(r.daily) === 0);
  const bad = (draft: any, err: string) => { const x = saveHabit(emptyDaily, draft, MON, gen); return !x.ok && x.error === err; };
  ok('rejects empty / whitespace name', bad({ name: '   ', days: [0] }, 'name_required'));
  ok('rejects names over 40 characters and descriptions over 120', bad({ name: 'x'.repeat(41), days: [0] }, 'name_too_long') && bad({ name: 'ok', description: 'y'.repeat(121), days: [0] }, 'description_too_long'));
  ok('requires at least one valid day', bad({ name: 'a', days: [] }, 'days_required') && bad({ name: 'a', days: [7] }, 'days_required') && bad({ name: 'a', days: [1.5] }, 'days_required') && bad({ name: 'a', days: 'mon' }, 'days_required'));
  ok('rejects a duplicate name (case-insensitive) so a double tap cannot add it twice', !saveHabit(r.daily, { name: 'read', days: [0] }, MON, gen).ok && (saveHabit(r.daily, { name: 'READ', days: [0] }, MON, gen) as any).error === 'duplicate');
  let many = emptyDaily; for (let i = 0; i < 30; i++) many = must(saveHabit(many, { name: 'h' + i, days: [0] }, MON, gen)).daily;
  ok('limits to 30 active habits', !saveHabit(many, { name: 'one more', days: [0] }, MON, gen).ok);

  // ---- editing ----
  let { d, id } = withHabit();
  d = must(setHabitDone(d, id, '2026-01-05', true, MON)).daily;
  const xpBefore = habitXp(d);
  const ed = must(saveHabit(d, { id, name: 'Read a book', description: 'x', days: [0, 1] }, TUE, gen));
  ok('edit changes name, description, days and keeps id, creation date, completion and XP', ed.daily.habits[0].name === 'Read a book' && ed.daily.habits[0].days.join() === '0,1' && ed.daily.habits[0].id === id && ed.daily.habits[0].createdAt === '2026-01-05' && ed.daily.done[`h|2026-01-05|${id}`] === true && habitXp(ed.daily) === xpBefore && ed.xp === 0);
  ok('renaming to your own current name is allowed; to another habit\'s name is not', saveHabit(d, { id, name: 'Read', days: [0] }, MON, gen).ok && !saveHabit(must(saveHabit(d, { name: 'Journal', days: [0] }, MON, gen)).daily, { id, name: 'journal', days: [0] }, MON, gen).ok);
  ok('editing an unknown habit fails', !saveHabit(d, { id: 'nope', name: 'x', days: [0] }, MON, gen).ok);

  // ---- deleting ----
  const del = must(deleteHabit(d, id, TUE));
  ok('delete removes it from today\'s lists but keeps history and earned XP; creates no XP', todayItems(del.daily, '2026-01-06').habits.length === 0 && del.daily.habits.length === 1 && del.daily.habits[0].deletedAt === '2026-01-06' && habitXp(del.daily) === xpBefore && del.xp === 0);
  ok('deleted habit still shows in history for the days it existed (marked removed)', dayEntries(del.daily, '2026-01-05').some((e) => e.id === id && e.removed && e.state === 'done') && !dayEntries(del.daily, '2026-01-07').some((e) => e.id === id));
  ok('cannot mark or edit a deleted habit; cannot delete twice', !setHabitDone(del.daily, id, '2026-01-06', true, TUE).ok && !saveHabit(del.daily, { id, name: 'x', days: [0] }, TUE, gen).ok && !deleteHabit(del.daily, id, TUE).ok);
  ok('a deleted name can be reused', saveHabit(del.daily, { name: 'Read a book', days: [0] }, TUE, gen).ok);

  // ---- scheduling ----
  ({ d, id } = withHabit(MON, [0, 2, 4]));
  ok('weekday index: Monday=0 ... Sunday=6', weekdayIndex('2026-01-05') === 0 && weekdayIndex('2026-01-11') === 6 && weekdayIndex('2026-01-10') === 5);
  ok('habit shows only on its scheduled days (Mon, Wed, Fri)', ['2026-01-05', '2026-01-07', '2026-01-09'].every((x) => todayItems(d, x).habits.length === 1) && ['2026-01-06', '2026-01-08', '2026-01-10', '2026-01-11'].every((x) => todayItems(d, x).habits.length === 0));
  ok('states: open on a scheduled day, off on an unscheduled day, nothing before it existed', habitState(d, d.habits[0], '2026-01-05') === 'open' && habitState(d, d.habits[0], '2026-01-06') === 'off' && habitState(d, d.habits[0], '2026-01-04') === null);
  ok('cannot complete a habit on a day it is not scheduled', (setHabitDone(d, id, '2026-01-06', true, TUE) as any).error === 'not_scheduled' && (setHabitSkipped(d, id, '2026-01-06', true, TUE) as any).error === 'not_scheduled');
  ok('days text is readable', daysText(all7) === 'Every day' && daysText([0, 1, 2, 3, 4]) === 'Weekdays' && daysText([5, 6]) === 'Weekends' && daysText([0, 2, 4]) === 'Mon, Wed, Fri');

  // ---- marking complete / incomplete / skipped ----
  ({ d, id } = withHabit());
  let m = must(setHabitDone(d, id, '2026-01-05', true, MON));
  ok('mark complete: state done, +5 XP', habitState(m.daily, m.daily.habits[0], '2026-01-05') === 'done' && m.xp === HABIT_XP && habitXp(m.daily) === 5);
  const un = must(setHabitDone(m.daily, id, '2026-01-05', false, MON));
  ok('mark incomplete again: state open, XP stays (never deducted)', habitState(un.daily, un.daily.habits[0], '2026-01-05') === 'open' && habitXp(un.daily) === 5 && un.xp === 0);
  const re = must(setHabitDone(un.daily, id, '2026-01-05', true, MON));
  ok('re-marking after unmarking gives NO second XP (no farming)', re.xp === 0 && habitXp(re.daily) === 5);
  ok('marking done twice in a row is harmless (idempotent, one completion, one XP)', (() => { const a = must(setHabitDone(m.daily, id, '2026-01-05', true, MON)); return a.xp === 0 && Object.keys(a.daily.done).length === 1 && habitXp(a.daily) === 5; })());
  const sk = must(setHabitSkipped(d, id, '2026-01-05', true, MON));
  ok('skip: state skipped, no XP', habitState(sk.daily, sk.daily.habits[0], '2026-01-05') === 'skipped' && sk.xp === 0 && habitXp(sk.daily) === 0);
  ok('completing a skipped habit clears the skip; skipping a done one clears the completion', habitState(must(setHabitDone(sk.daily, id, '2026-01-05', true, MON)).daily, sk.daily.habits[0], '2026-01-05') === 'done' && habitState(must(setHabitSkipped(m.daily, id, '2026-01-05', true, MON)).daily, m.daily.habits[0], '2026-01-05') === 'skipped');
  ok('un-skip returns to open', habitState(must(setHabitSkipped(sk.daily, id, '2026-01-05', false, MON)).daily, sk.daily.habits[0], '2026-01-05') === 'open');
  ok('input data is never mutated', Object.keys(d.done).length === 0 && Object.keys(emptyDaily.done).length === 0 && emptyDaily.habits.length === 0);

  // ---- date limits, timezone ----
  ok('cannot complete a future day', (setHabitDone(d, id, '2026-01-06', true, MON) as any).error === 'future');
  ok('can backfill up to 7 days back, not 8', (() => { const w = withHabit(at(2025, 12, 20)); return setHabitDone(w.d, w.id, '2025-12-29', true, MON).ok && (setHabitDone(w.d, w.id, '2025-12-28', true, MON) as any).error === 'too_old'; })());
  const back = withHabit(at(2025, 12, 20));
  const bf = must(setHabitDone(back.d, back.id, '2026-01-03', true, MON));
  ok('past days can be marked but earn NO XP (no backfill farming)', bf.xp === 0 && habitXp(bf.daily) === 0 && habitState(bf.daily, bf.daily.habits[0], '2026-01-03') === 'done');
  ok('later marking the same past day still gives nothing', must(setHabitDone(bf.daily, back.id, '2026-01-03', true, TUE)).xp === 0);
  ok('addDays crosses month and year ends', addDays('2026-01-01', -1) === '2025-12-31' && addDays('2026-02-28', 1) === '2026-03-01' && addDays('2026-01-31', 1) === '2026-02-01');
  // date rollover at local midnight + different time zones
  const prevTz = process.env.TZ;
  const instant = Date.UTC(2026, 0, 5, 20, 0, 0);   // 2026-01-05 20:00 UTC
  process.env.TZ = 'Australia/Adelaide'; const adel = ymd(instant);          // already Jan 6 morning in Adelaide
  process.env.TZ = 'America/Los_Angeles'; const la = ymd(instant);           // still Jan 5 midday in LA
  process.env.TZ = 'Australia/Adelaide'; const lateNight = ymd(at(2026, 1, 5, 23, 59)), justAfter = ymd(at(2026, 1, 6, 0, 1));
  ok('same instant is a different local date in different time zones (Adelaide vs Los Angeles)', adel === '2026-01-06' && la === '2026-01-05');
  ok('the date flips exactly at local midnight', lateNight === '2026-01-05' && justAfter === '2026-01-06' && ymd(at(2026, 1, 5, 23, 59)) === dateStr(at(2026, 1, 5, 23, 59)));
  const trip = withHabit(at(2026, 1, 5, 9));                       // created and done in Adelaide on Jan 5
  const doneA = must(setHabitDone(trip.d, trip.id, '2026-01-05', true, at(2026, 1, 5, 9)));
  process.env.TZ = 'America/Los_Angeles';                           // phone flies to LA: it is still Jan 5 there at this instant
  ok('after changing time zone, past completions stay on the date they were made', habitState(doneA.daily, doneA.daily.habits[0], '2026-01-05') === 'done' && doneA.daily.done[`h|2026-01-05|${trip.id}`] === true);
  process.env.TZ = 'Pacific/Kiritimati';                           // +14: "today" can jump ahead; nothing is lost or duplicated
  const jumped = ymd(at(2026, 1, 5, 20)); ok('moving far east advances "today" without altering saved history', jumped >= '2026-01-05' && Object.keys(doneA.daily.done).length === 1);
  process.env.TZ = 'Australia/Adelaide';
  const dst1 = addDays('2026-04-04', 1), dst2 = addDays('2026-10-03', 1); ok('daylight-saving changeover days still advance by exactly one date', dst1 === '2026-04-05' && dst2 === '2026-10-04');
  if (prevTz === undefined) delete process.env.TZ; else process.env.TZ = prevTz;

  // ---- XP rules ----
  let big = emptyDaily; const idsH: string[] = [];
  for (let i = 0; i < 8; i++) { const x = must(saveHabit(big, { name: 'h' + i, days: all7 }, MON, gen)); big = x.daily; idsH.push(x.id!); }
  let total = 0; for (const hid of idsH) total += must((r = setHabitDone(big, hid, '2026-01-05', true, MON), big = (r as any).daily, r)).xp;
  ok('daily XP cap: 8 habits give at most 30 XP in one day (5,5,5,5,5,5,0,0)', total === DAILY_XP_CAP && habitXp(big) === 30);
  ok('a habit past the cap is still completed (just 0 XP) and cannot earn later that day', habitState(big, big.habits[7], '2026-01-05') === 'done' && must(setHabitDone(must(setHabitDone(big, idsH[7], '2026-01-05', false, MON)).daily, idsH[7], '2026-01-05', true, MON)).xp === 0);
  ok('the cap resets the next day', must(setHabitDone(big, idsH[0], '2026-01-06', true, TUE)).xp === HABIT_XP);
  ok('XP per day is recorded with the date so history can show it', Object.values(big.xp).every((e) => e.date === '2026-01-05' && e.kind === 'habit'));

  // ---- routines ----
  const rr = must(saveRoutine(emptyDaily, { name: '  Morning  ', window: 'morning', days: [0, 1, 2, 3, 4], steps: [{ id: '', text: ' Water ' }, { id: '', text: 'Stretch' }, { id: '', text: '   ' }] }, MON, gen));
  const R = rr.daily.routines[0], rid = rr.id!;
  ok('create routine: trimmed, blank steps dropped, ids assigned, order kept', R.name === 'Morning' && R.steps.map((s) => s.text).join() === 'Water,Stretch' && R.steps.every((s) => !!s.id) && R.window === 'morning');
  ok('multiple routines allowed; duplicate names not', (() => { const two = must(saveRoutine(rr.daily, { name: 'Evening', window: 'evening', days: all7, steps: [] }, MON, gen)); return two.daily.routines.length === 2 && !saveRoutine(two.daily, { name: 'evening', window: 'anytime', days: all7, steps: [] }, MON, gen).ok; })());
  ok('routine validation: name, days, window, step length, step count', !saveRoutine(emptyDaily, { name: '', window: 'morning', days: [0], steps: [] }, MON, gen).ok && !saveRoutine(emptyDaily, { name: 'a', window: 'morning', days: [], steps: [] }, MON, gen).ok && !saveRoutine(emptyDaily, { name: 'a', window: 'noon' as any, days: [0], steps: [] }, MON, gen).ok
    && !saveRoutine(emptyDaily, { name: 'a', window: 'morning', days: [0], steps: [{ id: 's', text: 'x'.repeat(81) }] }, MON, gen).ok && !saveRoutine(emptyDaily, { name: 'a', window: 'morning', days: [0], steps: Array.from({ length: MAX_STEPS + 1 }, (_, i) => ({ id: 's' + i, text: 't' })) }, MON, gen).ok);
  // step list editing
  let st = addStepTo([], 'One', gen); st = addStepTo(st, 'Two', gen); st = addStepTo(st, 'Three', gen); st = addStepTo(st, '   ', gen);
  ok('add steps (blank ignored), in order', st.map((s) => s.text).join() === 'One,Two,Three');
  ok('edit a step', editStepIn(st, st[1].id, 'Second').map((s) => s.text).join() === 'One,Second,Three');
  ok('delete a step', removeStepFrom(st, st[0].id).map((s) => s.text).join() === 'Two,Three');
  ok('reorder: move down / up, and the ends do nothing', moveStepIn(st, st[0].id, 1).map((s) => s.text).join() === 'Two,One,Three' && moveStepIn(st, st[2].id, -1).map((s) => s.text).join() === 'One,Three,Two' && moveStepIn(st, st[0].id, -1) === st && moveStepIn(st, st[2].id, 1) === st);
  ok('step limit is enforced', (() => { let s: any[] = []; for (let i = 0; i < 25; i++) s = addStepTo(s, 'x' + i, gen); return s.length === MAX_STEPS; })());
  const edited = must(saveRoutine(rr.daily, { id: rid, name: 'Morning', window: 'anytime', days: all7, steps: [R.steps[1], { id: '', text: 'New step' }, R.steps[0]] }, MON, gen));
  ok('saving an edited routine keeps ids, applies new order, window and days', edited.daily.routines[0].steps.map((s) => s.text).join() === 'Stretch,New step,Water' && edited.daily.routines[0].steps[0].id === R.steps[1].id && edited.daily.routines[0].window === 'anytime' && edited.daily.routines[0].days.length === 7);

  // routine checklist
  const [s1, s2] = R.steps; let rd = rr.daily;
  let t1 = must(toggleStep(rd, rid, s1.id, '2026-01-05', MON)); rd = t1.daily;
  ok('tick a step: partial, no XP yet', routineState(rd, R, '2026-01-05') === 'partial' && t1.xp === 0 && stepsDone(rd, R, '2026-01-05').length === 1 && t1.completed === false);
  let t2 = must(toggleStep(rd, rid, s2.id, '2026-01-05', MON)); const finished = t2.daily;
  ok('finishing the last step completes the routine and gives +10 XP once', t2.completed === true && t2.xp === ROUTINE_XP && routineState(finished, R, '2026-01-05') === 'done' && habitXp(finished) === 10 && xpByKind(finished).routine === 10);
  const untick = must(toggleStep(finished, rid, s2.id, '2026-01-05', MON)), retick = must(toggleStep(untick.daily, rid, s2.id, '2026-01-05', MON));
  ok('untick then retick the last step: no second routine XP', untick.xp === 0 && retick.xp === 0 && habitXp(retick.daily) === 10);
  ok('next scheduled day starts with an empty checklist (automatic reset)', stepsDone(finished, R, '2026-01-06').length === 0 && routineState(finished, R, '2026-01-06') === 'open' && routineState(finished, R, '2026-01-05') === 'done');
  const reset = must(resetRoutine(finished, rid, '2026-01-05', MON));
  ok('manual reset clears today\'s ticks but not earned XP, and re-finishing gives no extra', stepsDone(reset.daily, R, '2026-01-05').length === 0 && habitXp(reset.daily) === 10 && must(toggleStep(must(toggleStep(reset.daily, rid, s1.id, '2026-01-05', MON)).daily, rid, s2.id, '2026-01-05', MON)).xp === 0);
  ok('a routine with no steps can never be "complete"', !routineComplete(emptyDaily, { ...R, steps: [] }, '2026-01-05') && routineState(must(saveRoutine(emptyDaily, { name: 'Empty', window: 'anytime', days: all7, steps: [] }, MON, gen)).daily, { ...R, id: 'q', steps: [], createdAt: '2026-01-05', days: all7 }, '2026-01-05') !== 'done');
  ok('adding a step after finishing makes it "partial", never loses the XP', (() => { const more = must(saveRoutine(finished, { id: rid, name: 'Morning', window: 'morning', days: [0, 1, 2, 3, 4], steps: [...R.steps, { id: '', text: 'Extra' }] }, MON, gen)); return routineState(more.daily, more.daily.routines[0], '2026-01-05') === 'partial' && habitXp(more.daily) === 10; })());
  ok('ticks for a deleted step are ignored', (() => { const fewer = must(saveRoutine(finished, { id: rid, name: 'Morning', window: 'morning', days: [0, 1, 2, 3, 4], steps: [s1] }, MON, gen)).daily; return stepsDone(fewer, fewer.routines[0], '2026-01-05').length === 1; })());
  ok('cannot tick on unscheduled / future / too-old days, unknown steps or routines', (toggleStep(rd, rid, s1.id, '2026-01-10', SAT) as any).error === 'not_scheduled' && (toggleStep(rd, rid, s1.id, '2026-01-06', MON) as any).error === 'future' && (toggleStep(rd, rid, 'zzz', '2026-01-05', MON) as any).error === 'step_not_found' && !toggleStep(rd, 'nope', s1.id, '2026-01-05', MON).ok);
  ok('skipping a routine: state skipped, no XP; ticking a step clears the skip', (() => { const s = must(setRoutineSkipped(rr.daily, rid, '2026-01-05', true, MON)); return routineState(s.daily, R, '2026-01-05') === 'skipped' && s.xp === 0 && routineState(must(toggleStep(s.daily, rid, s1.id, '2026-01-05', MON)).daily, R, '2026-01-05') === 'partial'; })());
  ok('deleting a routine: gone from today, history kept, XP kept, no new XP', (() => { const dl = must(deleteRoutine(finished, rid, TUE)); return todayItems(dl.daily, '2026-01-06').routines.length === 0 && routineState(dl.daily, dl.daily.routines[0], '2026-01-05') === 'done' && habitXp(dl.daily) === 10 && dl.xp === 0; })());
  ok('"when they appear": morning routines before 3 pm, evening from 3 pm, any-time always', (() => { let x = emptyDaily; for (const [n, w] of [['M', 'morning'], ['E', 'evening'], ['A', 'anytime']] as const) x = must(saveRoutine(x, { name: n, window: w, days: all7, steps: [{ id: '', text: 's' }] }, MON, gen)).daily;
    const names = (h: number) => todayItems(x, '2026-01-05', h).routines.map((q) => q.name).join(''); return names(8) === 'MA' && names(14) === 'MA' && names(15) === 'EA' && names(21) === 'EA' && todayItems(x, '2026-01-05').routines.length === 3; })());

  // ---- daily progress ----
  let pd = emptyDaily; const a = must(saveHabit(pd, { name: 'A', days: all7 }, MON, gen)); const b = must(saveHabit(a.daily, { name: 'B', days: all7 }, MON, gen)); const c = must(saveHabit(b.daily, { name: 'C', days: [1] }, MON, gen));
  const pr0 = dayProgress(c.daily, '2026-01-05');
  ok('progress: 2 scheduled today (C is Tuesday only), 0 done, 2 remaining, 0%', pr0.total === 2 && pr0.done === 0 && pr0.remaining === 2 && pr0.pct === 0);
  pd = must(setHabitDone(c.daily, a.id!, '2026-01-05', true, MON)).daily; pd = must(setHabitSkipped(pd, b.id!, '2026-01-05', true, MON)).daily;
  const pr1 = dayProgress(pd, '2026-01-05');
  ok('progress: done vs remaining; skipped items are neither done nor remaining and do not drag the percentage down', pr1.done === 1 && pr1.skipped === 1 && pr1.remaining === 0 && pr1.pct === 1);
  ok('empty state: no habits or routines gives total 0 and 0%', dayProgress(emptyDaily, '2026-01-05').total === 0 && dayProgress(emptyDaily, '2026-01-05').pct === 0);
  ok('home progress with an hour only counts the routines shown at that hour', (() => { const x = must(saveRoutine(emptyDaily, { name: 'Eve', window: 'evening', days: all7, steps: [{ id: '', text: 's' }] }, MON, gen)).daily; return dayProgress(x, '2026-01-05', 9).total === 0 && dayProgress(x, '2026-01-05', 18).total === 1; })());

  // ---- history ----
  let hd = emptyDaily; const H1 = must(saveHabit(hd, { name: 'Daily', days: all7 }, at(2026, 1, 1), gen)); const H2 = must(saveHabit(H1.daily, { name: 'MWF', days: [0, 2, 4] }, at(2026, 1, 1), gen));
  hd = H2.daily;
  hd = must(setHabitDone(hd, H1.id!, '2026-01-02', true, MON)).daily; hd = must(setHabitSkipped(hd, H1.id!, '2026-01-03', true, MON)).daily;
  hd = must(setHabitDone(hd, H1.id!, '2026-01-05', true, MON)).daily; hd = must(setHabitDone(hd, H2.id!, '2026-01-05', true, MON)).daily;
  const states = (date: string) => dayEntries(hd, date).map((e) => `${e.name}:${e.state}`).join(' ');
  ok('history day detail shows done, skipped, open and not-scheduled apart', states('2026-01-02') === 'Daily:done MWF:open' && states('2026-01-03') === 'Daily:skipped MWF:off' && states('2026-01-04') === 'Daily:open MWF:off' && states('2026-01-05') === 'Daily:done MWF:done');
  ok('days before a habit existed show nothing for it', dayEntries(hd, '2025-12-31').length === 0);
  const cell = (date: string) => dayCell(hd, date, MON).cell;
  ok('calendar cells: complete, all-skipped, open (not marked, NOT a failure), none, future', cell('2026-01-02') === 'some' && cell('2026-01-03') === 'skipped' && cell('2026-01-04') === 'open' && cell('2025-12-31') === 'none' && cell('2026-01-09') === 'future' && cell('2026-01-05') === 'complete');
  ok('a day with only some items done is "some"; skipped + done counts as complete', dayCell(must(setHabitSkipped(must(setHabitDone(H2.daily, H1.id!, '2026-01-05', true, MON)).daily, H2.id!, '2026-01-05', true, MON)).daily, '2026-01-05', MON).cell === 'complete' && dayCell(must(setHabitDone(H2.daily, H1.id!, '2026-01-05', true, MON)).daily, '2026-01-05', MON).cell === 'some');
  ok('month grid has the right number of days', monthDays(2026, 1).length === 28 && monthDays(2024, 1).length === 29 && monthDays(2026, 0)[0] === '2026-01-01' && monthDays(2026, 11)[30] === '2026-12-31');
  const mt = monthTotals(hd, 2026, 0); ok('month totals are plain counts (check-ins, routines, skipped), nothing about "missed"', mt.habitCheckIns === 3 && mt.skipped === 1 && mt.routinesDone === 0 && !('missed' in mt));
  ok('routine history is included in day entries and month totals', (() => { const q = must(saveRoutine(hd, { name: 'Morn', window: 'morning', days: all7, steps: [{ id: 's1', text: 'a' }] }, MON, gen)); const z = must(toggleStep(q.daily, q.id!, 's1', '2026-01-05', MON)).daily; return dayEntries(z, '2026-01-05').some((e) => e.kind === 'routine' && e.state === 'done' && e.steps === '1 of 1 steps') && monthTotals(z, 2026, 0).routinesDone === 1; })());

  // ---- achievements, XP totals, workouts unaffected ----
  ok('no achievements before any habit is done', dailyAchievements(emptyDaily).length === 0 && dailyAchievements(undefined).length === 0);
  ok('First Habit Check-in unlocks on the first completion', dailyAchievements(hd).join() === 'first_habit');
  let hb = withHabit(at(2025, 12, 1)); let hbd = hb.d; const marks = ['2026-01-05', '2026-01-04', '2026-01-03', '2026-01-02', '2026-01-01', '2025-12-31', '2025-12-30', '2025-12-29'];
  for (let i = 0; i < 4; i++) { const x = must(saveHabit(hbd, { name: 'M' + i, days: all7 }, at(2025, 12, 1), gen)); hbd = x.daily; for (const dt of marks) hbd = must(setHabitDone(hbd, x.id!, dt, true, MON)).daily; }
  ok('Habit Builder unlocks at 20 total check-ins (32 marked here), not at 19', dailyAchievements(hbd).includes('habit_builder') && !dailyAchievements({ ...hbd, done: Object.fromEntries(Object.keys(hbd.done).slice(0, 19).map((k) => [k, true as const])) }).includes('habit_builder'));
  ok('Routine Complete unlocks only when every step is done', !dailyAchievements(rd).includes('first_routine') && dailyAchievements(finished).includes('first_routine'));
  ok('achievements list includes the three new ones with names, descriptions and icons', ['first_habit', 'habit_builder', 'first_routine'].every((x) => { const a = ACHIEVEMENTS.find((q) => q.id === x); return !!a && !!a.name && !!a.desc && !!a.icon; }));
  ok('no achievement mentions streaks or deadlines', !ACHIEVEMENTS.some((a) => /streak|every day|in a row|consecutive|missed/i.test(a.name + ' ' + a.desc)));

  const wk: any = { id: 'w1', startedAt: MON, endedAt: MON + 600000, name: 'Upper', status: 'completed', plannedSets: 3, exercises: [{ id: 'pushup', name: 'Push-ups', sets: [1, 2, 3].map((n) => ({ exerciseId: 'pushup', set: n, reps: 12 })) }] };
  const base: any = { ...empty, daily: finished };                      // 10 habit/routine XP already earned
  const wres = applyWorkout(base, wk)!;
  ok('workout XP is unchanged by habits (3 sets x5 + 50 = 65)', wres.result.record.xp === 65 && xpBreakdown(wres.data).workouts === 65);
  ok('workout XP and habit/routine XP are reported separately and add up', (() => { const b2 = xpBreakdown(wres.data); return b2.workouts === 65 && b2.routines === 10 && b2.habits === 0 && xpTotal(wres.data) === 75; })());
  ok('level uses the combined XP (95 workout + 10 habit crosses level 2 at 100)', (() => { const big2: any = { ...empty, daily: finished, workouts: [{ ...wres.result.record, xp: 90 }] }; return levelInfo(xpTotal(big2)).level === 2 && levelInfo(90).level === 1; })());
  ok('coach history reports workout XP and habit XP separately', (() => { const h2: any = coachHistory(wres.data); return h2.workoutXp === 65 && h2.habitAndRoutineXp === 10 && h2.totalXp === 75; })());
  ok('old saved data without a daily section still works', xpTotal({ workouts: [] } as any) === 0 && habitXp(undefined) === 0 && buildContext({ ...empty, daily: undefined } as any).history.completedWorkouts === 'not recorded yet');

  // ---- starters ----
  ok('starter habits include reading, journaling, stretching, tidying and screen breaks, with no targets or numbers', ['Read', 'Journal', 'Stretch', 'Tidy a space', 'Take a break from screens'].every((n) => STARTER_HABITS.some((s) => s.name === n)) && !STARTER_HABITS.some((s) => /\d|calorie|weigh|diet|sleep|hours?|minutes?/i.test(s.name + ' ' + s.description)));
  ok('starter routines are valid and can be saved as they are', STARTER_ROUTINES.every((s) => saveRoutine(emptyDaily, { name: s.name, window: s.window, days: all7, steps: s.steps.map((t) => ({ id: '', text: t })) }, MON, gen).ok));
  ok('starter text avoids guilt and pressure wording', !/must|should|never miss|streak|failure|lazy|guilt|punish/i.test(JSON.stringify([STARTER_HABITS, STARTER_ROUTINES])));

  // ---- persistence (the store saves the whole Data object as JSON and restores it with { ...empty, ...saved }) ----
  const full: any = { ...empty, daily: finished };
  const restored: any = { ...empty, ...JSON.parse(JSON.stringify(full)) };
  ok('after an app restart (JSON save + restore) habits, routines, ticks, skips and the XP ledger are all intact', JSON.stringify(restored.daily) === JSON.stringify(finished) && routineComplete(restored.daily, restored.daily.routines[0], '2026-01-05') && habitXp(restored.daily) === 10);
  ok('after a restart the once-only XP rule still holds (ledger restored)', must(toggleStep(must(toggleStep(restored.daily, rid, s2.id, '2026-01-05', MON)).daily, rid, s2.id, '2026-01-05', MON)).xp === 0);
  const oldSave: any = { ...empty, ...JSON.parse(JSON.stringify({ username: 'Sam', onboarded: true })) };
  ok('an older save made before habits existed loads with an empty habits section (nothing lost, nothing broken)', oldSave.username === 'Sam' && oldSave.daily.habits.length === 0 && dayProgress(oldSave.daily, '2026-01-05').total === 0);
  const store = src('src/store/index.tsx');
  ok('store keeps daily data in the same saved + cloud-synced object as the rest of the profile (static check)', /daily: emptyDaily/.test(store) && /AsyncStorage\.setItem\(KEY, JSON\.stringify\(data\)\)/.test(store) && /syncOnce\(io, dataRef\.current/.test(store) && /from\('profiles'\)\.update\(\{ data: payload/.test(store) && /dailyAction/.test(store));
  ok('dailyAction applies changes synchronously from the latest data, so double taps cannot double-count (static check)', /dataRef\.current = next; setData\(next\)/.test(store) && /if \(!r\.ok\) return r;/.test(store));
  // Regression (found on the emulator, 2026-12-20): set() used a React updater and left dataRef stale, so onboarding's
  // set({ onboarded: true }) followed by activateProgramme() in the same tap was overwritten and setup never finished.
  ok('set() updates dataRef at once, so a following action in the same tap builds on it (static check)', /const set = \([^)]*\) => \{ const next = \{ \.\.\.dataRef\.current, \.\.\.stripProgramme\(p\) \}; dataRef\.current = next; setData\(next\); \}/.test(store) && !/setData\(\(/.test(store));
  ok('habit achievements are stored once with a date, never removed (static check)', /fresh = dailyAchievements\(r\.daily\)\.filter\(\(id\) => !cur\.achievements\[id\]\)/.test(store));

  // ---- coach context from habits ----
  const ctxNone: any = buildContext({ ...empty, goals: [], equipment: [], reminders: [], limitations: '', customGoal: '', preferences: '', age: '30', heightCm: '' } as any);
  ok('coach context says "none set up" when there are no habits (never invents any)', ctxNone.habitsAndRoutines === 'none set up');
  const cx: any = buildContext({ ...empty, daily: finished, goals: [], equipment: [], reminders: [], limitations: '', customGoal: '', preferences: '', age: '30', heightCm: '' } as any);
  ok('coach context lists real routines, with no per-day shaming data', typeof cx.habitsAndRoutines === 'object' && cx.habitsAndRoutines.routines[0].name === 'Morning' && cx.habitsAndRoutines.routines[0].steps === 2 && !JSON.stringify(cx.habitsAndRoutines).match(/miss|fail|streak/i));
  const manyD = (() => { let x: Daily = emptyDaily; for (let i = 0; i < 12; i++) x = must(saveHabit(x, { name: 'Habit number ' + i, description: 'd', days: all7 }, MON, gen)).daily; for (let i = 0; i < 8; i++) x = must(saveRoutine(x, { name: 'Routine ' + i, window: 'anytime', days: all7, steps: [{ id: '', text: 'a' }] }, MON, gen)).daily; return x; })();
  const cBig: any = buildContext({ ...empty, daily: manyD, goals: ['Build strength', 'Improve fitness'], equipment: ['Dumbbells', 'Pull-up bar'], reminders: [], limitations: 'x'.repeat(300), customGoal: '', preferences: 'y'.repeat(300), age: '30', heightCm: '', workouts: [], programme: null } as any);
  ok('coach context with 12 habits and 8 routines still fits the server size limit', JSON.stringify(cBig).length < 12000 && cBig.habitsAndRoutines.habits.length === 12);
  ok('server prompt tells the coach to be gentle about habits and set no rigid targets (static check)', /never shame or pressure anyone about unmarked or skipped days/.test(src('supabase/functions/coach/handler.ts')));

  // ---- screens (static checks; the screens themselves need a phone) ----
  const hub = src('src/screens/HabitsHub.tsx'), home = src('src/screens/HomeScreen.tsx'), prog = src('src/screens/ProgressScreen.tsx'), tdy = src('src/lib/useToday.ts');
  ok('hub has Today, Habits, Routines and History tabs', ["'today', 'Today'", "'habits', 'Habits'", "'routines', 'Routines'", "'history', 'History'"].every((x) => hub.includes(x)));
  ok('hub covers add/edit/delete habits, routine step add/edit/delete/reorder, skip, reset, calendar', /saveHabit/.test(hub) && /deleteHabit/.test(hub) && /deleteRoutine/.test(hub) && /addStepTo/.test(hub) && /editStepIn/.test(hub) && /removeStepFrom/.test(hub) && /moveStepIn/.test(hub) && /setHabitSkipped/.test(hub) && /resetRoutine/.test(hub) && /dayCell/.test(hub) && /dayEntries/.test(hub));
  ok('hub shows done / skipped / not marked / not scheduled apart, and workout XP apart from habit XP', ['Completed', 'Skipped', 'Not marked', 'Not scheduled', 'Habit and routine XP', 'Workout XP'].every((x) => hub.includes(x)));
  ok('hub has an empty state with starter ideas and past-day notice about XP', /Nothing here yet/.test(hub) && /STARTER_HABITS/.test(hub) && /past days do not earn XP/.test(hub));
  ok('Home dashboard shows progress, habits, relevant routines (by hour), an empty state and opens the hub', /dayProgress\(daily, day, new Date\(\)\.getHours\(\)\)/.test(home) && /No habits yet/.test(home) && /HabitsHub/.test(home) && /Habits & routines/.test(home));
  ok('Progress shows XP split by workouts, habits and routines, and opens habit history', /xpBreakdown/.test(prog) && /Habit history/.test(prog) && />Workouts</.test(prog) && />Habits</.test(prog) && />Routines</.test(prog));
  ok('the date is re-checked every 30 s and on returning to the app, so midnight and time-zone changes are picked up (static check)', /setInterval\(check, 30000\)/.test(tdy) && /AppState\.addEventListener/.test(tdy));
  ok('no guilt, streak or pressure wording anywhere in the habit screens', !/streak|\bmissed\b|overdue|lazy|punish|guilt|\bbehind\b|don't break|keep it up or/i.test(hub + home.replace(/Habits & routines/g, '')));
  ok('wording reassures: unmarked days are not failures, skipping is okay', /not failures/.test(hub) && /Skipping is always okay/.test(hub) && /completely fine/.test(hub));
  ok('Train, Coach and workout XP code were not touched by habits (workout save path still idempotent)', applyWorkout(wres.data, wk) === null);
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
