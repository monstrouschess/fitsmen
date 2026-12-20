import { readFileSync } from 'fs';
import { signInWithGoogle, paramOf, AUTH_REDIRECT, GoogleDeps } from '../src/lib/googleAuth';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const throwsMsg = async (p: Promise<unknown>) => { try { await p; return null; } catch (e: any) { return String(e.message); } };

const deps = (over: Partial<GoogleDeps> = {}, log: string[] = []): GoogleDeps => ({
  startOAuth: async (r) => { log.push(`start:${r}`); return { url: 'https://p.supabase.co/auth/v1/authorize?provider=google', error: null }; },
  openBrowser: async (u, r) => { log.push(`open:${u}|${r}`); return { type: 'success', url: `${AUTH_REDIRECT}?code=abc%2D123` }; },
  exchange: async (c) => { log.push(`exchange:${c}`); return { error: null }; },
  ...over,
});

(async () => {
  const log: string[] = [];
  ok('happy path signs in', (await signInWithGoogle(deps({}, log))) === 'ok');
  ok('asks Supabase to come back to the app link', log[0] === 'start:fitsmen://auth-callback');
  ok('opens the Google page and waits for the app link', log[1] === 'open:https://p.supabase.co/auth/v1/authorize?provider=google|fitsmen://auth-callback');
  ok('swaps the decoded one-time code for a session', log[2] === 'exchange:abc-123');

  const l2: string[] = [];
  ok('closing the browser is "cancelled", not an error', (await signInWithGoogle(deps({ openBrowser: async () => ({ type: 'cancel' }) }, l2))) === 'cancelled' && !l2.some((x) => x.startsWith('exchange')));
  ok('dismissed browser is "cancelled"', (await signInWithGoogle(deps({ openBrowser: async () => ({ type: 'dismiss' }) }))) === 'cancelled');
  ok('Google error is shown in words', (await throwsMsg(signInWithGoogle(deps({ openBrowser: async () => ({ type: 'success', url: `${AUTH_REDIRECT}?error=access_denied&error_description=The+user+denied+access` }) })))) === 'Google sign-in failed: The user denied access');
  ok('error in the #fragment is read too', (await throwsMsg(signInWithGoogle(deps({ openBrowser: async () => ({ type: 'success', url: `${AUTH_REDIRECT}#error=server_error` }) })))) === 'Google sign-in failed: server_error');
  ok('no code and no error -> clear retry message', (await throwsMsg(signInWithGoogle(deps({ openBrowser: async () => ({ type: 'success', url: AUTH_REDIRECT }) })))) === 'Google sign-in did not finish. Try again.');
  ok('Google not enabled on the server -> message, no browser', await (async () => { const l: string[] = []; const m = await throwsMsg(signInWithGoogle(deps({ startOAuth: async () => ({ url: null, error: { message: 'Unsupported provider: provider is not enabled' } }) }, l))); return m === 'Unsupported provider: provider is not enabled' && !l.some((x) => x.startsWith('open')); })());
  ok('failed code swap is reported', (await throwsMsg(signInWithGoogle(deps({ exchange: async () => ({ error: { message: 'invalid flow state' } }) })))) === 'invalid flow state');
  ok('paramOf ignores other params and bad encoding', paramOf('fitsmen://auth-callback?x=1&code=z9', 'code') === 'z9' && paramOf('fitsmen://a?code=%E0%A4%A', 'code') === null && paramOf('fitsmen://a', 'code') === null);

  const screen = readFileSync('src/screens/AuthScreen.tsx', 'utf8');
  const client = readFileSync('src/lib/supabase.ts', 'utf8');
  ok('Supabase client uses PKCE so the code is useless to others', client.includes("flowType: 'pkce'"));
  ok('login screen has a "Continue with Google" button, only when accounts are on', screen.includes('Continue with Google') && screen.includes("{supabase && (mode === 'login' || mode === 'signup') && <>"));
  ok('Google sign-in uses the system browser session, not a WebView', screen.includes('WebBrowser.openAuthSessionAsync') && !/WebView/.test(screen));
  ok('sign-up no longer tells people to check their email', !screen.includes('Check your email to confirm'));
  ok('invite links ignore the sign-in callback', !/auth-callback/.test(readFileSync('src/lib/inviteLink.ts', 'utf8')) && /fitsmen:\\\/\\\/invite/.test(readFileSync('src/lib/inviteLink.ts', 'utf8')));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
