// Reads a pasted or recognised workout plan into an editable draft. Pure logic (no React Native).
// It is a best-effort reader: it never invents data it did not find, marks guesses as "low confidence", lists lines it
// could not read, and nothing becomes the active programme until the user reviews, edits and approves the draft.
import { matchLibrary, norm } from './library';
import { isHold, splitSides, type Sides } from './holds';
export { matchLibrary };
import { DAY_LABELS } from './daily';
import type { Programme } from '../store';

export type ParsedExercise = { name: string; sets?: number; reps?: number; seconds?: number; rest?: number; notes: string[]; guessed: boolean };
export type ParsedSection = { weekday: number | null; title: string; rest: boolean; exercises: ParsedExercise[]; defaultRest?: number };
export type ParsedPlan = { name: string; sections: ParsedSection[]; unread: string[]; warnings: string[] };

const SEC = '(?:s|sec|secs|second|seconds)', MIN = '(?:m|min|mins|minute|minutes)';
const toSeconds = (n: number, unit?: string) => (unit && new RegExp('^' + MIN + '$', 'i').test(unit) ? Math.round(n * 60) : Math.round(n));
const isUnit = (u?: string) => !!u && new RegExp('^(?:' + SEC + '|' + MIN + ')$', 'i').test(u);
const tidy = (s: string) => s.replace(/[×✕✖]/g, 'x').replace(/[–—−]/g, '-').replace(/ /g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
const stripBullet = (s: string) => s.replace(/^[\s\-*•·▪●○◦>]+/, '').replace(/^\d{1,2}[.)]\s+/, '').trim();

/* ---- one exercise line ---- */
export function parseExerciseLine(input: string): (ParsedExercise & { hasNumbers: boolean }) | null {
  let s = ' ' + tidy(input) + ' '; const notes: string[] = []; let sets: number | undefined, reps: number | undefined, seconds: number | undefined, rest: number | undefined; let guessed = false;
  // rest period: "rest 60s", "(rest: 1 min)", "60s rest"
  const r1 = s.match(new RegExp('\\(?\\b(?:rest|recovery)\\s*[:=\\-]?\\s*(\\d+(?:\\.\\d+)?)\\s*(' + SEC + '|' + MIN + ')?\\b\\)?', 'i'));
  const r2 = s.match(new RegExp('\\(?\\b(\\d+(?:\\.\\d+)?)\\s*(' + SEC + '|' + MIN + ')\\s*(?:rest|recovery)\\b\\)?', 'i'));
  const rm = r1 ?? r2; if (rm) { rest = toSeconds(parseFloat(rm[1]), rm[2] ?? 's'); s = s.replace(rm[0], ' '); }
  // sets x reps (or time): "3x12", "3 x 10-12", "3 sets of 12", "3x30s", "2 x 1 min"
  const sx = s.match(new RegExp('(\\d+)(?:\\s*-\\s*\\d+)?\\s*(?:x|sets?\\s*(?:of|x|:)?|rounds?\\s*(?:of|x)?)\\s*(\\d+)(?:\\s*-\\s*(\\d+))?\\s*(' + SEC + '|' + MIN + ')?(?![a-z])(?:\\s*reps?)?', 'i'));
  if (sx) {
    sets = parseInt(sx[1], 10); const first = parseInt(sx[2], 10);
    if (isUnit(sx[4])) seconds = toSeconds(first, sx[4]); else reps = first;
    if (sx[3]) notes.push(`Range ${sx[2]}-${sx[3]} found, used ${sx[2]}.`);
    s = s.replace(sx[0], ' ');
  } else {
    const st = s.match(/(\d+)\s*sets?\b/i); if (st) { sets = parseInt(st[1], 10); s = s.replace(st[0], ' '); }
    const rp = s.match(/(\d+)\s*(?:-\s*(\d+)\s*)?reps?\b/i); if (rp) { reps = parseInt(rp[1], 10); if (rp[2]) notes.push(`Range ${rp[1]}-${rp[2]} found, used ${rp[1]}.`); s = s.replace(rp[0], ' '); }
    const tm = !rp && s.match(new RegExp('(\\d+(?:\\.\\d+)?)(?:\\s*-\\s*(\\d+))?\\s*(' + SEC + '|' + MIN + ')(?![a-z])', 'i')); if (tm) { seconds = toSeconds(parseFloat(tm[1]), tm[3]); if (tm[2]) notes.push(`Range ${tm[1]}-${tm[2]} found, used ${tm[1]}.`); s = s.replace(tm[0], ' '); }
    const xr = !rp && !tm && s.match(/\bx\s*(\d+)\b/i); if (xr) { reps = parseInt(xr[1], 10); s = s.replace(xr[0], ' '); }
    if (sets === undefined && reps === undefined && seconds === undefined) {
      const bare = s.match(/(?:^|\s)(\d{1,3})\s*$/); if (bare && /[a-z]/i.test(s.replace(bare[0], ''))) { reps = parseInt(bare[1], 10); s = s.replace(bare[0], ' '); notes.push('Only a number was found, taken as reps.'); }
    }
  }
  if (/\b(amrap|to failure|max reps?)\b/i.test(s)) { notes.push('"As many as possible" has no fixed number. Please enter reps.'); s = s.replace(/\b(amrap|to failure|max reps?)\b/gi, ' '); }
  const hasNumbers = sets !== undefined || reps !== undefined || seconds !== undefined;
  const name = s.replace(/[()\[\]]/g, ' ').replace(/\b(sets?|reps?|rest)\b/gi, ' ').replace(/[:,;=]+/g, ' ').replace(/(^|\s)-+(\s|$)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-.]+|[\s\-.]+$/g, '');
  if (!name || !/[a-z]/i.test(name) || name.length > 60) return null;
  if (hasNumbers) {
    if (sets === undefined) { sets = seconds !== undefined ? 1 : 3; guessed = true; notes.push(`Sets were not given, so ${sets} was guessed.`); }
    if (reps === undefined && seconds === undefined) { guessed = true; notes.push('No reps or time found. Please add one.'); }
  }
  return { name, sets, reps, seconds, rest, notes, guessed, hasNumbers };
}

