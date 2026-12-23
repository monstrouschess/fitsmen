import React from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { checkBeaten } from './src/lib/beatenWatch';
import { startFriendAlerts } from './src/lib/friendAlerts';
import { startChatWatch, wantChat } from './src/lib/chatWatch';
import { scheduleWindDown, cancelWindDown } from './src/lib/notify';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Tabs from './src/navigation/Tabs';
import AuthScreen from './src/screens/AuthScreen';
import Onboarding from './src/screens/Onboarding';
import { setBedtime, setWorkoutTimes, sleepModeAvailable, setWorkoutApps, workoutDone } from './src/lib/focusLock';
import { dateStr } from './src/lib/progress';
import { lockList, validBedtime, workoutTimes } from './src/lib/lockLogic';
import { StoreProvider, useStore } from './src/store';
import { colors, scheme } from './src/theme';
import { ReminderProvider } from './src/store/reminders';
import ReminderOverlay from './src/screens/ReminderOverlay';
import PermissionGate from './src/screens/PermissionGate';
import { installCrashLog } from './src/lib/crashLog';
installCrashLog();
import { navRef } from './src/navigation/ref';
import { useUpdateReady } from './src/lib/appUpdates';
import { Pressable, Text as RNText, View as RNView } from 'react-native';
import { startInviteLinks } from './src/lib/inviteLink';
import { useFonts, Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from '@expo-google-fonts/geist';

Notifications.setNotificationHandler({ handleNotification: async (n) => { const k = (n.request.content.data as any)?.type; const quiet = k === 'workout' || k === 'snooze_return'; return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }; } });
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.surface, text: colors.text, primary: colors.ink, border: colors.border } };

/** Keeps the phone's nightly bedtime alarm in step with the saved bedtime and chosen apps. */
function BedtimeSync() {
  const { data } = useStore();
  const b = data.bedtime; const pkgs = lockList(data.focus.apps).join(',');
  React.useEffect(() => {
    if (!b || !validBedtime(b)) return;
    setBedtime(b.bed, b.wake, pkgs ? pkgs.split(',') : [], b.weekendBed ?? b.bed, b.weekendWake ?? b.wake);
    // With the full app the phone shows its own "Going to sleep?" prompt (with a Sleeping now button) instead.
    if (sleepModeAvailable()) cancelWindDown(); else scheduleWindDown(b);
  }, [b?.bed, b?.wake, b?.weekendBed, b?.weekendWake, pkgs]);
  // Workout reminders also open the full-screen "It's workout time" screen.
  const times = JSON.stringify(workoutTimes(data.reminders, (data.programme?.days ?? []).map((d) => d?.title ?? null)));
  React.useEffect(() => { setWorkoutTimes(JSON.parse(times)); }, [times]);
  // Workout lock: the same apps as the bedtime lock, unlocked as soon as today's whole workout is finished.
  React.useEffect(() => { setWorkoutApps(pkgs ? pkgs.split(',') : []); }, [pkgs]);
  const today = dateStr(Date.now());
  const doneToday = data.workouts.some((w) => w.status === 'completed' && w.date === today);
  React.useEffect(() => { if (doneToday) workoutDone(today); }, [doneToday, today]);
  return null;
}
/** Checks for beaten records and finished duels when the app opens or comes back, and pays duel XP once. */
function BeatenWatch() {
  const { session, data, set } = useStore();
  const uid = session?.user.id;
  const awarded = React.useRef(data.bonusXp); awarded.current = data.bonusXp;
  React.useEffect(() => {
    if (!uid) return;
    const run = () => checkBeaten(uid, awarded.current).then((due) => { if (Object.keys(due).length) set({ bonusXp: { ...(awarded.current ?? {}), ...due } }); });
    run();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => sub.remove();
  }, [uid]);
  return null;
}
/** Friend requests, accepts, nudges, cheers, duels and raids as phone notifications while the app is open. */
function FriendAlerts() { const { session } = useStore(); const uid = session?.user.id; React.useEffect(() => (uid ? startFriendAlerts(uid) : undefined), [uid]); return null; }
/** Messages from friends: unread badges, phone notifications while the app is open, and opening the chat when one is tapped. */
function ChatWatch() {
  const { session } = useStore(); const uid = session?.user.id;
  React.useEffect(() => (uid ? startChatWatch(uid) : undefined), [uid]);
  const last = Notifications.useLastNotificationResponse();
  React.useEffect(() => {
    const d = last?.notification.request.content.data as any;
    if (!uid || !last || d?.type !== 'chat' || typeof d.friendId !== 'string') return;
    const KEY = 'fitsmen:lastChatTap', key = `${last.notification.request.identifier}@${last.notification.date}`;
    // The phone hands back the same tap on every start: act on each one once.
    AsyncStorage.getItem(KEY).then((h) => {
      if (h === key) return;
      AsyncStorage.setItem(KEY, key).catch(() => undefined);
      wantChat(d.friendId);
      let tries = 0; const go = () => { if (navRef.isReady()) navRef.navigate('Friends'); else if (tries++ < 20) setTimeout(go, 250); }; go();
    }).catch(() => undefined);
  }, [last, uid]);
  return null;
}
function InviteLinks() { React.useEffect(() => startInviteLinks(), []); return null; }

