// Friends chat: the parts that need no phone or server (tested in scripts/test-chat.ts).
export type Row = { id: number; from_user: string; to_user: string; body: string; client_id?: string; created_at: string; read_at: string | null };
export type Msg = { key: string; id: number | null; mine: boolean; text: string; at: string; read: boolean; state: 'sent' | 'sending' | 'failed' };
export type Pending = { clientId: string; text: string; at: string; failed: boolean };
export type Head = { friendId: string; text: string; at: string; mine: boolean };
export type Unread = { id: number; from_user: string; body: string };

export const MAX_MESSAGE = 500;
export const PAGE = 50;

/** An id made on the phone for one message, so sending again after a lost answer never makes a second copy. */
export function newClientId(rand: () => number = Math.random): string {
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(rand() * 16).toString(16));
}

/** New rows added to what is already on screen, oldest first, each message once. */
export function addRows(have: Row[], more: Row[]): Row[] {
  const m = new Map(have.map((r) => [r.id, r]));
  for (const r of more) m.set(r.id, r);
  return [...m.values()].sort((a, b) => a.id - b.id);
}

/**
 * Puts the newest page over what is on screen: messages deleted by either person disappear, older pages stay.
 * known: the newest id on screen when the page was asked for. Anything newer was sent meanwhile and is kept.
 */
export function replaceNewest(have: Row[], page: Row[], known: number): Row[] {
  const from = page.length < PAGE ? 0 : Math.min(...page.map((r) => r.id));
  return addRows(have.filter((r) => r.id < from || r.id > known), page);
}

/** What the chat shows, oldest first: saved messages, then the ones still being sent. */
export function toMessages(rows: Row[], pending: Pending[], me: string): Msg[] {
  const saved = new Set(rows.map((r) => r.client_id));
  return [
    ...rows.map((r): Msg => ({ key: r.client_id ?? String(r.id), id: r.id, mine: r.from_user === me, text: r.body, at: r.created_at, read: !!r.read_at, state: 'sent' })),
    ...pending.filter((p) => !saved.has(p.clientId)).map((p): Msg => ({ key: p.clientId, id: null, mine: true, text: p.text, at: p.at, read: false, state: p.failed ? 'failed' : 'sending' })),
  ];
}

export const headOf = (r: Row, me: string): Head => ({ friendId: r.from_user === me ? r.to_user : r.from_user, text: r.body, at: r.created_at, mine: r.from_user === me });

/** Chat list: friends you have talked to first (newest on top), then the rest by name. */
export function chatOrder<F extends { id: string; username: string }>(friends: F[], heads: Head[]): { f: F; head: Head | null }[] {
  const by = new Map(heads.map((h) => [h.friendId, h]));
  return friends.map((f) => ({ f, head: by.get(f.id) ?? null }))
    .sort((a, b) => (b.head ? Date.parse(b.head.at) : 0) - (a.head ? Date.parse(a.head.at) : 0) || a.f.username.localeCompare(b.f.username));
}

export function unreadCounts(rows: Pick<Unread, 'from_user'>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.from_user] = (out[r.from_user] ?? 0) + 1;
  return out;
}

/** One phone alert per friend for messages newer than the last one alerted, never for the chat that is open. */
export function chatAlerts(rows: Unread[], lastSeen: number, openWith: string | null): { friendId: string; body: string; count: number }[] {
  const by = new Map<string, Unread[]>();
  for (const r of rows) if (r.id > lastSeen && r.from_user !== openWith) by.set(r.from_user, [...(by.get(r.from_user) ?? []), r]);
  return [...by].map(([friendId, list]) => {
    const newest = list.reduce((a, b) => (b.id > a.id ? b : a));
    return { friendId, count: list.length, body: list.length > 1 ? `${list.length} new messages: ${newest.body}` : newest.body };
  });
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function clockText(at: string): string {
  const d = new Date(at), h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export function dayLabel(at: string, now: number): string {
  const d = new Date(at), n = new Date(now), y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(d, n)) return 'Today';
  if (sameDay(d, y)) return 'Yesterday';
  if (now - d.getTime() < 6 * 86400000) return DAYS[d.getDay()];
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === n.getFullYear() ? '' : ` ${d.getFullYear()}`}`;
}
/** Chat list time: the clock for today, otherwise the day. */
export const headTime = (at: string, now: number) => (dayLabel(at, now) === 'Today' ? clockText(at) : dayLabel(at, now));
/** The day heading above a message, or null when the one before it is from the same day. */
export const dayBreak = (prev: Msg | undefined, m: Msg, now: number) => (prev && sameDay(new Date(prev.at), new Date(m.at)) ? null : dayLabel(m.at, now));
