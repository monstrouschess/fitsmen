// Pure Friends logic (no React Native imports, so it is unit-tested with tsx).
import type { Data } from '../store';
import { exerciseRecords } from './records';
import { levelInfo, rankFor, xpTotal } from './progress';

export type ChallengeKind = 'workouts' | 'sets' | 'habit_checkins' | 'raid';
export type Privacy = { shareLevel: boolean; shareXp: boolean; shareWorkouts: boolean; shareRecords: boolean };
/** Off by default except level (username and avatar are always visible to friends). */
export const DEFAULT_PRIVACY: Privacy = { shareLevel: true, shareXp: false, shareWorkouts: false, shareRecords: false };
export type SharedRecord = { name: string; value: number; unit: 'reps' | 's' };

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export function validateUsername(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  if (u.length < 3) return 'At least 3 characters.';
  if (u.length > 20) return 'At most 20 characters.';
  if (!USERNAME_RE.test(u)) return 'Use lowercase letters, numbers and underscores only.';
  return null;
}
/** Turns a local display name into a valid friends username suggestion. */
export function suggestUsername(local: string): string {
  let u = local.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  while (u.length < 3) u += '_';
  return u === '___' ? 'friend' : u;
}
export const INVITE_RE = /^[A-Za-z0-9]{8}$/;
export const inviteLink = (code: string) => `fitsmen://invite/${code}`;
/** Reads an invite code from a pasted code or a fitsmen://invite/CODE link. */
export function parseInvite(text: string): string | null {
  const t = text.trim();
  const m = t.match(/invite\/([A-Za-z0-9]{8})\b/) ?? t.match(/^([A-Za-z0-9]{8})$/);
  return m ? m[1].toUpperCase() : null;
}

export type FriendsErrorKind = 'not_configured' | 'signed_out' | 'session_expired' | 'offline' | 'timeout' | 'server' | string;
export const ERROR_TEXT: Record<string, string> = {
  not_configured: 'Friends needs the app to be connected to Supabase. See the README.',
  signed_out: 'Friends needs an account. Log in from Profile to use it.',
  session_expired: 'Your session has expired. Log out and log in again.',
  offline: 'You seem to be offline. Check your connection and try again.',
  timeout: 'That took too long. Check your connection and try again.',
  server: 'Something went wrong on the server. Try again in a moment.',
  not_found: 'No one found with that username or code.',
  self: 'That is you.',
  already_friends: 'You are already friends.',
  already_pending: 'You have already sent a request.',
  try_later: 'Give it a few days before asking again.',
  too_many_pending: 'You have a lot of requests waiting. Wait for some answers first.',
  no_profile: 'Choose a friends username first.',
  bad_username: 'Use 3 to 20 lowercase letters, numbers or underscores.',
  username_taken: 'That username is taken. Try another one.',
  bad_input: 'That did not look right. Check it and try again.',
  raid_not_ready: 'Squad raids are not switched on on the server yet. Start a normal challenge for now.',
  bad_value: 'That number is outside the allowed range.',
  not_friends: 'Challenges can only include your friends.',
  too_many: 'You have started enough challenges this week.',
  challenge_ended: 'This challenge has finished.',
  rate_limit: 'Too many reports today. Try again tomorrow.',
  no_record: 'Set your own record on this first, then challenge a friend to beat it.',
  duel_open: 'You already have a duel with them on this. Wait for it to finish.',
  unknown_action: 'This version of the app does not match the server. Update the app.',
  try_again: 'Please try again.',
  chat_closed: 'You can only message people on your friends list.',
  slow_down: 'You are sending messages very fast. Wait a minute and try again.',
  message_gone: 'That message is not there any more.',
};
export const errorText = (kind: string) => ERROR_TEXT[kind] ?? ERROR_TEXT.server;

