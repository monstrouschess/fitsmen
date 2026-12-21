// Home: your bedtime lock at a glance, with Change (times and apps) in a sheet.
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, PrimaryButton } from './ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { BedtimePicker } from './BedtimePicker';
import { AppPicker } from './AppPicker';
import { DEFAULT_BEDTIME, clock, lockedNames, triesLine } from '../lib/lockLogic';
import { status as lockStatus, bedtimeTries } from '../lib/focusLock';

export function BedtimeCard() {
  const { data, set } = useStore();
  const [open, setOpen] = useState(false);
  const b = data.bedtime ?? DEFAULT_BEDTIME;
  const lock = lockStatus();
  const missing = lock.available && (!lock.usageAccess || !lock.overlay);
  const names = lockedNames(data.focus.apps);
  const tries = triesLine(bedtimeTries(), Date.now());   // private: only this phone knows it
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Bedtime lock ${clock(b.bed)} to ${clock(b.wake)}. Change`}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.purple + '18', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="moon" size={22} color={colors.purple} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.caption}>Bedtime lock</Text>
          <Text style={type.title}>{clock(b.bed)} – {clock(b.wake)}</Text>
          <Text style={[type.small, missing && { color: colors.danger }]} numberOfLines={1}>{missing ? 'Off: switch on the Android permissions' : `${names.length} apps lock every night${b.weekendBed !== undefined ? ' · weekends differ' : ''}`}</Text>
          {!missing && tries ? <Text style={[type.small, { color: colors.purple, marginTop: 2 }]} numberOfLines={2}>{tries}</Text> : null}
        </View>
        <Text style={[type.label, { color: colors.purple }]}>Change</Text>
      </Card>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md }}>
              <Text style={type.display}>Bedtime lock</Text>
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}><Ionicons name="close" size={26} color={colors.text} /></Pressable>
            </View>
            <BedtimePicker value={b} onChange={(v) => set({ bedtime: v })} />
            <Text style={[type.title, { marginTop: space.xl, marginBottom: space.md }]}>Apps that lock</Text>
            <AppPicker apps={data.focus.apps} onChange={(apps) => set({ focus: { ...data.focus, apps } })} />
            <View style={{ marginTop: space.lg }}><PrimaryButton label="Done" onPress={() => setOpen(false)} /></View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}
