import * as fs from 'fs';
import * as path from 'path';
import { saveEntry, deleteEntry, entriesOn, datesWithEntries, searchEntries, promptFor, PROMPTS, MOODS, MAX_TEXT, type Entry } from '../src/lib/journal';
import { PATTERNS, DURATIONS, initial, reduce, phaseAt, scaleAt, remainingMs, totalMs, patternOf, type Session, type Ev } from '../src/lib/breathing';
import { exerciseRecords, byCategory, recordsIn, latestRecords, fmtValue, categoryName } from '../src/lib/records';
import { clean, defaultVoice, speechOptions, speakable, lineFor, pickVoices, PREVIEW, STYLE, NAMES, type Moment } from '../src/lib/voice';
import { cloudPayload, buildExport, isLocalKey } from '../src/lib/privacy';
import { applyWorkout } from '../src/lib/progress';
import { buildContext } from '../src/lib/coachLogic';
import { coachHistory } from '../src/lib/progress';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f)).toString();
let k = 0; const gen = () => `e${++k}`;
const T = 1_700_000_000_000;
const must = (r: any) => { if (!r.ok) throw new Error('expected ok: ' + r.error); return r; };

(async () => {
  // ================= JOURNAL =================
  let r = must(saveEntry([], { date: '2026-01-05', kind: 'reflection', prompt: 'What went well today?', text: '  Finished my workout.  ', mood: 4 }, T, gen));
  const e0: Entry = r.entries[0];
  ok('create a reflection: trimmed text, prompt, mood, dates, stable id', e0.text === 'Finished my workout.' && e0.prompt === 'What went well today?' && e0.mood === 4 && e0.createdAt === T && e0.updatedAt === T && e0.id === r.id);
  ok('gratitude entries and plain notes work; mood is optional', must(saveEntry([], { date: '2026-01-05', kind: 'gratitude', text: 'My friends', prompt: 'What are you grateful for today?' }, T, gen)).entries[0].mood === undefined && must(saveEntry([], { date: '2026-01-05', kind: 'note', text: 'Remember to stretch' }, T, gen)).entries[0].kind === 'note');
  ok('a mood on its own is a valid entry (no text required)', must(saveEntry([], { date: '2026-01-05', kind: 'note', text: '', mood: 3 }, T, gen)).entries[0].mood === 3);
  const bad = (d: any, err: string) => { const x: any = saveEntry([], { date: '2026-01-05', kind: 'note', text: 'x', ...d }, T, gen); return !x.ok && x.error === err; };
  ok('rejects: nothing written and no mood', bad({ text: '   ' }, 'empty'));
  ok('rejects: over the length limit, impossible dates, bad mood, bad type', bad({ text: 'x'.repeat(MAX_TEXT + 1) }, 'too_long') && bad({ date: '2026-02-30' }, 'bad_date') && bad({ date: '5/1/2026' }, 'bad_date') && bad({ date: '' }, 'bad_date') && bad({ mood: 6 }, 'bad_mood') && bad({ mood: 0 }, 'bad_mood') && bad({ kind: 'diary' }, 'bad_kind'));
  ok('text exactly at the limit is accepted', saveEntry([], { date: '2026-01-05', kind: 'note', text: 'x'.repeat(MAX_TEXT) }, T, gen).ok);
  const ed = must(saveEntry(r.entries, { id: e0.id, date: '2026-01-05', kind: 'gratitude', text: 'Edited', mood: undefined }, T + 5000, gen));
  ok('edit keeps id and creation time, changes content, updates the edit time, adds no duplicate', ed.entries.length === 1 && ed.entries[0].id === e0.id && ed.entries[0].createdAt === T && ed.entries[0].updatedAt === T + 5000 && ed.entries[0].text === 'Edited' && ed.entries[0].mood === undefined && ed.entries[0].kind === 'gratitude');
  ok('editing an unknown entry fails and changes nothing', (saveEntry(r.entries, { id: 'nope', date: '2026-01-05', kind: 'note', text: 'x' }, T, gen) as any).error === 'not_found' && r.entries.length === 1);
  const del = must(deleteEntry(r.entries, e0.id));
  ok('delete removes the entry for good; unknown ids fail; input untouched', del.entries.length === 0 && (deleteEntry(r.entries, 'zzz') as any).error === 'not_found' && r.entries.length === 1);
  let L: Entry[] = []; for (const [d, kind, text, t] of [['2026-01-05', 'reflection', 'Great Workout today', T], ['2026-01-05', 'gratitude', 'Thankful for sleep', T + 1], ['2026-01-06', 'note', 'Buy protein oats', T + 2], ['2026-01-03', 'reflection', 'Felt tired, rested', T + 3]] as const) L = must(saveEntry(L, { date: d, kind, text, prompt: kind === 'reflection' ? 'What did you learn?' : undefined }, t, gen)).entries;
  ok('entries on a date come back oldest first', entriesOn(L, '2026-01-05').map((e) => e.text).join('|') === 'Great Workout today|Thankful for sleep' && entriesOn(L, '2026-02-01').length === 0);
  ok('calendar marks only dates that have entries', [...datesWithEntries(L)].sort().join() === '2026-01-03,2026-01-05,2026-01-06');
  ok('search is case-insensitive and finds words inside entries', searchEntries(L, 'workout').length === 1 && searchEntries(L, 'WORKOUT')[0].text.includes('Workout') && searchEntries(L, 'protein')[0].kind === 'note');
  ok('search also checks the prompt text; blank search returns everything newest first', searchEntries(L, 'what did you learn').length === 2 && searchEntries(L, '').map((e) => e.date).join() === '2026-01-06,2026-01-05,2026-01-05,2026-01-03' && searchEntries(L, '   ').length === 4);
  ok('search can be narrowed by type, and finds nothing for unknown words', searchEntries(L, '', 'gratitude').length === 1 && searchEntries(L, 'tired', 'note').length === 0 && searchEntries(L, 'zzzz').length === 0 && searchEntries(L, '', 'all').length === 4);
  ok('prompts include the ones asked for and wrap around safely', ['What went well today?', 'What did you learn?', 'What would you like to improve?', 'What are you grateful for?', 'What is one thing you are proud of?'].every((p) => PROMPTS.includes(p)) && promptFor(0) === PROMPTS[0] && promptFor(PROMPTS.length) === PROMPTS[0] && promptFor(-1) === PROMPTS[PROMPTS.length - 1]);
  ok('mood scale has 5 friendly options and no diagnosis wording', MOODS.length === 5 && !/depress|anxi|disorder|diagnos/i.test(JSON.stringify(MOODS)));
  ok('journal wording is supportive and not a therapy claim (static check)', /not therapy or medical advice/.test(src('src/screens/Journal.tsx')) && /talk to someone you trust/.test(src('src/screens/Journal.tsx')) && !/streak|missed|failed|overdue/i.test(src('src/screens/Journal.tsx')));
  ok('journal screens: create, edit, delete with confirmation, search, calendar, empty states (static check)', ['Save entry', 'Save changes', 'Delete this entry for good', 'Search your entries', 'No entries yet', 'Nothing found', 'datesWithEntries', 'Another prompt'].every((x) => src('src/screens/Journal.tsx').includes(x)));

  // ---- journal privacy ----
  const secret = 'MY-VERY-PRIVATE-THOUGHT-93412';
  const withJ: any = { ...empty, journal: must(saveEntry([], { date: '2026-01-05', kind: 'note', text: secret }, T, gen)).entries, journalSync: false, goals: [], equipment: [], limitations: '', customGoal: '', preferences: '', age: '30', heightCm: '' };
  ok('the AI coach context never contains journal text', !JSON.stringify(buildContext(withJ)).includes(secret) && !JSON.stringify(coachHistory(withJ)).includes(secret));
  ok('journal is not synced to the cloud unless the user turns journal sync on', !JSON.stringify(cloudPayload(withJ)).includes(secret) && cloudPayload(withJ).journal.length === 0 && JSON.stringify(cloudPayload({ ...withJ, journalSync: true })).includes(secret));
  ok('the sync payload keeps everything else when the journal is withheld', cloudPayload(withJ).username === withJ.username && cloudPayload(withJ).workouts === withJ.workouts);
  ok('no code path sends the journal to the coach, friends or any function (static check)', !/journal/i.test(src('src/lib/coachApi.ts')) && !/journal/i.test(src('supabase/functions/coach/handler.ts')) && !/journal/.test(src('src/lib/coachLogic.ts').replace(/\/\/.*/g, '')));
  ok('cloud upload goes through cloudPayload and respects the sync switch (static check)', /cloudPayload\(m\.data, remote\?\.journal\)/.test(src('src/lib/sync.ts')) && /!data\.cloudSync/.test(src('src/store/index.tsx')) && /!dataRef\.current\.cloudSync/.test(src('src/store/index.tsx')));
  ok('the journal sync setting defaults to on but is user-controllable and cloud sync can be turned off (static check)', empty.journalSync !== undefined && /Keep on this phone only/.test(src('src/screens/Journal.tsx')) && /Cloud sync off/.test(src('src/screens/SettingsPanels.tsx')));

  // ---- export / deletion ----
  const ex = JSON.parse(buildExport({ ...withJ, journalSync: true } as any, { email: 'a@b.c', exportedAt: T }));
  ok('export is valid JSON with the app, date, account and the whole data (including the journal), and no secrets', ex.app === 'FITSMEN' && ex.account === 'a@b.c' && ex.data.journal[0].text === secret && !/access_token|refresh_token|password|service_role|api[_-]?key|COACH_API/i.test(JSON.stringify(ex)));
  ok('local-mode export works with no account', JSON.parse(buildExport(withJ, { email: null, exportedAt: T })).account === null);
  ok('only FITSMEN\'s own storage keys are wiped', isLocalKey('fitsmen:v1') && isLocalKey('fitsmen:chats:abc') && isLocalKey('fitsmen:snooze') && !isLocalKey('supabase.auth.token') && !isLocalKey('other:v1'));
  const dc = src('src/lib/dataControl.ts');
  ok('local wipe removes the keys, cancels scheduled reminders and stops speech (static check)', /multiRemove\(keys\)/.test(dc) && /cancelAllScheduledNotificationsAsync/.test(dc) && /stopSpeaking\(\)/.test(dc));
  ok('cloud deletion and account deletion are separate, confirmed steps; admin key stays on the server (static check)', /deleteCloudRow/.test(src('src/screens/SettingsPanels.tsx')) && /Yes, delete my account/.test(src('src/screens/SettingsPanels.tsx')) && /SUPABASE_SERVICE_ROLE_KEY/.test(src('supabase/functions/delete-account/index.ts')) && !/SERVICE_ROLE/.test([dc, src('src/lib/supabase.ts'), src('src/store/index.tsx')].join('')));
  ok('delete-account verifies the caller\'s own token and only deletes that user (static check)', /auth\.getUser\(token\)/.test(src('supabase/functions/delete-account/index.ts')) && /deleteUser\(data\.user\.id\)/.test(src('supabase/functions/delete-account/index.ts')));
  ok('deleting the account row cascades (profiles references auth.users on delete cascade)', /references auth\.users on delete cascade/.test(src('supabase/schema.sql')));

  // ================= BREATHING =================
  const go = (s: Session, ...es: Ev[]) => es.reduce(reduce, s);
  const S0 = initial('easy', 1); const t0 = 1_000_000;
  ok('starts idle with a chosen pattern and length; no holds in any pattern (only in and out)', S0.status === 'idle' && PATTERNS.every((p) => Object.keys(p).filter((x) => /hold/i.test(x)).length === 0 && p.inhale >= 4 && p.exhale >= 4) && DURATIONS.join() === '1,2,3,5');
  ok('time only counts while running', (() => { const a = go(S0, { t: 'start', now: t0 }, { t: 'tick', now: t0 + 5000 }); return a.status === 'running' && a.elapsedMs === 5000; })());
  ok('pause stops the clock; time spent paused is never counted; resume continues', (() => { const a = go(S0, { t: 'start', now: t0 }, { t: 'tick', now: t0 + 5000 }, { t: 'pause', now: t0 + 5000 }, { t: 'tick', now: t0 + 60000 }); const b = go(a, { t: 'resume', now: t0 + 60000 }, { t: 'tick', now: t0 + 62000 }); return a.status === 'paused' && a.elapsedMs === 5000 && b.status === 'running' && b.elapsedMs === 7000; })());
  ok('reaching the chosen length finishes the session and never overshoots', (() => { const f = go(S0, { t: 'start', now: t0 }, { t: 'tick', now: t0 + 59000 }, { t: 'tick', now: t0 + 61000 }); const g = go(S0, { t: 'start', now: t0 }, { t: 'tick', now: t0 + 600000 }); return f.status === 'finished' && f.elapsedMs === 60000 && g.status === 'finished' && g.elapsedMs === totalMs(S0) && remainingMs(g) === 0; })());
  ok('the user can stop at any time (while running or paused); nothing forces them to finish', (() => { const a = go(S0, { t: 'start', now: t0 }, { t: 'tick', now: t0 + 3000 }, { t: 'stop', now: t0 + 3000 }); const b = go(S0, { t: 'start', now: t0 }, { t: 'pause', now: t0 + 2000 }, { t: 'stop', now: t0 + 9000 }); return a.status === 'stopped' && a.elapsedMs === 3000 && b.status === 'stopped' && b.elapsedMs === 2000; })());
  ok('events in the wrong state do nothing (no double start, no resume when running, ticks when idle)', go(S0, { t: 'tick', now: t0 }).elapsedMs === 0 && go(S0, { t: 'pause', now: t0 }).status === 'idle' && go(S0, { t: 'stop', now: t0 }).status === 'idle' && go(S0, { t: 'start', now: t0 }, { t: 'start', now: t0 + 9999 }).startedAt === t0 && go(S0, { t: 'start', now: t0 }, { t: 'resume', now: t0 + 5 }).status === 'running' && go(S0, { t: 'resume', now: t0 }).status === 'idle');
  ok('pattern and length can only be changed before starting; invalid values are ignored', go(S0, { t: 'pattern', id: 'soft' }).patternId === 'soft' && go(S0, { t: 'minutes', m: 5 }).minutes === 5 && go(S0, { t: 'pattern', id: 'nope' }).patternId === 'easy' && go(S0, { t: 'minutes', m: 7 }).minutes === 1 && go(S0, { t: 'start', now: t0 }, { t: 'pattern', id: 'soft' }).patternId === 'easy' && go(S0, { t: 'start', now: t0 }, { t: 'minutes', m: 5 }).minutes === 1);
  ok('reset returns to idle, keeping the chosen pattern and length', (() => { const a = go(initial('soft', 3), { t: 'start', now: t0 }, { t: 'tick', now: t0 + 9000 }, { t: 'reset' }); return a.status === 'idle' && a.elapsedMs === 0 && a.patternId === 'soft' && a.minutes === 3; })());
  const P = patternOf('easy');
  ok('breath phases: 4 s in, then 6 s out, then repeat', phaseAt(P, 0).phase === 'inhale' && phaseAt(P, 3999).phase === 'inhale' && phaseAt(P, 4000).phase === 'exhale' && phaseAt(P, 9999).phase === 'exhale' && phaseAt(P, 10000).phase === 'inhale' && phaseAt(P, 10000).cycle === 1);
  ok('seconds left count down within a phase', phaseAt(P, 0).secondsLeft === 4 && phaseAt(P, 3500).secondsLeft === 1 && phaseAt(P, 4000).secondsLeft === 6 && phaseAt(P, 9500).secondsLeft === 1);
  ok('the circle grows while breathing in and shrinks while breathing out, between 0.55 and 1', (() => { const v = [0, 1000, 2000, 3000, 3999].map((t) => scaleAt(phaseAt(P, t))), w = [4000, 6000, 8000, 9999].map((t) => scaleAt(phaseAt(P, t))); return v.every((x, i) => i === 0 || x > v[i - 1]) && w.every((x, i) => i === 0 || x < w[i - 1]) && [...v, ...w].every((x) => x >= 0.55 && x <= 1.0001) && Math.abs(scaleAt(phaseAt(P, 0)) - 0.55) < 1e-9; })());
  ok('a long session stays consistent over many ticks (60 ticks of 1 s = 60 s)', (() => { let s = go(S0, { t: 'start', now: t0 }); for (let i = 1; i <= 60; i++) s = reduce(s, { t: 'tick', now: t0 + i * 1000 }); return s.status === 'finished' && s.elapsedMs === 60000; })());
  const br = src('src/screens/Breathing.tsx');
  ok('the timer only runs while a session is running and is always cleaned up; closing resets (static check)', /if \(s\.status !== 'running'\) return;/.test(br) && /clearInterval\(timer\.current\)/.test(br) && /\[s\.status\]/.test(br) && /if \(!visible\) dispatch\(\{ t: 'reset' \}\)/.test(br));
  ok('breathing screen: pause, resume, finish now, safety line, gentle completion, no breath-hold text (static check)', ['Pause', 'Resume', 'Finish now', 'dizzy or uncomfortable', 'Well done', 'That is okay'].every((x) => br.includes(x)) && !/hold your breath|hold for|retention/i.test(br + JSON.stringify(PATTERNS)));

  // ================= RECORDS (PR Zone) =================
  const set = (id: string, name: string, vals: { reps?: number; seconds?: number; source?: 'camera' | 'manual' }[]) => ({ id, name, sets: vals.map((v, i) => ({ exerciseId: id, set: i + 1, ...v })) });
  const wk = (id: string, day: number, status: 'completed' | 'partial', exs: any[]): any => ({ id, startedAt: T + day * 86400000, endedAt: T + day * 86400000 + 600000, date: `2026-01-${String(day + 1).padStart(2, '0')}`, name: `Workout ${day}`, status, plannedSets: 3, programmeDay: undefined, exercises: exs, durationSec: 600, setsCompleted: exs.reduce((a, e) => a + e.sets.length, 0), xp: 0, prs: [] });
  const W = [
    wk('w1', 1, 'completed', [set('pushup', 'Push-ups', [{ reps: 10 }, { reps: 9 }]), set('plank', 'Plank', [{ seconds: 30 }])]),
    wk('w2', 3, 'completed', [set('pushup', 'Push-ups', [{ reps: 12, source: 'camera' }, { reps: 12, source: 'camera' }])]),
    wk('w3', 5, 'completed', [set('pushup', 'Push-ups', [{ reps: 12 }]), set('plank', 'Plank', [{ seconds: 45 }])]),
    wk('w4', 7, 'partial', [set('pushup', 'Push-ups', [{ reps: 15 }]), set('custom:facepull', 'Face pulls', [{ reps: 12 }])]),
  ];
  const R = exerciseRecords(W); const push = R.find((x) => x.id === 'pushup')!, plank = R.find((x) => x.id === 'plank')!;
  ok('best set per exercise, from saved sets only', push.best.value === 15 && plank.best.value === 45 && plank.unit === 's' && push.unit === 'reps' && R.length === 3);
  ok('the first time you do something is a starting point, not a personal record', push.history[0].isRecord === false && plank.history[0].isRecord === false && R.find((x) => x.id === 'custom:facepull')!.recordCount === 0);
  ok('a record is only a strict improvement: ties (12 then 12) are not records', push.history.map((p) => p.value).join() === '10,12,15' && push.recordCount === 2 && push.history[2].previous === 12 && push.history[1].previous === 10);
  ok('record dates and the workout they came from are kept', push.history[1].date === '2026-01-04' && push.history[1].workoutId === 'w2' && push.best.date === '2026-01-08' && push.best.workoutName === 'Workout 7');
  ok('camera-counted and hand-counted results are kept apart (old sets with no source count as by hand)', push.history[1].source === 'camera' && push.history[2].source === 'manual' && push.cameraSets === 2 && push.manualSets === 4 && push.sets === 6);
  ok('partial workouts count because their sets really happened', push.best.workoutId === 'w4');
  ok('records do not depend on the order workouts are stored in', JSON.stringify(exerciseRecords([...W].reverse())) === JSON.stringify(R));
  ok('categories come from the library; your own exercises are grouped separately', R.find((x) => x.id === 'pushup')!.category === 'upper' && plank.category === 'core' && R.find((x) => x.id === 'custom:facepull')!.category === 'other' && byCategory(R).map((g) => g.category).join() === 'upper,core,other' && categoryName('other') === 'Your own exercises' && categoryName('upper') === 'Upper body');
  ok('empty history, and sets with no reps/time or zero values, produce nothing', exerciseRecords([]).length === 0 && exerciseRecords([wk('x', 1, 'completed', [set('pushup', 'Push-ups', [{}, { reps: 0 }])])]).length === 0);
  ok('records made in one workout, with the previous best (for the notification)', (() => { const a = recordsIn(W[1], W), b = recordsIn(W[2], W), c = recordsIn(W[3], W); return a.length === 1 && a[0].name === 'Push-ups' && a[0].value === 12 && a[0].previous === 10 && a[0].source === 'camera' && b.length === 1 && b[0].id === 'plank' && c.length === 1 && c[0].value === 15 && recordsIn(W[0], W).length === 0; })());
  ok('workouts after the one in question never change its records', recordsIn(W[1], W.slice(0, 2)).length === recordsIn(W[1], W).length);
  ok('latest records are newest first and exclude starting points', latestRecords(W, 5).map((p) => `${p.name}:${p.value}`).join() === 'Push-ups:15,Plank:45,Push-ups:12' && latestRecords(W, 1).length === 1 && latestRecords([], 3).length === 0);
  ok('values read naturally', fmtValue(15, 'reps') === '15 reps' && fmtValue(45, 's') === '45 s');
  // cross-check with the workout-saving code: the two never disagree about what a record is
  let d: any = { ...empty }; const seq = [[10], [12], [12], [15]]; const flags: number[] = [];
  seq.forEach((reps, i) => { const draft: any = { id: `s${i}`, startedAt: T + i * 86400000, endedAt: T + i * 86400000 + 1000, name: 'P', status: 'completed', plannedSets: reps.length, exercises: [{ id: 'pushup', name: 'Push-ups', sets: reps.map((v, n) => ({ exerciseId: 'pushup', set: n + 1, reps: v })) }] }; const a = applyWorkout(d, draft)!; d = a.data; flags.push(a.result.record.prs.length); });
  ok('PR Zone and the workout saver agree (10, 12, 12, 15 -> records on the 2nd and 4th only)', flags.join() === '0,1,0,1' && exerciseRecords(d.workouts).find((x) => x.id === 'pushup')!.recordCount === 2);
  const pz = src('src/screens/PRZone.tsx');
  ok('PR Zone: category list, record detail with history, camera/hand labels, empty state, honest wording (static check)', ['No records yet', 'How your best has changed', 'Camera-counted', 'Counted by hand', 'Personal record', 'First recorded', 'starting point', 'Camera counting is an estimate'].every((x) => pz.includes(x)));
  ok('workout completion shows new records with the previous best and how they were counted (static check)', /New personal record/.test(src('src/screens/TrainScreen.tsx')) && /Up from/.test(src('src/screens/TrainScreen.tsx')) && /latestRecords/.test(src('src/screens/HomeScreen.tsx')));

  // ================= VOICE =================
  ok('voice is OFF by default and never auto-speaks until the user enables it', defaultVoice.enabled === false && defaultVoice.autoSpeak === false && defaultVoice.workoutLines === false && clean(undefined).enabled === false);
  ok('auto-speak and workout lines can only be on while voice is on', clean({ enabled: false, autoSpeak: true, workoutLines: true }).autoSpeak === false && clean({ enabled: false, workoutLines: true }).workoutLines === false && clean({ enabled: true, autoSpeak: true }).autoSpeak === true);
  ok('volume is kept between 20% and 100%; junk voice ids are dropped', clean({ enabled: true, volume: 5 }).volume === 1 && clean({ enabled: true, volume: -3 }).volume === 0.2 && clean({ enabled: true, volume: 0.6 }).volume === 0.6 && clean({ enabled: true, voiceId: '' as any }).voiceId === undefined && clean({ enabled: true, voiceId: 42 as any }).voiceId === undefined && clean({ enabled: true, voiceId: 'en-au-x' }).voiceId === 'en-au-x');
  ok('each of the four coach personalities sounds different (pitch and pace), and the chosen voice is passed through', new Set(STYLE.map((s) => `${s.pitch}/${s.rate}`)).size === 4 && [0, 1, 2, 3].every((p) => speechOptions(clean({ enabled: true, voiceId: 'v1', volume: 0.8 }), p).voice === 'v1') && speechOptions(clean({ enabled: true }), 1).pitch > speechOptions(clean({ enabled: true }), 0).pitch && speechOptions(clean({ enabled: true }), 1).rate > speechOptions(clean({ enabled: true }), 0).rate && !('voice' in speechOptions(clean({ enabled: true }), 0)));
  ok('unknown personality numbers fall back safely', speechOptions(defaultVoice, 9).pitch === STYLE[0].pitch && NAMES.join() === 'Calm,Energetic,Direct,Friendly');
  ok('text is cleaned for speech: markdown, code blocks and bullets are removed', !/[*`#]|proposal|\{/.test(speakable('**Great** job!\n- first\n```proposal\n{"a":1}\n```\nDone')));
  ok('long replies are cut at a sentence end, never mid-word', (() => { const long = 'This is a sentence. '.repeat(100); const o = speakable(long, 100); return o.length <= 100 && o.endsWith('.'); })() && speakable('') === '' && speakable('   ') === '');
  const moments: Moment[] = ['setDone', 'restOver', 'workoutDone', 'restDay'];
  ok('each personality has its own wording for every moment', moments.every((m) => new Set([0, 1, 2, 3].map((p) => lineFor(m, p))).size === 4));
  ok('workout-complete line (calm) matches the spec wording, and the rest-day variant mentions tomorrow\'s rest', lineFor('workoutDone', 0) === "Good job. You've completed today's workout. We'll see you tomorrow." && /rest/i.test(lineFor('restDay', 0)) && /Set completed/.test(lineFor('setDone', 0)));
  ok('spoken lines never mention pain, pressure or punishment', !/pain|hurt|push through|no excuses|lazy|failure|punish|burn|guilt/i.test(JSON.stringify([moments.flatMap((m) => [0, 1, 2, 3].map((p) => lineFor(m, p))), PREVIEW])));
  ok('voices are filtered to the language, capped at 12, with a fallback when none match', (() => { const all = Array.from({ length: 30 }, (_, i) => ({ identifier: 'v' + i, name: 'V' + i, language: i % 2 ? 'en-AU' : 'fr-FR' })); return pickVoices(all, 'en-US').length === 12 && pickVoices(all, 'en-US').every((v) => v.language.startsWith('en')) && pickVoices(all, 'de').length === 12 && pickVoices([], 'en').length === 0; })());
  ok('preview lines exist for all four personalities', PREVIEW.length === 4 && PREVIEW.every((p) => p.length > 10));
  const co = src('src/screens/CoachScreen.tsx'), tr = src('src/screens/TrainScreen.tsx'), sp = src('src/lib/speak.ts'), panels = src('src/screens/SettingsPanels.tsx');
  ok('coach speaks only on the speaker button or when auto-speak is on; stops on leaving, on new chat and via the stop button (static check)', /voice\.enabled && voice\.autoSpeak/.test(co) && /voice\.enabled && speechAvailable\(\)/.test(co) && /useFocusEffect\(useCallback\(\(\) => \(\) => \{ stopSpeaking\(\)/.test(co) && /stopSpeaking\(\); setSpeakingId\(null\); create\(\)/.test(co) && /Stop speaking/.test(co));
  ok('workout lines only when the user enabled them; speech and timers are cleaned up when leaving Train (static check)', (tr.match(/if \(vs\.workoutLines\)/g) ?? []).length >= 3 && /stopTimer\(\); stopSpeaking\(\);\s*\}, \[\]\)/.test(tr) && /const leave = \(\) => \{ stopTimer\(\); stopSpeaking\(\)/.test(tr));
  ok('speech uses the phone\'s own free text-to-speech, loads lazily, speaks one thing at a time (static check)', /require\('expo-speech'\)/.test(sp) && /S\.stop\(\); S\.speak/.test(sp) && !/fetch\(|https?:\/\//.test(sp));
  ok('voice settings: on/off, auto-speak, workout lines, voice choice, volume, preview, stop, phone volume note (static check)', ['Coach voice', 'New coach replies', 'Workout lines', 'Phone default', 'Volume up', 'Preview the', 'Stop speaking', 'media volume'].every((x) => panels.includes(x)));

  // ================= NAVIGATION / integration =================
  const home = src('src/screens/HomeScreen.tsx'), prog = src('src/screens/ProgressScreen.tsx'), prof = src('src/screens/ProfileScreen.tsx'), tools = src('src/screens/Tools.tsx');
  ok('Journal, Breathing and Records are reachable from Home, Profile and Progress (records) through one host (static check)', [home, prof].every((f) => /ToolsHost/.test(f) && /'journal'/.test(f) && /'breathing'/.test(f) && /'records'/.test(f)) && /ToolsHost/.test(prog) && /'records'/.test(prog) && /Journal/.test(tools) && /Breathing/.test(tools) && /PRZone/.test(tools));
  ok('Profile reaches Coach voice and Data & privacy; data panel has export, delete, sync status (static check)', /VoicePanel/.test(prof) && /DataPanel/.test(prof) && ['Export my data', 'Delete my data', 'Where your data is', 'Cloud sync on'].every((x) => panels.includes(x)));
  const app = JSON.parse(src('app.json')).expo;
  ok('unneeded Android permissions stay blocked (microphone, storage); only camera and the Distraction Lock permissions are requested', ['android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'].every((p) => app.android.blockedPermissions.includes(p)) && app.android.permissions.sort().join() === ['android.permission.CAMERA', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE', 'android.permission.PACKAGE_USAGE_STATS', 'android.permission.SYSTEM_ALERT_WINDOW'].join());
  ok('the app stays free: no billing, ads or subscription libraries anywhere', !/react-native-purchases|admob|google-mobile-ads|billing|in-app-purchases|revenuecat|stripe/i.test(src('package.json')));
  ok('old saves without the new fields load with safe defaults', (() => { const o: any = { ...empty, ...JSON.parse(JSON.stringify({ username: 'Sam' })) }; return Array.isArray(o.journal) && o.journalSync === true && o.cloudSync === true && o.voice.enabled === false; })());

  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