/* ---- whole text ---- */
const DAY = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday|s)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const dayHead = new RegExp('^' + DAY + '\\b\\.?\\s*(?:[:\\-]\\s*(.*)|(.*))$', 'i');
const dayNumHead = /^(?:day|workout|session)\s*(\d{1,2}|[a-d])\b\s*[:\-]?\s*(.*)$/i;
const weekdayOf = (w: string) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(w.slice(0, 3).toLowerCase());
const restWord = /^(?:rest(?:\s*day)?|off(?:\s*day)?|day off|recovery(?:\s*day)?|rest and recovery)\b[\s.!]*$/i;
const defaultRestLine = new RegExp('^(?:rest(?:\\s*(?:between|periods?|time))?(?:\\s*sets?)?|recovery)\\s*[:=\\-]?\\s*(\\d+(?:\\.\\d+)?)\\s*(' + SEC + '|' + MIN + ')?\\b', 'i');

/** "IMPORTANT WORKOUT TIPS", "Notes:", "Remember: ...": everything after it, up to the next day, is advice. */
const NOTES = /^(?:(?:important|general|workout|training|extra)\s+)*(?:tips?|notes?|reminders?|remember|guidelines)\b(?!.*\d\s*(?:x|sets?|reps?)\b)/i;
export function parsePlanText(text: string): ParsedPlan {
  const lines = tidy(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const plan: ParsedPlan = { name: '', sections: [], unread: [], warnings: [] };
  const st: { cur: ParsedSection | null } = { cur: null }; let notes = false; let globalRest: number | undefined;   // notes: inside a "Workout tips" part, which holds no exercises
  const open = (weekday: number | null, title: string, rest = false) => { notes = false; st.cur = { weekday, title, rest, exercises: [] }; plan.sections.push(st.cur); return st.cur; };
  const addEx = (e: ParsedExercise) => { (st.cur ?? open(null, '')).exercises.push({ ...e }); };
  const nextIsExercise = (i: number) => { for (let j = i + 1; j < lines.length; j++) { const l = stripBullet(lines[j]); if (!l) continue; const p = parseExerciseLine(l); return !!p && p.hasNumbers && !dayHead.test(l); } return false; };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const line = stripBullet(raw); if (!line) continue;
    if (NOTES.test(line)) { notes = true; plan.unread.push(raw); continue; }
    if (notes && !dayHead.test(line) && !dayNumHead.test(line)) { plan.unread.push(raw); continue; }
    if (restWord.test(line)) { if (st.cur && st.cur.exercises.length === 0) { st.cur.rest = true; } else if (!st.cur) { open(null, '', true); } else plan.unread.push(raw); continue; }
    const dr = line.match(defaultRestLine);
    if (dr && !/day/i.test(line)) { const v = toSeconds(parseFloat(dr[1]), dr[2] ?? 's'); if (st.cur) st.cur.defaultRest = v; else globalRest = v; continue; }
    const dh = line.match(dayHead);
    if (dh) {
      const after = (dh[2] ?? dh[3] ?? '').trim(); const hasSep = dh[2] !== undefined;
      const ex = after ? parseExerciseLine(after) : null;
      const exercisey = !!ex && ex.hasNumbers;
      if (!after || hasSep || !exercisey) {
        const wd = weekdayOf(dh[1]);
        const isRest = restWord.test(after); const sec = open(wd, isRest ? '' : after && !exercisey ? after : '', isRest);
        if (globalRest !== undefined) sec.defaultRest = globalRest;
        if (exercisey && ex) addEx(ex);
        continue;
      }
    }
    const dn = line.match(dayNumHead);
    if (dn) { const after = (dn[2] ?? '').trim(); const isRest = restWord.test(after); const ex = after ? parseExerciseLine(after) : null; const sec = open(null, isRest ? '' : ex?.hasNumbers ? '' : after || `Day ${dn[1].toUpperCase()}`, isRest); if (globalRest !== undefined) sec.defaultRest = globalRest; if (ex?.hasNumbers) addEx(ex); continue; }
    const ex = parseExerciseLine(line);
    if (st.cur?.rest && !(ex && ex.hasNumbers)) { plan.unread.push(raw); continue; }   // "Relax and enjoy the day" under a rest day is not an exercise
    if (ex && ex.hasNumbers) { if (!st.cur) { const s = open(null, plan.name && plan.sections.length === 0 ? '' : ''); if (globalRest !== undefined) s.defaultRest = globalRest; } addEx(ex); continue; }
    const words = line.split(/\s+/).length;
    const lib = matchLibrary(line);
    const header = /:\s*$/.test(line) || (!lib && words <= 5 && !/\d/.test(line) && nextIsExercise(i));
    if (header) {
      const title = line.replace(/:\s*$/, '').trim();
      if (!st.cur && !plan.name && plan.sections.length === 0 && !nextIsExercise(i)) { plan.name = title; continue; }
      if (st.cur && st.cur.exercises.length === 0 && st.cur.weekday !== null && !st.cur.title) { st.cur.title = title; continue; }
      const s = open(null, title); if (globalRest !== undefined) s.defaultRest = globalRest; continue;
    }
    if (ex && words <= 6 && (lib || st.cur)) { addEx({ name: ex.name, notes: ['No sets, reps or time found. Please add them.'], guessed: true }); continue; }
    if (!plan.name && plan.sections.length === 0 && words <= 6 && !/\d/.test(line)) { plan.name = line; continue; }
    plan.unread.push(raw);
  }
  const total = plan.sections.reduce((a, s) => a + s.exercises.length, 0);
  if (total === 0 && !plan.sections.some((s) => s.rest)) plan.warnings.push('No exercises were found. You can add them yourself on the next screen.');
  if (plan.unread.length) plan.warnings.push(`${plan.unread.length} line${plan.unread.length === 1 ? '' : 's'} could not be read. They are listed so you can add anything that matters.`);
  const wds = plan.sections.map((s) => s.weekday).filter((w): w is number => w !== null);
  if (new Set(wds).size < wds.length) plan.warnings.push('Some days appear more than once. Check the days on the next screen.');
  return plan;
}