function Gate() {
  const { ready, session, data, firstSyncDone } = useStore();
  // Fonts are bundled with the app (no network). If they fail to load, the system font is used.
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold });
  if (!ready || (!fontsLoaded && !fontError)) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (!session && !data.localOnly) return <AuthScreen />;
  // After logging in on a new phone, wait for the saved data before deciding whether setup is needed.
  if (session && !data.onboarded && !firstSyncDone) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator color={colors.purple} /><Text style={{ marginTop: 12, color: colors.textDim }}>Loading your account…</Text></View>;
  if (!data.onboarded) return <Onboarding />;
  if (!data.bedtime) return <Onboarding only={['bedtime', 'wake', 'apps']} />;   // required for everyone, including people who finished setup earlier
  if (!data.birthDate || !data.sex) return <Onboarding only={['age', 'sex']} />;   // once, for people who set up before birthdate and body were asked
  // The locks' permissions are required: nothing past here until they are all on (BedtimeSync keeps the alarms set meanwhile).
  return <><BedtimeSync /><PermissionGate><ReminderProvider><InviteLinks /><BeatenWatch /><FriendAlerts /><ChatWatch /><NavigationContainer theme={theme} ref={navRef}><Tabs /></NavigationContainer><ReminderOverlay /><UpdateBar /></ReminderProvider></PermissionGate></>;
}
export default function App() {
  return <SafeAreaProvider><StatusBar style={scheme === 'dark' ? 'light' : 'dark'} /><StoreProvider><Gate /></StoreProvider></SafeAreaProvider>;
}

/** A small bar at the bottom when a new version has downloaded: Restart uses it straight away (otherwise it is used next time). */
function UpdateBar() {
  const [ready, restart] = useUpdateReady();
  if (!ready) return null;
  return (
    <RNView pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: 96 }}>
      <RNView style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#14112B', borderRadius: 18, paddingVertical: 10, paddingLeft: 16, paddingRight: 8, elevation: 8 }}>
        <RNText style={{ flex: 1, color: '#FFFFFF', fontFamily: 'Geist_500Medium', fontSize: 14 }}>A new version of FITSMEN is ready.</RNText>
        <Pressable onPress={restart} accessibilityRole="button" accessibilityLabel="Restart to update" style={{ backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
          <RNText style={{ color: '#14112B', fontFamily: 'Geist_600SemiBold', fontSize: 14 }}>Restart</RNText>
        </Pressable>
      </RNView>
    </RNView>
  );
}