/** Maps what supabase.functions.invoke returned (or threw) to one error kind, or null when it succeeded. */
export function classifyInvoke(r: { errorName?: string; status?: number; bodyError?: string; dataError?: string; timedOut?: boolean }): FriendsErrorKind | null {
  if (r.timedOut) return 'timeout';
  if (r.errorName === 'FunctionsFetchError') return 'offline';
  if (r.status === 401 || r.bodyError === 'not_signed_in') return 'session_expired';
  if (r.bodyError === 'not_configured') return 'not_configured';
  if (r.bodyError) return r.bodyError;
  if (r.errorName) return 'server';
  if (r.dataError) return r.dataError;
  return null;
}

/* ---------- this week's numbers (Monday-first, local time) ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
export const ymdLocal = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function weekStartLocal(now: number): string { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymdLocal(d.getTime()); }
export function weekDates(now: number): string[] { const s = new Date(weekStartLocal(now) + 'T12:00:00'); return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return ymdLocal(d.getTime()); }); }

export function weekNumbers(data: Pick<Data, 'workouts' | 'daily'>, now: number) {
  const days = new Set(weekDates(now));
  const wk = data.workouts.filter((w) => days.has(w.date));
  const done = Object.keys(data.daily?.done ?? {}).filter((k) => k.startsWith('h|') && days.has(k.split('|')[1]));
  return { workouts: wk.filter((w) => w.status === 'completed').length, sets: wk.reduce((a, w) => a + w.setsCompleted, 0), habitCheckins: done.length };
}
export const CAPS: Record<ChallengeKind, number> = { workouts: 21, sets: 400, habit_checkins: 210, raid: 400 };
export function challengeValue(kind: ChallengeKind, n: ReturnType<typeof weekNumbers>) {
  const v = kind === 'workouts' ? n.workouts : kind === 'sets' || kind === 'raid' ? n.sets : n.habitCheckins;   // a raid hit = one set
  return Math.max(0, Math.min(CAPS[kind], Math.round(v)));
}

/** XP earned this week (workouts + habits + routines), Monday-first. Used for the weekly leaderboard. */
export function weekXp(data: Pick<Data, 'workouts' | 'daily'>, now: number): number {
  const days = new Set(weekDates(now));
  const w = data.workouts.filter((x) => days.has(x.date)).reduce((a, x) => a + (x.xp || 0), 0);
  const h = Object.values(data.daily?.xp ?? {}).filter((e: any) => days.has(e.date)).reduce((a: number, e: any) => a + (e.xp || 0), 0);
  return Math.max(0, Math.min(100000, Math.round(w + h)));
}

/** Best recorded set per exercise, from saved workouts only (nothing invented). */
export function shareableRecords(data: Pick<Data, 'workouts'>, max = 10): SharedRecord[] {
  return exerciseRecords(data.workouts).sort((a, b) => b.lastDone.localeCompare(a.lastDone)).slice(0, max).map((r) => ({ name: r.name.slice(0, 40), value: r.best.value, unit: r.unit }));
}
/** What publishStats sends. The server stores only the parts the user chose to share. */
export function statsPayload(data: Data, now: number) {
  const xp = xpTotal(data); const level = levelInfo(xp).level;
  return { level, rank: rankFor(level), xp, workouts: Math.min(21, weekNumbers(data, now).workouts), records: shareableRecords(data), weekXp: Math.min(xp, weekXp(data, now)) };
}