/* ---- editable draft ---- */
export type DraftItem = { uid: string; name: string; libraryId?: string; sets: number; reps?: number; seconds?: number; rest?: number; each?: Sides; note?: string };
export type DraftDay = { rest: boolean; title: string; items: DraftItem[] };
export type Draft = { name: string; days: DraftDay[]; unread: string[]; warnings: string[] };
let uidn = 0; export const newUid = () => `i${Date.now().toString(36)}${(uidn++).toString(36)}`;
const emptyDay = (): DraftDay => ({ rest: true, title: '', items: [] });
const toItem = (e: ParsedExercise, defaultRest?: number): DraftItem => {
  const { name, sides } = splitSides(e.name); const m = matchLibrary(name); const timed = e.reps !== undefined && isHold(m?.id ?? 'custom:x', name);
  return { uid: newUid(), name: m?.exact ? m.name : name, libraryId: m?.id, sets: e.sets ?? 3, reps: timed ? undefined : e.reps, seconds: timed ? e.reps : e.seconds, rest: e.rest ?? defaultRest, each: sides,
    note: [...e.notes, ...(timed ? [`This is a hold, so ${e.reps} was read as seconds.`] : []), ...(m && !m.exact ? [`Matched to ${m.name}, please check.`] : [])].join(' ') || undefined };
};

