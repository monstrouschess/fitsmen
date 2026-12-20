// Which apps lock at bedtime and during focus locks. Instagram, TikTok and YouTube are always locked.
import React, { useEffect, useMemo, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Field, Group, Row, Pill } from './ui';
import { colors, space, type } from '../theme';
import { ALWAYS_LOCKED, isAlwaysLocked, toggleApp, mergeInstalled, type LockApp } from '../lib/lockLogic';
import { installedApps, status as lockStatus } from '../lib/focusLock';

export function AppPicker({ apps, onChange }: { apps: LockApp[]; onChange: (apps: LockApp[]) => void }) {
  const [q, setQ] = useState('');
  // Offer the apps installed on this phone (the native list already leaves out calls, Settings and the home screen).
  useEffect(() => { if (lockStatus().available) { const merged = mergeInstalled(apps, installedApps()); if (merged.length !== apps.length) onChange(merged); } }, []);
  const others = useMemo(() => apps.filter((a) => a.pkg && !isAlwaysLocked(a) && (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.name.localeCompare(b.name)), [apps, q]);
  return (
    <View>
      <Group>{ALWAYS_LOCKED.map((a) => (
        <Row key={a.id} title={a.name} icon="lock-closed" iconColor={colors.purple} right={<Pill label="Always" />} />))}
      </Group>
      <Text style={[type.label, { color: colors.textDim, marginTop: space.lg, marginBottom: 8 }]}>Add others you lose time on</Text>
      {others.length > 8 || q ? <Field label="Search apps" value={q} onChangeText={setQ} placeholder="e.g. Snapchat" /> : null}
      <Group>{others.slice(0, 60).map((a) => (
        <Row key={a.id} title={a.name} right={<Switch value={a.on} onValueChange={() => onChange(toggleApp(apps, a.id))} trackColor={{ true: colors.ink, false: colors.surfaceHigher }} thumbColor="#FFFFFF" accessibilityLabel={`Lock ${a.name}`} />} />))}
      </Group>
      {others.length === 0 && <Text style={type.caption}>{q ? 'No app with that name.' : 'No other apps found on this phone.'}</Text>}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 10 }}>
        <Ionicons name="call-outline" size={14} color={colors.textDim} />
        <Text style={type.small}>Calls, emergency, contacts, Settings and FITSMEN are never locked.</Text>
      </View>
    </View>
  );
}