/* ---------- wording: cooperative, never ranking or shaming ---------- */
export const KIND: Record<ChallengeKind, { title: string; unit: string; one: string; icon: string }> = {
  raid: { title: 'Squad raid: beat the weekly boss together', unit: 'hits', one: 'hit', icon: 'flame-outline' },
  workouts: { title: 'Workouts together this week', unit: 'workouts', one: 'workout', icon: 'barbell-outline' },
  sets: { title: 'Sets together this week', unit: 'sets', one: 'set', icon: 'layers-outline' },
  habit_checkins: { title: 'Habit check-ins together this week', unit: 'check-ins', one: 'check-in', icon: 'checkmark-done-outline' },
};
const count = (n: number, kind: ChallengeKind) => `${n} ${n === 1 ? KIND[kind].one : KIND[kind].unit}`;
export function challengeLine(kind: ChallengeKind, total: number, mine: number, active: boolean, people: number): string {
  if (!active) return total > 0 ? `Finished. Together you logged ${count(total, kind)}. Nicely done, all of you.` : 'Finished. A quiet week is fine. A new one starts any time.';
  if (total === 0) return `Nothing logged yet this week. Any amount counts, and rest days count too.`;
  const you = mine > 0 ? ` You added ${count(mine, kind)}.` : ' Join in whenever it suits you.';
  return `${people > 1 ? 'Together' : 'So far'}: ${count(total, kind)}.${you}`;
}
/** Words that must never appear in social copy: no ranking the less active, no shame, no pressure. */
export const BANNED_SOCIAL = /\b(last place|losing|loser|lazy|behind|fell behind|worst|shame|streak|beat (him|her|them)|failed|slacker|weak)\b/i;

/* ---------------- "Set a record" board ---------------- */
export type RecordExercise = 'pushup' | 'squat' | 'situp' | 'plank';
export const RECORD_EXERCISES: { id: RecordExercise; name: string; unit: string }[] = [
  { id: 'pushup', name: 'Push-ups', unit: 'reps' }, { id: 'squat', name: 'Squats', unit: 'reps' }, { id: 'situp', name: 'Sit-ups', unit: 'reps' }, { id: 'plank', name: 'Plank', unit: 's' },
];
/** "30 push-ups", "45 s plank". */
export const fmtRecord = (value: number, ex: RecordExercise) => ex === 'plank' ? `${value} s plank` : `${value} ${RECORD_EXERCISES.find((e) => e.id === ex)!.name.toLowerCase()}`;
export type RecordRow = { userId: string; exercise: RecordExercise; value: number; source: 'camera' | 'manual'; setAt: string };
export type BoardEntry = { userId: string; username: string; avatar: string; value: number; tried: boolean; source: 'camera' | 'manual' | null; you: boolean; place: number | null };

/** Everyone (you and your friends) for one exercise. People who have not tried yet show 0 and sit at the bottom.
 *  Places are shared on a tie; people on 0 get no place. */
export function recordBoard(ex: RecordExercise, me: { id: string; username: string; avatar: string }, friends: { id: string; username: string; avatar: string }[], rows: RecordRow[]): BoardEntry[] {
  const best = new Map(rows.filter((r) => r.exercise === ex).map((r) => [r.userId, r]));
  const people = [me, ...friends.filter((f) => f.id !== me.id)];
  const list = people.map((p) => { const r = best.get(p.id); return { userId: p.id, username: p.username, avatar: p.avatar, value: r?.value ?? 0, tried: !!r, source: r?.source ?? null, you: p.id === me.id, place: null as number | null }; });
  list.sort((a, b) => b.value - a.value || Number(b.you) - Number(a.you) || a.username.localeCompare(b.username));
  let place = 0, prev = -1;
  list.forEach((e, i) => { if (!e.tried) return; if (e.value !== prev) { place = i + 1; prev = e.value; } e.place = place; });
  return list;
}

/** The number to beat for you: the best score among your friends (null when no friend has one). */
export function toBeat(board: BoardEntry[]): number | null {
  const others = board.filter((e) => !e.you && e.tried).map((e) => e.value);
  return others.length ? Math.max(...others) : null;
}

/** What to say after saving a record attempt. */
export function recordMessage(r: { improved: boolean; best: number; previous?: number | null }, ex: RecordExercise, beatBefore: number | null): string {
  if (!r.improved) return `Good effort. Your record is still ${fmtRecord(r.best, ex)}.`;
  if (beatBefore !== null && r.best > beatBefore) return `New record: ${fmtRecord(r.best, ex)}. You are top of your friends now.`;
  return `New record: ${fmtRecord(r.best, ex)}.${r.previous ? ` Up from ${r.previous}.` : ''}`;
}