/** Two different lines can mean the same library move ("Knees to chest stretch" and "Knees to chest hold"). The second one
 *  keeps the user's own name, so a day never has the same exercise id twice. */
function ownNames(src: ParsedExercise[], items: DraftItem[]): DraftItem[] {
  const seen = new Set<string>();
  return items.map((it, i) => {
    if (!it.libraryId) return it; if (!seen.has(it.libraryId)) { seen.add(it.libraryId); return it; }
    const own = splitSides(src[i].name).name; return norm(own) === norm(src[items.findIndex((x) => x.libraryId === it.libraryId)].name) ? it : { ...it, name: own, libraryId: undefined };
  });
}
export function toDraft(p: ParsedPlan): Draft {
  const days: DraftDay[] = Array.from({ length: 7 }, emptyDay); const taken = new Set<number>(); const warnings = [...p.warnings];
  const place = (s: ParsedSection, wd: number) => { taken.add(wd); days[wd] = { rest: s.exercises.length === 0, title: s.exercises.length === 0 ? '' : s.title, items: ownNames(s.exercises, s.exercises.map((e) => toItem(e, s.defaultRest))) }; };
  for (const s of p.sections) if (s.weekday !== null && !taken.has(s.weekday)) place(s, s.weekday);
  const dup = p.sections.filter((s) => s.weekday !== null && (taken.has(s.weekday!) && days[s.weekday!].items.length !== s.exercises.length));
  if (dup.length) warnings.push('Two sections used the same weekday. Only the first was placed, so check the days.');
  const unnamed = p.sections.filter((s) => s.weekday === null && !s.rest && s.exercises.length > 0);
  const free = [0, 1, 2, 3, 4, 5, 6].filter((i) => !taken.has(i));
  if (unnamed.length === 1 && p.sections.every((s) => s.weekday === null)) { /* a single session with no days: let the user choose */ place(unnamed[0], free[0] ?? 0); warnings.push('No days were found, so this session was put on Monday. Use "Copy to other days" below to choose your training days.'); }
  else { unnamed.forEach((s, k) => { const wd = free[k]; if (wd !== undefined) place(s, wd); else warnings.push(`"${s.title || 'A session'}" had no free day and was left out. Add it to a day yourself.`); }); if (unnamed.length) warnings.push('Some sessions had no weekday, so they were placed on free days in order. Check them.'); }
  return { name: p.name.slice(0, 40).trim() || 'My plan', days, unread: p.unread, warnings };
}
export const parseToDraft = (text: string) => toDraft(parsePlanText(text));
export const emptyDraft = (): Draft => ({ name: 'My plan', days: Array.from({ length: 7 }, emptyDay), unread: [], warnings: [] });

