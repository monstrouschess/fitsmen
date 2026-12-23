// Friends chat, network side. Reads go straight to Supabase (row rules: only the two friends can see a chat);
// sending, marking as read, deleting and reporting go through the friends function.
import { supabase } from './supabase';
import { call, FriendsError } from './friendsApi';
import { headOf, PAGE, type Head, type Row, type Unread } from './chatLogic';

const COLS = 'id, from_user, to_user, body, client_id, created_at, read_at';
async function read<T>(p: PromiseLike<{ data: any; error: any }>): Promise<T[]> {
  const r = await Promise.race([Promise.resolve(p).catch(() => { throw new FriendsError('offline'); }), new Promise<never>((_, no) => setTimeout(() => no(new FriendsError('timeout')), 12000))]);
  if (r.error) throw new FriendsError(/JWT|token/i.test(r.error.message ?? '') ? 'session_expired' : /fetch|network/i.test(r.error.message ?? '') ? 'offline' : 'server');
  return r.data ?? [];
}
/** Messages with one friend, newest first: the newest page, only those after an id, or the page before an id. */
export function loadMessages(friendId: string, at: { after?: number; before?: number } = {}): Promise<Row[]> {
  if (!supabase) return Promise.reject(new FriendsError('not_configured'));
  let q = supabase.from('messages').select(COLS).or(`from_user.eq.${friendId},to_user.eq.${friendId}`);
  if (at.after) q = q.gt('id', at.after);
  if (at.before) q = q.lt('id', at.before);
  return read<Row>(q.order('id', { ascending: false }).limit(PAGE));
}
export async function loadHeads(me: string): Promise<Head[]> {
  if (!supabase) return [];
  return (await read<Row>(supabase.from('chat_heads').select('id, from_user, to_user, body, created_at, read_at'))).map((r) => headOf(r, me));
}
export async function loadUnread(me: string): Promise<Unread[]> {
  if (!supabase) return [];
  return read<Unread>(supabase.from('messages').select('id, from_user, body').eq('to_user', me).is('read_at', null).order('id', { ascending: false }).limit(200));
}
export async function loadNames(ids: string[]): Promise<Record<string, string>> {
  if (!supabase || !ids.length) return {};
  return Object.fromEntries((await read<any>(supabase.from('public_profiles').select('id, username').in('id', ids))).map((p) => [p.id, p.username]));
}
export const sendMessage = (friendId: string, text: string, clientId: string) => call<{ id: number; at: string }>('sendMessage', { friendId, text, clientId });
export const markRead = (friendId: string, upTo: number) => call('readMessages', { friendId, upTo });
export const deleteMessage = (messageId: number) => call('deleteMessage', { messageId });
export const reportMessage = (messageId: number, category: string) => call('reportMessage', { messageId, category });
