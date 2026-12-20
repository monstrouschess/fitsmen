import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import Tabs from './src/navigation/Tabs';
import AuthScreen from './src/screens/AuthScreen';
import Onboarding from './src/screens/Onboarding';
import BedtimeSetup from './src/screens/BedtimeSetup';
import { setBedtime } from './src/lib/focusLock';
import { packagesToLock, validBedtime } from './src/lib/lockLogic';
import { StoreProvider, useStore } from './src/store';
import { colors } from './src/theme';
import { ReminderProvider } from './src/store/reminders';
import ReminderOverlay from './src/screens/ReminderOverlay';
import { navRef } from './src/navigation/ref';
import { startInviteLinks } from './src/lib/inviteLink';
import { useFonts, Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from '@expo-google-fonts/geist';

Notifications.setNotificationHandler({ handleNotification: async (n) => { const k = (n.request.content.data as any)?.type; const quiet = k === 'workout' || k === 'snooze_return'; return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }; } });
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.surface, text: colors.text, primary: colors.ink, border: colors.border } };

/** Keeps the phone's nightly bedtime alarm in step with the saved bedtime and chosen apps. */
function BedtimeSync() {
  const { data } = useStore();
  const b = data.bedtime; const pkgs = packagesToLock(data.focus.apps).join(',');
  React.useEffect(() => { if (b && validBedtime(b)) setBedtime(b.bed, b.wake, pkgs ? pkgs.split(',') : []); }, [b?.bed, b?.wake, pkgs]);
  return null;
}
function InviteLinks() { React.useEffect(() => startInviteLinks(), []); return null; }

function Gate() {
  const { ready, session, data } = useStore();
  // Fonts are bundled with the app (no network). If they fail to load, the system font is used.
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold });
  if (!ready || (!fontsLoaded && !fontError)) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (!session && !data.localOnly) return <AuthScreen />;
  if (!data.onboarded) return <Onboarding />;
  if (!data.bedtime) return <BedtimeSetup />;   // required for everyone, including people who finished setup earlier
  return <ReminderProvider><InviteLinks /><BedtimeSync /><NavigationContainer theme={theme} ref={navRef}><Tabs /></NavigationContainer><ReminderOverlay /></ReminderProvider>;
}
export default function App() {
  return <SafeAreaProvider><StatusBar style="dark" /><StoreProvider><Gate /></StoreProvider></SafeAreaProvider>;
}
