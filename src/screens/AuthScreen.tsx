import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Card, PrimaryButton, Field, Chip, Button } from '../components/ui';
import { colors, space, type } from '../theme';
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
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: 60 }} keyboardShouldPersistTaps="handled">
        <Text style={type.display}>fitsmen</Text>
        <Text style={[type.title, { marginTop: space.lg }]}>{titles[mode]}</Text>
        {!supabase && (
          <Card style={{ marginVertical: space.md, borderColor: colors.warning + '77' }}>
            <Text style={type.body}>Accounts are switched off because Supabase is not set up yet. Nothing below will log you in. See the README, step "Supabase".</Text>
          </Card>
        )}
        <View style={{ marginTop: space.md }}>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          {mode === 'reset' && <Field label="Code from your email" value={code} onChangeText={setCode} keyboardType="number-pad" />}
          {mode !== 'forgot' && <Field label={mode === 'reset' ? 'New password' : 'Password'} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" />}
        </View>
        {msg ? <Text style={[type.caption, { marginBottom: 12, color: colors.text }]}>{msg}</Text> : null}
        <PrimaryButton label={busy ? 'Please wait…' : { login: 'Log in', signup: 'Sign up', forgot: 'Send reset code', reset: 'Update password' }[mode]} onPress={supabase && !busy ? run : undefined} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.lg }}>
          {mode !== 'login' && <Button size="sm" label="Log in" onPress={() => setMode('login')} />}
          {mode !== 'signup' && <Button size="sm" label="Sign up" onPress={() => setMode('signup')} />}
          {mode !== 'forgot' && <Button size="sm" label="Forgot password" onPress={() => setMode('forgot')} />}
        </View>
        <View style={{ marginTop: space.xl }}>
          <Text style={[type.caption, { marginBottom: 8 }]}>No account yet? You can try the app on this phone only. Your data is kept on the device and is not backed up.</Text>
          <Button size="sm" label="Continue without an account" onPress={() => set({ localOnly: true })} />
        </View>
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
