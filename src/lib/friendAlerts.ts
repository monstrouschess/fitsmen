// Friend notifications on the phone: "Asfan accepted your friend request", "Sam nudged you", cheers, duels and raids.
// FITSMEN has no server push yet, so this checks when the app opens, when it comes back to the front, and every
// minute while it is open. Only new, unread items are shown, at most 3 at a time. Never asks for permission.
// Beaten records and finished duels are already shown by beatenWatch, so "duel_beaten" is skipped here.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as N from 'expo-notifications';
import { supabase } from './supabase';
import { newAlerts } from './friendsLogic';

const key = (uid: string) => `fitsmen:notif-seen:${uid}`;
export async function checkFriendAlerts(uid: string): Promise<void> {
  if (!supabase) return;
  try {
    const raw = await AsyncStorage.getItem(key(uid));
    const { data, error } = await supabase.from('notifications').select('id, kind, body, read_at').order('id', { ascending: false }).limit(20);
    if (error || !data) return;
    const top = data.reduce((m: number, r: any) => Math.max(m, Number(r.id)), 0);
    // First run on this phone: remember where we are without showing old items.
    if (raw == null) { await AsyncStorage.setItem(key(uid), String(top)); return; }
    const show = newAlerts(data as any, Number(raw) || 0);
    if (top > (Number(raw) || 0)) await AsyncStorage.setItem(key(uid), String(top));
    if (!show.length || !(await N.getPermissionsAsync()).granted) return;
    if (Platform.OS === 'android') await N.setNotificationChannelAsync('friends', { name: 'Friends and records', importance: N.AndroidImportance.DEFAULT });
    for (const a of show) await N.scheduleNotificationAsync({ content: { title: 'FITSMEN', body: a.body, data: { type: 'friend', kind: a.kind } }, trigger: Platform.OS === 'android' ? { channelId: 'friends' } as any : null });
  } catch { /* offline or table not there yet: try again later */ }
}

/** Runs the check on start, on resume and every 60 s while the app is open. Returns a stop function. */
export function startFriendAlerts(uid: string): () => void {
  checkFriendAlerts(uid);
  const t = setInterval(() => { if (AppState.currentState === 'active') checkFriendAlerts(uid); }, 60_000);
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkFriendAlerts(uid); });
  return () => { clearInterval(t); sub.remove(); };
}
