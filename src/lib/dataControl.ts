import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { File, Paths } from 'expo-file-system';
import { supabase } from './supabase';
import { isLocalKey } from './privacy';
import { stopSpeaking } from './speak';

export type R = { ok: true } | { ok: false; message: string };
/** Removes everything FITSMEN saved on this phone: profile, chats, timers, scheduled reminders. The caller resets in-memory state. */
export async function wipeLocal(): Promise<R> {
  try {
    stopSpeaking();
    const keys = (await AsyncStorage.getAllKeys()).filter(isLocalKey); if (keys.length) await AsyncStorage.multiRemove(keys);
    try { await Notifications.cancelAllScheduledNotificationsAsync(); } catch { /* reminders may not be allowed; nothing to cancel */ }
    return { ok: true };
  } catch { return { ok: false, message: 'Some local data could not be removed. Try again.' }; }
}
export async function deleteCloudRow(userId: string): Promise<R> {
  if (!supabase) return { ok: false, message: 'Cloud is not set up in this app.' };
  const { error } = await supabase.from('profiles').delete().eq('id', userId);
  return error ? { ok: false, message: 'Your cloud data could not be deleted right now. Check your connection and try again.' } : { ok: true };
}
/** Needs the deployed delete-account function (it uses the server-side admin key, which is never in the app). */
export async function deleteAccount(): Promise<R> {
  if (!supabase) return { ok: false, message: 'Cloud is not set up in this app.' };
  const { error } = await supabase.functions.invoke('delete-account', { body: {} });
  return error ? { ok: false, message: 'The account could not be deleted. The delete-account function may not be deployed yet (see the README), or you are offline.' } : { ok: true };
}
export async function writeExportFile(json: string): Promise<{ ok: true; uri: string } | { ok: false; message: string }> {
  try { const f = new File(Paths.cache, 'fitsmen-export.json'); f.create({ overwrite: true }); f.write(json); return { ok: true, uri: f.uri }; } catch { return { ok: false, message: 'The export file could not be created.' }; }
}
export async function shareFile(uri: string): Promise<R> {
  try { const S = require('expo-sharing'); if (!(await S.isAvailableAsync())) return { ok: false, message: 'Sharing is not available on this phone.' }; await S.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Export FITSMEN data' }); return { ok: true }; } catch { return { ok: false, message: 'The share sheet could not be opened.' }; }
}
