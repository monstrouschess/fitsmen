// WEB DESIGN PREVIEW ONLY (FITSMEN_PREVIEW_FRIENDS=1). Made-up messages, never bundled for Android.
import { headOf, type Row, type Unread } from '../../src/lib/chatLogic';
import { FriendsError } from './friendsError';
const ME = '00000000-0000-0000-0000-0000000000a1';
const now = Date.now();
const mk = (id: number, from: string, to: string, body: string, minAgo: number, read = true): Row => ({ id, from_user: from, to_user: to, body, client_id: `c${id}`, created_at: new Date(now - minAgo * 60e3).toISOString(), read_at: read ? new Date(now).toISOString() : null });
let rows: Row[] = [
  ...Array.from({ length: 60 }, (_, i) => mk(i + 1, i % 2 ? ME : 'f4', i % 2 ? 'f4' : ME, `Older message ${i + 1}`, 5000 - i * 10)),
  mk(101, 'f1', ME, 'Did legs today, stairs are my enemy now', 1500), mk(102, ME, 'f1', 'Haha same. Plank rematch on Friday?', 1490), mk(103, 'f1', ME, "You're on. 95 seconds is the number to beat.", 40, false), mk(104, 'f1', ME, 'Bring your A game 💪', 39, false),
  mk(105, ME, 'f5', 'Good session yesterday', 3000),
];
let id = 200;
const wait = () => new Promise((r) => setTimeout(r, 250));
const withFriend = (f: string) => rows.filter((r) => r.from_user === f || r.to_user === f);
export async function loadMessages(f: string, at: { after?: number; before?: number } = {}) { await wait(); return withFriend(f).filter((r) => (!at.after || r.id > at.after) && (!at.before || r.id < at.before)).sort((a, b) => b.id - a.id).slice(0, 50); }
export async function loadHeads() { await wait(); return ['f1', 'f2', 'f4', 'f5'].flatMap((f) => { const l = withFriend(f); return l.length ? [headOf(l[l.length - 1], ME)] : []; }); }
export async function loadUnread(): Promise<Unread[]> { return rows.filter((r) => r.to_user === ME && !r.read_at); }
export async function loadNames() { return {}; }
export async function sendMessage(f: string, text: string, clientId: string) {
  await wait();
  if (text === 'fail') throw new FriendsError('offline');
  const r: Row = { id: ++id, from_user: ME, to_user: f, body: text, client_id: clientId, created_at: new Date().toISOString(), read_at: null }; rows.push(r);
  setTimeout(() => { rows = rows.map((x) => (x.id === r.id ? { ...x, read_at: new Date().toISOString() } : x)); rows.push({ id: ++id, from_user: f, to_user: ME, body: 'Nice one', client_id: `r${id}`, created_at: new Date().toISOString(), read_at: null }); }, 2000);
  return { id: r.id, at: r.created_at };
}
export async function markRead(f: string, upTo: number) { rows = rows.map((r) => (r.from_user === f && r.id <= upTo ? { ...r, read_at: r.read_at ?? new Date().toISOString() } : r)); }
export async function deleteMessage(m: number) { await wait(); rows = rows.filter((r) => r.id !== m); }
export async function reportMessage() { await wait(); }
