// Bedtime and wake-up time chips, used in setup, the required bedtime screen and Distraction Lock.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Card, Chip, Button } from './ui';
import { colors, space, type } from '../theme';
import { BED_TIMES, WAKE_TIMES, clock, sleepHours } from '../lib/lockLogic';
import { status as lockStatus, openUsageAccessSettings, openOverlaySettings, bedtimeStatus, openExactAlarmSettings } from '../lib/focusLock';

export function BedtimePicker({ value, onChange, apps }: { value: { bed: number; wake: number }; onChange: (v: { bed: number; wake: number }) => void; apps: string[] }) {
  const hrs = sleepHours(value);
  const lock = lockStatus();
  const row = (times: number[], on: number, set: (t: number) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
      {times.map((t) => <Chip key={t} label={clock(t)} on={on === t} onPress={() => set(t)} />)}
    </ScrollView>
  );
  return (
    <View>
      <Text style={[type.label, { color: colors.textDim, marginBottom: 8 }]}>Lock my apps at</Text>
      {row(BED_TIMES, value.bed, (bed) => onChange({ ...value, bed }))}
      <Text style={[type.label, { color: colors.textDim, marginTop: space.md, marginBottom: 8 }]}>Unlock them at</Text>
      {row(WAKE_TIMES, value.wake, (wake) => onChange({ ...value, wake }))}
      <Card style={{ marginTop: space.md }}>
        <Text style={type.title}>{clock(value.bed)} to {clock(value.wake)}</Text>
        <Text style={[type.caption, { marginTop: 4 }]}>{hrs >= 8 ? `${hrs} hours for sleep. Teens and athletes do best with 8 to 10.` : `${hrs} hours for sleep. Most teens need 8 to 10 to recover well, so think about an earlier bedtime.`}</Text>
        <Text style={[type.small, { marginTop: 8 }]}>Locked at night: {apps.length ? apps.join(', ') : 'no apps chosen yet'}. Calls and emergency always work. Change the apps in Profile, Distraction Lock.</Text>
      </Card>
      {lock.available && (!lock.usageAccess || !lock.overlay || bedtimeStatus()?.exactAlarms === false) && (
        <Card style={{ marginTop: 10, borderColor: colors.warning + '88' }}>
          <Text style={type.body}>{!lock.usageAccess || !lock.overlay ? 'Two Android switches are needed before anything is locked.' : 'Allow alarms so the lock starts right on time (otherwise up to 10 minutes late).'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {!lock.usageAccess && <Button size="sm" label="Turn on Usage access" onPress={openUsageAccessSettings} />}
            {!lock.overlay && <Button size="sm" label="Turn on Display over apps" onPress={openOverlaySettings} />}
            {bedtimeStatus()?.exactAlarms === false && <Button size="sm" label="Allow alarms (on time)" onPress={openExactAlarmSettings} />}
          </View>
        </Card>
      )}
    </View>
  );
}
