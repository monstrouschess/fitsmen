import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import Tabs from './src/navigation/Tabs';
import AuthScreen from './src/screens/AuthScreen';
import Onboarding from './src/screens/Onboarding';
import { StoreProvider, useStore } from './src/store';
import { colors } from './src/theme';
import { ReminderProvider } from './src/store/reminders';
import ReminderOverlay from './src/screens/ReminderOverlay';
import { navRef } from './src/navigation/ref';

Notifications.setNotificationHandler({ handleNotification: async (n) => { const k = (n.request.content.data as any)?.type; const quiet = k === 'workout' || k === 'snooze_return'; return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }; } });
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bg, card: colors.surface } };

function Gate() {
  const { ready, session, data } = useStore();
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.purple} /></View>;
  if (!session && !data.localOnly) return <AuthScreen />;
  if (!data.onboarded) return <Onboarding />;
  return <ReminderProvider><NavigationContainer theme={theme} ref={navRef}><Tabs /></NavigationContainer><ReminderOverlay /></ReminderProvider>;
}
export default function App() {
  return <SafeAreaProvider><StatusBar style="light" /><StoreProvider><Gate /></StoreProvider></SafeAreaProvider>;
}
