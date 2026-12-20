// Shown once to people who finished setup before the bedtime lock existed: choosing a bedtime is required.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, PrimaryButton } from '../components/ui';
import { space, type } from '../theme';
import { useStore } from '../store';
import { BedtimePicker } from '../components/BedtimePicker';
import { AppPicker } from '../components/AppPicker';
import { DEFAULT_BEDTIME, lockedNames } from '../lib/lockLogic';

export default function BedtimeSetup() {
  const { data, set } = useStore();
  const [v, setV] = useState(DEFAULT_BEDTIME);
  const apps = lockedNames(data.focus.apps);
  return (
    <Screen><SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: space.xl, paddingBottom: space.xl }}>
        <Text style={[type.hero, { fontSize: 32, lineHeight: 37 }]} accessibilityRole="header">New: bedtime lock</Text>
        <Text style={[type.body, { marginTop: 10, marginBottom: space.lg }]}>Sleep is when your muscles recover. Pick when your apps lock for the night. The latest is 12:00 am, and they can't unlock before 6:00 am.</Text>
        <BedtimePicker value={v} onChange={setV} apps={apps} />
        <Text style={[type.title, { marginTop: space.xl, marginBottom: space.md }]}>Which apps lock at night?</Text>
        <AppPicker apps={data.focus.apps} onChange={(apps) => set({ focus: { ...data.focus, apps } })} />
        <View style={{ marginTop: space.lg }}><PrimaryButton label="Set my bedtime" onPress={() => set({ bedtime: v })} /></View>
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
