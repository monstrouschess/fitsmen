// Bedtime pieces: a big time with − and + (half-hour steps), the sleep summary, and the Android switches the lock needs.
import React, { useState } from 'react';
import { Pressable, Text, TextInput, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button } from './ui';
import { colors, font, space, type } from '../theme';
import { BED_TIMES, WAKE_TIMES, clock, sleepHours, parseClock } from '../lib/lockLogic';
import { status as lockStatus, openUsageAccessSettings, openOverlaySettings, bedtimeStatus, openExactAlarmSettings } from '../lib/focusLock';

/** One time: tap it to type (e.g. "11:15pm" or "2315"), or use − and + for 30-minute steps. Stays between the first and last option. */
export function TimeStepper({ value, options, onChange, hint }: { value: number; options: number[]; onChange: (t: number) => void; hint: string }) {
  const min = options[0], max = options[options.length - 1];
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const up = () => onChange(Math.min(max, Math.floor(value / 30) * 30 + 30));
  const down = () => onChange(Math.max(min, Math.ceil(value / 30) * 30 - 30));
  const commit = () => {
    if (!text.trim()) { setTyping(false); setErr(''); return; }
    const t = parseClock(text, min, max);
    if (t === null) { setErr(`Type a time between ${clock(min)} and ${clock(max)}, like ${clock(min + 60)}.`); return; }
    onChange(t); setTyping(false); setErr('');
  };
  const btn = (off: boolean, go: () => void, icon: 'remove' | 'add', label: string) => (
    <Pressable onPress={off ? undefined : go} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }}
      style={({ pressed }) => [s.round, off && { opacity: 0.3 }, pressed && { backgroundColor: colors.surfaceHigher }]} hitSlop={8}>
      <Ionicons name={icon} size={26} color={colors.text} />
    </Pressable>
  );
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {btn(value <= min, down, 'remove', '30 minutes earlier')}
        {typing ? (
          <TextInput value={text} onChangeText={(v) => { setText(v); setErr(''); }} autoFocus placeholder={clock(value)} placeholderTextColor={colors.textFaint}
            onSubmitEditing={commit} submitBehavior="submit" onBlur={commit} returnKeyType="done" autoCapitalize="none" autoCorrect={false} maxLength={10}
            accessibilityLabel="Type a time" style={[s.time, s.input]} selectionColor={colors.purple} />
        ) : (
          <Pressable onPress={() => { setText(''); setTyping(true); }} accessibilityRole="button" accessibilityLabel={`${clock(value)}. Tap to type a time`}>
            <Text style={s.time} accessibilityLiveRegion="polite">{clock(value)}</Text>
          </Pressable>
        )}
        {btn(value >= max, up, 'add', '30 minutes later')}
      </View>
      {err ? <Text style={[type.caption, { marginTop: 12, color: colors.danger, textAlign: 'center' }]}>{err}</Text>
        : <Text style={[type.caption, { marginTop: 12, textAlign: 'center' }]}>{typing ? 'Type a time, like 11:15pm or 2315' : `${hint}. Tap the time to type it.`}</Text>}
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
  time: { fontFamily: font.display, fontSize: 40, lineHeight: 48, color: colors.text, minWidth: 180, textAlign: 'center', fontVariant: ['tabular-nums'] },
  input: { borderBottomWidth: 2, borderBottomColor: colors.purple, paddingVertical: 0 },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border },
});