/* ---------------- 1v1 duels ---------------- */
export type Duel = { id: string; challenger: string; opponent: string; exercise: RecordExercise; target: number; createdAt: string; expiresAt: string; status: 'open' | 'beaten'; beatValue: number | null };
export const DUEL_XP = 30;
/** open while the opponent still has time; otherwise who won. Beating the target wins for the opponent; time running out wins for the challenger. */
export function duelResult(d: Duel, me: string, now: number): 'open' | 'won' | 'lost' {
  const winner = d.status === 'beaten' ? d.opponent : now >= Date.parse(d.expiresAt) ? d.challenger : null;
  return winner === null ? 'open' : winner === me ? 'won' : 'lost';
}
/** Bonus XP for duels this person won that are not awarded yet (keyed so each duel pays once). */
export function duelBonuses(duels: Duel[], me: string, now: number, awarded: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of duels) if (duelResult(d, me, now) === 'won' && !awarded[`duel:${d.id}`]) out[`duel:${d.id}`] = DUEL_XP;
  return out;
}
export function hoursLeft(d: Duel, now: number): number { return Math.max(0, Math.ceil((Date.parse(d.expiresAt) - now) / 3_600_000)); }
/** One line for a duel card, from this person's side. */
export function duelLine(d: Duel, me: string, otherName: string, now: number): string {
  const what = fmtRecord(d.target, d.exercise);
  const r = duelResult(d, me, now), mine = d.challenger === me, h = hoursLeft(d, now);
  if (r === 'open') return mine ? `${otherName} has ${h} h to beat your ${what}.` : `Beat ${otherName}'s ${what} in the next ${h} h.`;
  if (r === 'won') return mine ? `${otherName} didn't beat your ${what}. You win +${DUEL_XP} XP.` : `You beat ${otherName}'s ${what} with ${d.beatValue}. +${DUEL_XP} XP.`;
  return mine ? `${otherName} beat your ${what} with ${d.beatValue}.` : `Time ran out on ${otherName}'s ${what}.`;
}

/* ---------------- "You got beaten" alerts ---------------- */
/** New since lastSeen: friends who passed your record, and duels (not alerted before) where someone beat your score.
 *  Nothing on the first run (lastSeen null), so installing never floods you with old news. */
export function beatenAlerts(rows: RecordRow[], duels: Duel[], me: string, names: Record<string, string>, lastSeen: string | null, seenDuels: string[] = []): { title: string; body: string; duelId?: string }[] {
  if (!lastSeen) return [];
  const mine = new Map(rows.filter((r) => r.userId === me).map((r) => [r.exercise, r.value]));
  const out: { title: string; body: string; duelId?: string }[] = [];
  for (const r of rows) {
    const my = mine.get(r.exercise);
    if (r.userId === me || my === undefined || r.value <= my || !(r.setAt > lastSeen) || !names[r.userId]) continue;
    out.push({ title: 'Your record got beaten', body: `${names[r.userId]} just did ${fmtRecord(r.value, r.exercise)}. Your move.` });
  }
  for (const d of duels) if (d.challenger === me && d.status === 'beaten' && names[d.opponent] && !seenDuels.includes(d.id)) {
    out.push({ title: 'Duel lost', body: `${names[d.opponent]} beat your ${fmtRecord(d.target, d.exercise)} with ${d.beatValue}.`, duelId: d.id });
  }
  return out.slice(0, 5);
}

