import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
/** null when credentials are missing: the app then runs local-only and never pretends to log in. */
export const supabase = url && key
  ? createClient(url, key, { auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: 'pkce' } })
  : null;

/**
 * The login saved on this phone, read straight from storage. supabase.auth.getSession() is not used for starting the app:
 * with no internet and an expired token it waits about 30 seconds and then answers "no session", which showed the login
 * page to people who were logged in. The saved login lets them in; the token renews itself when the internet is back.
 */
export async function savedSession(): Promise<any | null> {
  if (!url) return null;
  try { const j = JSON.parse((await AsyncStorage.getItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`)) ?? 'null'); const s = j?.currentSession ?? j; return s?.user?.id && s?.refresh_token ? s : null; } catch { return null; }
}
/** Only a real sign-out (or a login that was refused) logs someone out here. "No session" while offline does not. */
export const nextSession = <T,>(event: string, incoming: T | null, current: T | null): T | null => incoming ?? (event === 'SIGNED_OUT' ? null : current);