/* ---- editing operations (all return a new draft) ---- */
const mapDay = (d: Draft, i: number, f: (x: DraftDay) => DraftDay): Draft => ({ ...d, days: d.days.map((x, k) => (k === i ? f(x) : x)) });
export const setDayRest = (d: Draft, i: number, rest: boolean) => mapDay(d, i, (x) => ({ ...x, rest, items: rest ? [] : x.items }));
export const renameDay = (d: Draft, i: number, title: string) => mapDay(d, i, (x) => ({ ...x, title }));
export const addItem = (d: Draft, i: number, name = ''): Draft => mapDay(d, i, (x) => ({ ...x, rest: false, items: [...x.items, { uid: newUid(), name, sets: 3, reps: 10 }] }));
export function updateItem(d: Draft, i: number, uid: string, patch: Partial<Omit<DraftItem, 'uid'>>): Draft {
  return mapDay(d, i, (x) => ({ ...x, items: x.items.map((it) => {
    if (it.uid !== uid) return it; const next = { ...it, ...patch };
    if ('name' in patch) { const m = matchLibrary(patch.name ?? ''); next.libraryId = m?.id; if (m?.exact) next.name = patch.name!; }
    // A hold is always timed: naming it Plank turns the usual 10 reps into 30 seconds, any other number is kept as seconds.
    if (isHold(next.libraryId ?? 'custom:x', next.name) && next.reps !== undefined) return { ...next, seconds: 'reps' in patch || it.reps !== 10 ? next.reps : 30, reps: undefined };
    if ('reps' in patch && patch.reps !== undefined) next.seconds = undefined; if ('seconds' in patch && patch.seconds !== undefined) next.reps = undefined;
    return next; }) }));
}
export const removeItem = (d: Draft, i: number, uid: string) => mapDay(d, i, (x) => ({ ...x, items: x.items.filter((it) => it.uid !== uid) }));
export function moveItem(d: Draft, i: number, uid: string, dir: -1 | 1): Draft {
  return mapDay(d, i, (x) => { const a = x.items.findIndex((it) => it.uid === uid), b = a + dir; if (a < 0 || b < 0 || b >= x.items.length) return x; const items = [...x.items]; [items[a], items[b]] = [items[b], items[a]]; return { ...x, items }; });
}
export function moveItemToDay(d: Draft, from: number, uid: string, to: number): Draft {
  const it = d.days[from]?.items.find((x) => x.uid === uid); if (!it || from === to) return d;
  return mapDay(mapDay(d, from, (x) => ({ ...x, items: x.items.filter((y) => y.uid !== uid) })), to, (x) => ({ ...x, rest: false, items: [...x.items, it] }));
}
/** Copies one day's session onto other days (for plans that say "do this 5 days a week"). Copies get fresh ids. */
export const copyDay = (d: Draft, from: number, to: number[]): Draft => ({ ...d, days: d.days.map((x, k) => (to.includes(k) && k !== from ? { rest: false, title: d.days[from].title, items: d.days[from].items.map((it) => ({ ...it, uid: newUid() })) } : x)) });

