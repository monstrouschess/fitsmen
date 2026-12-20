// Bedtime pieces: a big time with − and + (half-hour steps), the sleep summary, and the Android switches the lock needs.
import React from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button } from './ui';
import { colors, font, space, type } from '../theme';
import { BED_TIMES, WAKE_TIMES, clock, sleepHours } from '../lib/lockLogic';
import { status as lockStatus, openUsageAccessSettings, openOverlaySettings, bedtimeStatus, openExactAlarmSettings } from '../lib/focusLock';

/** One time, changed in 30-minute steps between the first and last allowed option. */
export function TimeStepper({ value, options, onChange, hint }: { value: number; options: number[]; onChange: (t: number) => void; hint: string }) {
  const i = Math.max(0, options.indexOf(value));
  const step = (d: number) => onChange(options[Math.min(options.length - 1, Math.max(0, i + d))]);
  const btn = (d: number, icon: 'remove' | 'add', label: string) => {
    const off = d < 0 ? i === 0 : i === options.length - 1;
    return (
      <Pressable onPress={off ? undefined : () => step(d)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }}
        style={({ pressed }) => [s.round, off && { opacity: 0.3 }, pressed && { backgroundColor: colors.surfaceHigher }]} hitSlop={8}>
        <Ionicons name={icon} size={26} color={colors.text} />
      </Pressable>
    );
  };
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        {btn(-1, 'remove', '30 minutes earlier')}
        <Text style={s.time} accessibilityLiveRegion="polite">{clock(value)}</Text>
        {btn(1, 'add', '30 minutes later')}
      </View>
      <Text style={[type.caption, { marginTop: 12, textAlign: 'center' }]}>{hint}</Text>
    </Card>
  );
}

export function SleepSummary({ value }: { value: { bed: number; wake: number } }) {
  const hrs = sleepHours(value);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space.md }}>
      <Ionicons name="moon" size={18} color={colors.purple} />
      <Text style={[type.body, { flex: 1 }]}>{hrs} hours of sleep{hrs < 8 ? '. Most teens need 8 to 10 to recover well.' : '. Nice.'}</Text>
    </View>
  );
}

/** Shown only when something is missing on this phone. */
export function LockPermissions() {
  const lock = lockStatus();
  const exactOff = bedtimeStatus()?.exactAlarms === false;
  if (!lock.available || (lock.usageAccess && lock.overlay && !exactOff)) return null;
  const perms = !lock.usageAccess || !lock.overlay;
  return (
    <Card style={{ marginTop: space.md, borderColor: colors.warning + '88' }}>
      <Text style={type.body}>{perms ? 'Turn on two Android switches so the lock can work.' : 'Allow alarms so the lock starts right on time.'}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        {!lock.usageAccess && <Button size="sm" label="Usage access" onPress={openUsageAccessSettings} />}
        {!lock.overlay && <Button size="sm" label="Display over apps" onPress={openOverlaySettings} />}
        {exactOff && <Button size="sm" label="Allow alarms" onPress={openExactAlarmSettings} />}
      </View>
    </Card>
  );
}

/** Both times together, for Distraction Lock in Profile. */
export function BedtimePicker({ value, onChange }: { value: { bed: number; wake: number }; onChange: (v: { bed: number; wake: number }) => void; apps?: string[] }) {
  return (
    <View>
      <Text style={[type.label, { color: colors.textDim, marginBottom: 8 }]}>Apps lock at</Text>
      <TimeStepper value={value.bed} options={BED_TIMES} onChange={(bed) => onChange({ ...value, bed })} hint="12:00 am at the latest" />
      <Text style={[type.label, { color: colors.textDim, marginTop: space.md, marginBottom: 8 }]}>Apps open again at</Text>
      <TimeStepper value={value.wake} options={WAKE_TIMES} onChange={(wake) => onChange({ ...value, wake })} hint="6:00 am at the earliest" />
      <SleepSummary value={value} />
      <LockPermissions />
    </View>
  );
}

const s = StyleSheet.create({
  time: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: colors.text, minWidth: 190, textAlign: 'center', fontVariant: ['tabular-nums'] },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border },
});
