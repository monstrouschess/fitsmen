import React, { useState } from 'react';
import { ScrollView, Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, PrimaryButton, Field, Button, Notice } from '../components/ui';
import { colors, font, space, type } from '../theme';
import { supabase } from '../lib/supabase';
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
        if (!data.session) setMsg('Account created. Check your email to confirm, then log in.');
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
const s = StyleSheet.create({
  wordmark: { fontFamily: font.display, fontSize: 30, letterSpacing: 2, color: colors.text },
  local: { marginTop: space.xl, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
});
