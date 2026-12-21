// Home: your bedtime lock at a glance, with Change (times and apps) in a sheet.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, PrimaryButton } from './ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { BedtimePicker } from './BedtimePicker';
import { AppPicker } from './AppPicker';
import { DEFAULT_BEDTIME, clock, lockedNames, triesLine, sleepButtonTime, lastNight, fmtSleep } from '../lib/lockLogic';
import { status as lockStatus, bedtimeTries, sleepState, sleepNow, awakeNow, sleepModeAvailable } from '../lib/focusLock';
import { useTapGuard } from '../lib/tapGuard';
import { AppState } from 'react-native';

export function BedtimeCard() {
  const { data, set } = useStore();
  const [open, setOpen] = useState(false);
  const b = data.bedtime ?? DEFAULT_BEDTIME;
  const lock = lockStatus();
  const missing = lock.available && (!lock.usageAccess || !lock.overlay);
  const names = lockedNames(data.focus.apps);
  const tries = triesLine(bedtimeTries(), Date.now());   // private: only this phone knows it
  // Re-read the sleep state when the app comes back (the notification buttons change it from outside).
  const [tickN, setTick] = useState(0);
  const sleepTap = useTapGuard(tickN, 1500);   // Sleeping now turns into I'm awake in the same spot
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setTick((t) => t + 1); }); return () => sub.remove(); }, []);
  const sleep = sleepState();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const night = lastNight(sleep.log, Date.now());
  const [sleepMsg, setSleepMsg] = useState('');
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
      {sleepModeAvailable() && (sleep.sleeping || sleepButtonTime(b, nowMin)) && (
        <View style={{ marginTop: 10 }}>
          {sleep.sleeping
            ? <PrimaryButton label="I'm awake" icon="sunny-outline" onPress={sleepTap.guard(() => { const r = awakeNow(); setSleepMsg(r ? `You slept ${fmtSleep(r.minutes)}.` : ''); setTick((t) => t + 1); })} />
            : <PrimaryButton label="Sleeping now" icon="moon" onPress={sleepTap.guard(() => { const end = sleepNow(); setSleepMsg(end ? `Sleep well. Apps locked until ${new Date(end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''); setTick((t) => t + 1); })} />}
        </View>
      )}
      {sleepMsg ? <Text style={[type.small, { marginTop: 6, color: colors.purple }]}>{sleepMsg}</Text>
        : night ? <Text style={[type.small, { marginTop: 6 }]}>Last night: {fmtSleep(night.minutes)} of sleep (counting 20 min to fall asleep).</Text> : null}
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