/* ---- validation and conversion ---- */
export type DraftError = { day: number | null; uid?: string; code: string; message: string };
export function validateDraft(d: Draft): DraftError[] {
  const errs: DraftError[] = []; const trainDays = d.days.filter((x) => !x.rest);
  if (trainDays.length === 0) errs.push({ day: null, code: 'no_training_days', message: 'Choose at least one training day. A plan cannot be empty.' });
  if (!d.name.trim() || d.name.length > 40) errs.push({ day: null, code: 'name', message: 'Give the plan a name (up to 40 characters).' });
  d.days.forEach((x, i) => {
    if (x.title.length > 40) errs.push({ day: i, code: 'title', message: `${DAY_LABELS[i]}: keep the session name under 40 characters.` });
    if (x.rest) return;
    if (x.items.length === 0) errs.push({ day: i, code: 'empty_day', message: `${DAY_LABELS[i]} has no exercises. Add some or mark it as a rest day.` });
    if (x.items.length > 15) errs.push({ day: i, code: 'too_many', message: `${DAY_LABELS[i]} has more than 15 exercises.` });
    const seen = new Set<string>();
    for (const it of x.items) {
      const key = it.libraryId ?? 'custom:' + norm(it.name);
      if (!it.name.trim() || it.name.length > 60) errs.push({ day: i, uid: it.uid, code: 'name', message: `${DAY_LABELS[i]}: every exercise needs a name (up to 60 characters).` });
      if (seen.has(key)) errs.push({ day: i, uid: it.uid, code: 'duplicate', message: `${DAY_LABELS[i]}: "${it.name}" appears twice. Combine them into one entry with more sets.` }); seen.add(key);
      if (!Number.isInteger(it.sets) || it.sets < 1 || it.sets > 10) errs.push({ day: i, uid: it.uid, code: 'sets', message: `${DAY_LABELS[i]}, ${it.name || 'exercise'}: sets must be 1 to 10.` });
      const hasR = it.reps !== undefined, hasS = it.seconds !== undefined;
      if (hasR === hasS) errs.push({ day: i, uid: it.uid, code: 'reps_or_time', message: `${DAY_LABELS[i]}, ${it.name || 'exercise'}: enter reps OR a hold time.` });
      else if (hasR && (!Number.isInteger(it.reps) || it.reps! < 1 || it.reps! > 100)) errs.push({ day: i, uid: it.uid, code: 'reps', message: `${DAY_LABELS[i]}, ${it.name}: reps must be 1 to 100.` });
      else if (hasS && (!Number.isInteger(it.seconds) || it.seconds! < 5 || it.seconds! > 600)) errs.push({ day: i, uid: it.uid, code: 'seconds', message: `${DAY_LABELS[i]}, ${it.name}: hold time must be 5 to 600 seconds.` });
      if (it.rest !== undefined && (!Number.isInteger(it.rest) || it.rest < 0 || it.rest > 300)) errs.push({ day: i, uid: it.uid, code: 'rest', message: `${DAY_LABELS[i]}, ${it.name}: rest must be 0 to 300 seconds.` });
    }
  });
  return errs;
}
const slug = (s: string) => norm(s).slice(0, 30) || 'exercise';
export function draftToProgramme(d: Draft): Programme {
  return { source: 'imported', days: d.days.map((x, i) => (x.rest ? null : { title: x.title.trim() || `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]} session`,
    items: x.items.map((it) => ({ id: it.libraryId ?? `custom:${slug(it.name)}`, sets: it.sets, reps: it.reps, seconds: it.seconds, ...(it.libraryId ? {} : { name: it.name.trim() }), ...(it.rest !== undefined ? { rest: it.rest } : {}), ...(it.each ? { each: it.each } : {}) })) })) };
}
/** Gentle, non-blocking notes about an imported schedule. */
export function scheduleNotes(d: Draft): string[] {
  const n = d.days.filter((x) => !x.rest).length; const out: string[] = [];
  if (n < 5 && n > 0) out.push(`Your plan has ${n} training day${n === 1 ? '' : 's'}. FITSMEN's own programmes use 5 to 7, but your plan stays yours and reminders will follow it.`);
  if (n === 7) out.push('Training every day leaves no full rest day. Consider making one session gentle.');
  return out;
}
