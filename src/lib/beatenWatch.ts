// "Your record got beaten": checks when the app opens or comes back to the front (there is no server push in
// FITSMEN), shows a phone notification for anything new, and returns duel XP that is due. Never asks for permission.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as N from 'expo-notifications';
import { supabase } from './supabase';
import { beatenAlerts, duelBonuses, type Duel, type RecordRow } from './friendsLogic';

const key = (uid: string) => `fitsmen:beaten:${uid}`;

export async function checkBeaten(uid: string, awarded: Record<string, number> | undefined): Promise<Record<string, number>> {
  if (!supabase) return {};
  try {
    const [rec, du, pp] = await Promise.all([
      supabase.from('records').select('user_id, exercise, value, source, set_at'),
      supabase.from('duels').select('*').order('created_at', { ascending: false }).limit(30),
      supabase.from('public_profiles').select('id, username'),
    ]);
    if (rec.error || pp.error) return {};
    const rows: RecordRow[] = (rec.data ?? []).map((r: any) => ({ userId: r.user_id, exercise: r.exercise, value: r.value, source: r.source, setAt: r.set_at }));
    const duels: Duel[] = du.error ? [] : (du.data ?? []).map((r: any) => ({ id: r.id, challenger: r.challenger, opponent: r.opponent, exercise: r.exercise, target: r.target, createdAt: r.created_at, expiresAt: r.expires_at, status: r.status, beatValue: r.beat_value }));
    const names = Object.fromEntries((pp.data ?? []).map((p: any) => [p.id, p.username]));
    const saved = JSON.parse((await AsyncStorage.getItem(key(uid))) ?? 'null') as { lastSeen: string; seenDuels: string[] } | null;
    const alerts = beatenAlerts(rows, duels, uid, names, saved?.lastSeen ?? null, saved?.seenDuels ?? []);
    if (alerts.length && (await N.getPermissionsAsync()).granted) {
      if (Platform.OS === 'android') await N.setNotificationChannelAsync('friends', { name: 'Friends and records', importance: N.AndroidImportance.DEFAULT });
      for (const a of alerts) await N.scheduleNotificationAsync({ content: { title: a.title, body: a.body, data: { type: 'beaten' } }, trigger: Platform.OS === 'android' ? { channelId: 'friends' } as any : null });
    }
    const seenDuels = [...new Set([...(saved?.seenDuels ?? []), ...duels.filter((d) => d.status === 'beaten').map((d) => d.id)])].slice(-100);
    await AsyncStorage.setItem(key(uid), JSON.stringify({ lastSeen: new Date().toISOString(), seenDuels }));
    return duelBonuses(duels, uid, Date.now(), awarded);
  } catch { return {}; }
}
