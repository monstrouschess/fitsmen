// "Continue with Google": Supabase runs the Google sign-in in a browser tab,
// then sends the phone back to fitsmen://auth-callback?code=... and the app swaps
// that one-time code for a session (PKCE, so the code is useless to anyone else).
export const AUTH_REDIRECT = 'fitsmen://auth-callback';

export type GoogleDeps = {
  startOAuth: (redirectTo: string) => Promise<{ url: string | null; error: { message: string } | null }>;
  openBrowser: (url: string, redirectTo: string) => Promise<{ type: string; url?: string }>;
  exchange: (code: string) => Promise<{ error: { message: string } | null }>;
};

/** 'ok' when signed in, 'cancelled' when the person closed the browser. Throws with a readable message otherwise. */
export async function signInWithGoogle(d: GoogleDeps): Promise<'ok' | 'cancelled'> {
  const { url, error } = await d.startOAuth(AUTH_REDIRECT);
  if (error || !url) throw new Error(error?.message ?? 'Google sign-in is not available right now.');
  const res = await d.openBrowser(url, AUTH_REDIRECT);
  if (res.type !== 'success' || !res.url) return 'cancelled';
  const code = paramOf(res.url, 'code');
  if (!code) {
    const why = paramOf(res.url, 'error_description') ?? paramOf(res.url, 'error');
    throw new Error(why ? `Google sign-in failed: ${why}` : 'Google sign-in did not finish. Try again.');
  }
  const { error: e2 } = await d.exchange(code);
  if (e2) throw new Error(e2.message);
  return 'ok';
}

/** Reads a parameter from the query or the #fragment of a callback link. */
export function paramOf(url: string, name: string): string | null {
  const parts = url.split(/[?#]/).slice(1).join('&');
  for (const kv of parts.split('&')) {
    const i = kv.indexOf('=');
    if (i > 0 && kv.slice(0, i) === name) {
      try { return decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')) || null; } catch { return null; }
    }
  }
  return null;
}
