// Unread chat messages: the badges in the app and one phone notification per friend. FITSMEN has no server push yet,
// so this checks when the app opens, when it comes back to the front, and every 10 seconds while it is open.
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as N from 'expo-notifications';
import { loadNames, loadUnread } from './chatApi';
import { chatAlerts, unreadCounts } from './chatLogic';

let counts: Record<string, number> = {};
let wanted: string | null = null;       // a chat to open, from a tapped notification
let openWith: string | null = null;     // the chat on screen now
let user: string | null = null;
let running = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const useUnreadChats = () => useSyncExternalStore(subscribe, () => counts, () => counts);
export const useWantedChat = () => useSyncExternalStore(subscribe, () => wanted, () => wanted);
export function wantChat(friendId: string | null) { wanted = friendId; tell(); }

/** The chat screen says which chat is open: it gets no alerts, and its waiting notification is cleared. */
export function setOpenChat(friendId: string | null) {
  openWith = friendId;
  if (!friendId) return;
  if (counts[friendId]) { const { [friendId]: _, ...rest } = counts; counts = rest; tell(); }
  try { N.dismissNotificationAsync(`chat-${friendId}`).catch(() => undefined); } catch { /* not on this device */ }
}

export async function checkChats(uid: string): Promise<void> {
  if (running) return;
  running = true;
  try {
    const rows = await loadUnread(uid);
    if (user !== uid) return;   // logged out meanwhile
    const next = unreadCounts(rows.filter((r) => r.from_user !== openWith));
    if (JSON.stringify(next) !== JSON.stringify(counts)) { counts = next; tell(); }
    const key = `fitsmen:chat-seen:${uid}`;
    const raw = await AsyncStorage.getItem(key);
    const top = rows.reduce((m, r) => Math.max(m, Number(r.id)), Number(raw) || 0);
    if (raw == null || top > Number(raw)) await AsyncStorage.setItem(key, String(top));
    if (raw == null) return;    // first run on this phone: the badges show what is waiting, without a burst of alerts
    const alerts = chatAlerts(rows, Number(raw) || 0, openWith);
    if (!alerts.length || !(await N.getPermissionsAsync()).granted) return;
    if (Platform.OS === 'android') await N.setNotificationChannelAsync('chat', { name: 'Messages from friends', importance: N.AndroidImportance.HIGH });
    const names = await loadNames(alerts.map((a) => a.friendId));
    for (const a of alerts) await N.scheduleNotificationAsync({ identifier: `chat-${a.friendId}`, content: { title: names[a.friendId] ?? 'New message', body: a.body, data: { type: 'chat', friendId: a.friendId } }, trigger: Platform.OS === 'android' ? { channelId: 'chat' } as any : null });
  } catch { /* offline, or the server does not have chat yet: try again later */ }
  finally { running = false; }
}

export function startChatWatch(uid: string): () => void {
  user = uid; checkChats(uid);
  const t = setInterval(() => { if (AppState.currentState === 'active') checkChats(uid); }, 10_000);
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkChats(uid); });
  return () => { clearInterval(t); sub.remove(); user = null; counts = {}; tell(); };
}