/** "2 h ago", "yesterday", "3 d ago" for the activity feed. */
export function agoShort(iso: string, now: number): string {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} d ago`;
}
export type FeedLine = { id: number; who: string; you: boolean; avatar: string; text: string; icon: 'barbell' | 'trophy' | 'flash' | 'flame'; when: string };
/** Activity from you and friends, newest first. Items from people no longer on the list (removed, blocked) are dropped. */
export function feedLines(items: { id: number; userId: string; kind: string; body: string; at: string }[], me: { id: string; username: string; avatar: string }, friends: { id: string; username: string; avatar: string }[], now: number, max = 25): FeedLine[] {
  const people = new Map(friends.map((f) => [f.id, f] as const));
  return [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).flatMap((i) => {
    const p = i.userId === me.id ? me : people.get(i.userId);
    if (!p || now - Date.parse(i.at) > 14 * 86400000) return [];
    return [{ id: i.id, who: i.userId === me.id ? 'You' : p.username, you: i.userId === me.id, avatar: p.avatar, text: i.body, icon: i.kind === 'record' ? 'trophy' as const : i.kind === 'duel' ? 'flash' as const : i.kind === 'raid' ? 'flame' as const : 'barbell' as const, when: agoShort(i.at, now) }];
  }).slice(0, max);
}

/* ---------- monthly seasons ---------- */
// A season is a calendar month (UTC, like the server's weeks). Season XP = the weekly XP of weeks that start in that month.
// Only people who share XP are on it. Top 3 among at least 2 people earn that month's season badge. Nothing is ever taken away.
export const seasonOf = (t: number) => new Date(t).toISOString().slice(0, 7);
export function prevSeason(season: string): string { const [y, m] = season.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }
export function seasonName(season: string): string { const [y, m] = season.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }); }
export function seasonDaysLeft(now: number): number { const d = new Date(now); const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); return Math.max(1, Math.ceil((end - now) / 86400000)); }
export type SeasonRow = { userId: string; xp: number; place: number; you: boolean };
export function seasonBoard(weeks: { userId: string; weekStart: string; weekXp: number | null }[], season: string, allowed: string[], me: string): SeasonRow[] {
  const ok = new Set([...allowed, me]);
  const sum = new Map<string, number>();
  for (const w of weeks) if (ok.has(w.userId) && w.weekStart.slice(0, 7) === season && w.weekXp != null) sum.set(w.userId, (sum.get(w.userId) ?? 0) + Math.max(0, w.weekXp));
  const rows = [...sum.entries()].filter(([, xp]) => xp > 0).sort((a, b) => b[1] - a[1]);
  let place = 0, last = -1;
  return rows.map(([userId, xp], i) => { if (xp !== last) { place = i + 1; last = xp; } return { userId, xp, place, you: userId === me }; });
}
/** Your season badge for a finished season: 1, 2 or 3 when you placed there among 2 or more people; null otherwise. */
export function seasonAward(board: SeasonRow[]): 1 | 2 | 3 | null {
  if (board.length < 2) return null;
  const mine = board.find((r) => r.you);
  return mine && mine.place <= 3 ? (mine.place as 1 | 2 | 3) : null;
}

/* ---------- co-op squad raids ---------- */
// A squad (you and up to 9 friends) fights one boss a week. Every set anyone finishes is one hit. The boss has 30 HP
// per squad member, so it is about three normal workouts each. Nobody is ranked; a boss that survives just leaves on Sunday.
export const RAID_HP_PER_MEMBER = 30;
export const raidHp = (members: number) => RAID_HP_PER_MEMBER * Math.max(1, members);
export const BOSSES: [string, string][] = [
  ['Couch Kraken', '🦑'], ['Scroll Monster', '👾'], ['Snooze Dragon', '🐉'], ['Lazy Golem', '🗿'], ['Excuse Goblin', '👹'],
  ['Sofa Serpent', '🐍'], ['Sugar Yeti', '🦍'], ['Late-Night Ghost', '👻'], ['Remote Control Robot', '🤖'], ['Fog Giant', '🌫️'],
];
/** The boss for a raid: the same for everyone in the squad (picked from the raid id). */
export function bossFor(id: string): { name: string; art: string } {
  let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [name, art] = BOSSES[h % BOSSES.length];
  return { name, art };
}
/** Boss HP left (never below 0) and whether it is down. */
export function raidState(total: number, members: number, hp?: number | null, defeatedAt?: string | null) {
  const max = hp ?? raidHp(members);
  const left = Math.max(0, max - total);
  return { max, left, down: !!defeatedAt || left === 0, pct: max ? Math.min(1, total / max) : 0 };
}
export function raidLine(total: number, members: number, mine: number, active: boolean, hp?: number | null, defeatedAt?: string | null): string {
  const r = raidState(total, members, hp, defeatedAt);
  if (r.down) return `Boss down! Your squad hit it ${total} times. Every one of you helped.`;
  if (!active) return `The boss got away with ${r.left} HP left. Squads that train together get stronger. Start another any time.`;
  if (total === 0) return `Every set anyone finishes is one hit. ${r.max} hits to win.`;
  return `${r.left} HP left. ${mine > 0 ? `You hit it ${mine} time${mine === 1 ? '' : 's'}.` : 'Finish a set to land your first hit.'}`;
}

/* ---------- cheers on the feed ---------- */
export const CHEERS: [kind: 'fire' | 'strong' | 'clap', emoji: string, label: string][] = [['fire', '🔥', 'Fire'], ['strong', '💪', 'Strong'], ['clap', '👏', 'Clap']];
export type CheerRow = { activity_id: number; user_id: string; kind: string };
/** Cheer counts per feed item, and which ones you gave. */
export function cheerCounts(rows: CheerRow[], me: string): Map<number, { counts: Record<string, number>; mine: Set<string> }> {
  const out = new Map<number, { counts: Record<string, number>; mine: Set<string> }>();
  for (const r of rows) {
    const e = out.get(r.activity_id) ?? { counts: {}, mine: new Set<string>() };
    e.counts[r.kind] = (e.counts[r.kind] ?? 0) + 1;
    if (r.user_id === me) e.mine.add(r.kind);
    out.set(r.activity_id, e);
  }
  return out;
}

/* ---------- the friends' week ---------- */
export type DayMark = 'done' | 'missed' | 'today' | 'future';
/** Monday to Sunday for one person: trained (done), a past day without a workout (missed), today (not yet) or still to come. */
export function weekMarks(days: string[], monday: string, today: string): DayMark[] {
  const set = new Set(days);
  const [y, m, d] = monday.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => {
    const t = new Date(y, m - 1, d + i);
    const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return set.has(k) ? 'done' : k < today ? 'missed' : k === today ? 'today' : 'future';
  });
}
/** Can I nudge this friend today? Only if they have not trained today, I have not nudged them today, and they allow nudges. */
export function canNudge(today: DayMark | undefined, alreadyNudged: boolean, allowNudges: boolean): boolean {
  return allowNudges && !alreadyNudged && today !== 'done';
}
export const NOTIF_ICON: Record<string, string> = { request: 'person-add', accepted: 'people', nudge: 'hand-left', cheer: 'flame', duel: 'flash', duel_beaten: 'flash', challenge: 'flag', record: 'trophy' };

// Phone alerts for friend notifications (used by friendAlerts). Beaten records come from beatenWatch instead.
export const ALERT_KINDS = ['request', 'accepted', 'nudge', 'cheer', 'duel', 'challenge', 'record'];
export const MAX_ALERTS = 3;

/** Which rows to show: unread, newer than the last one shown, of a kind we alert for; newest last, at most 3. */
export function newAlerts(rows: { id: number; kind: string; body: string; read_at?: string | null }[], lastSeen: number) {
  return rows.filter((r) => r.id > lastSeen && !r.read_at && ALERT_KINDS.includes(r.kind)).sort((a, b) => a.id - b.id).slice(-MAX_ALERTS);
}

