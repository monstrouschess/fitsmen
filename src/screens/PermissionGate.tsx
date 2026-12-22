// Required setup: FITSMEN stays on this screen until every permission the locks and reminders need is on.
// There is no skip (owner: strict workout app). It checks again whenever you come back from Android settings, and
// comes back if a permission is turned off later. Not shown where the native lock does not exist (Expo Go, web).
import React, { useEffect, useState } from 'react';
import { AppState, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { colors, font, radius, space, type } from '../theme';
import { status, reliability, openUsageAccessSettings, openOverlaySettings, openExactAlarmSettings, openBatterySettings, openAutoStartSettings } from '../lib/focusLock';
import { requiredSetup, type SetupId, type SetupStep } from '../lib/lockLogic';

const AUTO_KEY = 'fitsmen:autostart-confirmed';

function read(autoOk: boolean): SetupStep[] | null {
  const st = status(); const rel = reliability();
  if (!st.available || !rel) return null;   // no native lock here: nothing to require
  return requiredSetup({ usageAccess: st.usageAccess, overlay: st.overlay, ...rel }, autoOk);
}

/** The app stays mounted underneath (so nothing running, like the camera, is torn down if a check flickers);
 *  the setup screen covers it completely until setup is complete, with no way past it. */
export default function PermissionGate({ children }: { children: React.ReactNode }) {
  const [autoOk, setAutoOk] = useState<boolean | null>(null);
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const [opened, setOpened] = useState<SetupId | null>(null);
  useEffect(() => { AsyncStorage.getItem(AUTO_KEY).then((v) => setAutoOk(v === '1')).catch(() => setAutoOk(false)); }, []);
  useEffect(() => {
    if (autoOk === null) return;
    const check = () => setSteps(read(autoOk));
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    const t = setInterval(check, 1500);
    return () => { sub.remove(); clearInterval(t); };
  }, [autoOk]);
  const missing = steps?.filter((s) => !s.done) ?? [];
  const blocking = autoOk !== null && steps !== null && missing.length > 0;
  useEffect(() => {
    if (!blocking) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);   // Back does not get past it
    return () => sub.remove();
  }, [blocking]);
  // Same tree whether or not the setup screen shows, so the app underneath is never rebuilt.
  if (!blocking) return <View style={{ flex: 1 }}>{children}</View>;

  const open = async (id: SetupId) => {
    setOpened(id);
    if (id === 'usage') openUsageAccessSettings();
    else if (id === 'overlay') openOverlaySettings();
    else if (id === 'alarms') openExactAlarmSettings();
    else if (id === 'battery') openBatterySettings();
    else if (id === 'autostart') openAutoStartSettings();
    else if (id === 'notifications') {
      try { const r = await Notifications.requestPermissionsAsync(); if (!r.granted) Linking.openSettings(); } catch { Linking.openSettings(); }
    }
  };
  const confirmAuto = () => { AsyncStorage.setItem(AUTO_KEY, '1').catch(() => {}); setAutoOk(true); };
  const done = steps!.length - missing.length;

  return (
    <View style={{ flex: 1 }}>
    {children}
    <View style={[StyleSheet.absoluteFill, s.screen]}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={s.page}>
          <Text style={s.kicker}>{done} of {steps!.length} done</Text>
          <Text style={s.title}>Turn these on to use FITSMEN</Text>
          <Text style={s.lead}>The workout lock, the bedtime lock and your reminders don't work without them. You can't skip this. Tap each one, switch FITSMEN on, then come back.</Text>
          <View style={s.bar}><View style={[s.fill, { width: `${Math.round((done / steps!.length) * 100)}%` }]} /></View>
          {steps!.map((st) => (
            <View key={st.id} style={[s.card, st.done && s.cardDone]}>
              <View style={[s.icon, st.done && { backgroundColor: 'rgba(61,220,132,0.18)' }]}>
                <Ionicons name={(st.done ? 'checkmark' : st.icon) as any} size={20} color={st.done ? '#3DDC84' : '#FFFFFF'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{st.title}</Text>
                <Text style={s.cardText}>{st.detail}</Text>
                {!st.done && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                    <Pressable onPress={() => open(st.id)} style={s.btn} accessibilityRole="button" accessibilityLabel={`Turn on ${st.title}`}><Text style={s.btnText}>Turn on</Text></Pressable>
                    {st.id === 'autostart' && opened === 'autostart' && <Pressable onPress={confirmAuto} style={[s.btn, s.btnGhost]} accessibilityRole="button"><Text style={[s.btnText, { color: '#FFFFFF' }]}>I switched it on</Text></Pressable>}
                  </View>
                )}
              </View>
            </View>
          ))}
          <Text style={s.foot}>Calls and emergency calls always work, even when apps are locked.</Text>
        </ScrollView>
      </SafeAreaView>
    </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0E0E14' },
  page: { padding: 22, paddingBottom: 48 },
  kicker: { fontFamily: font.semibold, fontSize: 13, color: '#B58CFF', marginTop: space.md },
  title: { fontFamily: font.display, fontSize: 30, lineHeight: 34, color: '#FFFFFF', marginTop: 6, letterSpacing: -0.8 },
  lead: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: 'rgba(255,255,255,0.72)', marginTop: 10 },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)', marginTop: space.lg, marginBottom: space.md, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: '#3DDC84' },
  card: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.06)', marginBottom: 10 },
  cardDone: { opacity: 0.55 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#5B3DF5', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: font.semibold, fontSize: 16, color: '#FFFFFF' },
  cardText: { fontFamily: font.regular, fontSize: 13.5, lineHeight: 19, color: 'rgba(255,255,255,0.65)', marginTop: 2 },
  btn: { height: 38, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: 'rgba(255,255,255,0.14)' },
  btnText: { fontFamily: font.semibold, fontSize: 14, color: '#0E0E14' },
  foot: { fontFamily: font.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.5)', marginTop: space.md, textAlign: 'center' },
});
