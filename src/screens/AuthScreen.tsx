import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, PrimaryButton, Field, Button, Notice } from '../components/ui';
import { colors, font, space, type } from '../theme';
import { supabase } from '../lib/supabase';
import * as WebBrowser from 'expo-web-browser';
import Svg, { Path } from 'react-native-svg';
import { signInWithGoogle } from '../lib/googleAuth';
import { useGuardedPress } from '../components/ui';
import { useStore } from '../store';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
export default function AuthScreen() {
  const { set } = useStore();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!supabase) return;
    setBusy(true); setMsg('');
    try {
      if (!email.includes('@')) throw new Error('Enter a valid email address.');
      if (mode !== 'forgot' && pw.length < 8) throw new Error('Password must be at least 8 characters.');
      if (mode === 'login') { const { error } = await supabase.auth.signInWithPassword({ email, password: pw }); if (error) throw error; }
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password: pw }); if (error) throw error;
        if (!data.session) setMsg('Account created. Log in with your email and password.');
      }
      if (mode === 'forgot') { const { error } = await supabase.auth.resetPasswordForEmail(email); if (error) throw error; setMsg('If that email has an account, a reset code is on its way.'); setMode('reset'); }
      if (mode === 'reset') {
        const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'recovery' }); if (error) throw error;
        const { error: e2 } = await supabase.auth.updateUser({ password: pw }); if (e2) throw e2;
        setMsg('Password updated. You are logged in.');
      }
    } catch (e: any) { setMsg(e.message ?? 'Something went wrong. Try again.'); }
    setBusy(false);
  };
  const google = async () => {
    if (!supabase || busy) return;
    setBusy(true); setMsg('');
    try {
      await signInWithGoogle({
        startOAuth: async (redirectTo) => { const { data, error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } }); return { url: data?.url ?? null, error }; },
        openBrowser: (url, redirectTo) => WebBrowser.openAuthSessionAsync(url, redirectTo),
        exchange: async (code) => { const { error } = await supabase!.auth.exchangeCodeForSession(code); return { error }; },
      });
    } catch (e: any) { setMsg(e.message ?? 'Google sign-in failed. Try again.'); }
    setBusy(false);
  };
  const titles = { login: 'Welcome back', signup: 'Create your account', forgot: 'Forgot password', reset: 'Set a new password' };
  return (
    <Screen><SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 56, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
        <Text style={s.wordmark} accessibilityRole="header">FITSMEN</Text>
        <Text style={[type.caption, { marginTop: 4 }]}>Train, recover, keep going. Free, with no ads.</Text>
        <Text style={[type.display, { marginTop: space.xl }]}>{titles[mode]}</Text>
        {!supabase && (
          <View style={{ marginTop: space.md }}>
            <Notice text={'Accounts are switched off because Supabase is not set up yet. Nothing below will log you in. See the README, step "Supabase".'} />
          </View>
        )}
        <View style={{ marginTop: space.lg }}>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!!supabase} />
          {mode === 'reset' && <Field label="Code from your email" value={code} onChangeText={setCode} keyboardType="number-pad" />}
          {mode !== 'forgot' && <Field label={mode === 'reset' ? 'New password' : 'Password'} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" editable={!!supabase} hint={mode === 'signup' || mode === 'reset' ? 'At least 8 characters.' : undefined} />}
        </View>
        {msg ? <Text style={[type.body, { marginBottom: 12 }]}>{msg}</Text> : null}
        <PrimaryButton label={busy ? 'Please wait…' : { login: 'Log in', signup: 'Sign up', forgot: 'Send reset code', reset: 'Update password' }[mode]} onPress={supabase && !busy ? run : undefined} />
        {supabase && (mode === 'login' || mode === 'signup') && <>
          <View style={s.or}><View style={s.rule} /><Text style={[type.caption, { marginHorizontal: 12 }]}>or</Text><View style={s.rule} /></View>
          <GoogleButton onPress={google} disabled={busy} />
        </>}
        {supabase && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
          {mode !== 'login' && <Button size="sm" variant="ghost" label="Log in" onPress={() => setMode('login')} />}
          {mode !== 'signup' && <Button size="sm" variant="ghost" label="Create an account" onPress={() => setMode('signup')} />}
          {mode !== 'forgot' && <Button size="sm" variant="ghost" label="Forgot password" onPress={() => setMode('forgot')} />}
        </View>}
        <View style={s.local}>
          <Text style={type.title}>Use it without an account</Text>
          <Text style={[type.caption, { marginTop: 4, marginBottom: 14 }]}>Everything works on this phone only. Your data stays on the device and is not backed up. The AI coach needs an account.</Text>
          <Button label="Continue without an account" variant={supabase ? 'secondary' : 'primary'} onPress={() => set({ localOnly: true })} />
        </View>
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
/** Google's own sign-in button style: white, outlined, the multicolour G. */
function GoogleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { press } = useGuardedPress(onPress);
  return (
    <Pressable onPress={disabled ? undefined : press} accessibilityRole="button" accessibilityLabel="Continue with Google" accessibilityState={{ disabled }}
      style={({ pressed }) => [s.google, pressed && { opacity: 0.85 }, disabled && { opacity: 0.5 }]}>
      <Svg width={20} height={20} viewBox="0 0 48 48">
        <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </Svg>
      <Text style={s.googleText}>Continue with Google</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center', marginVertical: 14 },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  google: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 54, borderRadius: 999, borderWidth: 1, borderColor: '#DADCE0', backgroundColor: '#FFFFFF' },
  googleText: { fontFamily: font.medium, fontSize: 16, color: '#1F1F1F' },
  wordmark: { fontFamily: font.display, fontSize: 22, letterSpacing: 3, color: colors.text },
  local: { marginTop: space.xl, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
});
