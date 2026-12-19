import React, { useEffect, useState } from 'react';
import { View, Text, Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Card, Chip, Field, PrimaryButton, Pill, Button } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { useReminders } from '../store/reminders';
import { capability } from '../lib/focusLock';
import { scheduleFromData } from '../lib/notify';

export default function FocusSettings() {
  const { data, set } = useStore();
  const { openReminder, flow, act } = useReminders();
  const cap = capability();
  const [perm, setPerm] = useState('checking');
  const [msg, setMsg] = useState('');
  const [name, setName] = useState(''); const [pkg, setPkg] = useState('');
  const check = () => Notifications.getPermissionsAsync().then((p) => setPerm(p.granted ? 'granted' : p.status === 'undetermined' ? 'undetermined' : 'denied')).catch(() => setPerm('unknown'));
  useEffect(() => { check(); }, []);
  const apps = data.focus.apps;
  const upd = (a: typeof apps, enabled = data.focus.enabled) => set({ focus: { enabled, apps: a } });
  const idx = data.reminders.findIndex((r) => r);
  return (
    <View>
      <Text style={[type.title, { marginBottom: 8 }]}>Reminder notifications</Text>
      <Card>
        <Pill label={perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked in phone settings' : perm === 'undetermined' ? 'Not asked yet' : 'Checking…'} tone={perm === 'granted' ? 'success' : 'warning'} />
        <Text style={[type.caption, { marginTop: 8 }]}>FITSMEN sends a notification at each workout time. Tapping it opens the full-screen reminder. Your phone decides whether a notification can wake the screen.</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {perm !== 'granted' && <Button size="sm" label={perm === 'denied' ? 'Open phone settings' : 'Allow notifications'} onPress={async () => { if (perm === 'denied') Linking.openSettings(); else { setMsg(await scheduleFromData(data, true)); check(); } }} />}
          <Button size="sm" label="Preview reminder screen" onPress={() => openReminder(idx >= 0 ? idx : 0, true)} />
        </View>
        {msg ? <Text style={[type.caption, { marginTop: 8 }]}>{msg}</Text> : null}
      </Card>

      <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Distraction Lock</Text>
      <Card style={{ borderColor: colors.warning + '77' }}>
        <Pill label={cap.available ? 'Available' : 'Needs native setup'} tone={cap.available ? 'success' : 'warning'} />
        <Text style={[type.title, { marginTop: 8 }]}>{cap.headline}</Text>
        <Text style={[type.caption, { marginTop: 4 }]}>{cap.detail}</Text>
        <Text style={[type.caption, { marginTop: 8 }]}>You can still choose your apps and use the snooze countdown. Nothing is restricted until the setup in the README is done.</Text>
      </Card>
      <Text style={[type.caption, { marginTop: 12 }]}>It only ever starts after you tap Snooze and confirm. Starting a workout never activates it. You can always release it early, and emergency calls are never restricted.</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Chip label="Lock on" on={data.focus.enabled} onPress={() => upd(apps, true)} /><Chip label="Lock off" on={!data.focus.enabled} onPress={() => upd(apps, false)} />
      </View>

      <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Apps to restrict</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {apps.map((a) => <Chip key={a.id} label={`${a.on ? '✓ ' : ''}${a.name}`} on={a.on} onPress={() => upd(apps.map((x) => (x.id === a.id ? { ...x, on: !x.on } : x)))} />)}
      </View>
      {apps.some((a) => a.custom) && <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{apps.filter((a) => a.custom).map((a) => <Button size="sm" variant="danger" key={a.id} label={`Remove ${a.name}`} onPress={() => upd(apps.filter((x) => x.id !== a.id))} />)}</View>}
      <Text style={[type.caption, { marginTop: 10 }]}>Add other apps by their Android package name (for example com.reddit.frontpage).</Text>
      <View style={{ marginTop: 10 }}>
        <Field label="Add another app (name)" value={name} onChangeText={setName} maxLength={30} />
        <Field label="Package name (optional now, needed to restrict it)" value={pkg} onChangeText={setPkg} autoCapitalize="none" />
        <PrimaryButton label="Add app" onPress={name.trim() ? () => { upd([...apps, { id: `c-${Date.now()}`, name: name.trim(), on: true, custom: true, pkg: pkg.trim() || undefined }]); setName(''); setPkg(''); } : undefined} />
      </View>

      {flow.snooze && <Card style={{ marginTop: space.lg }}><Text style={type.body}>A snooze is running.</Text>
        <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Button size="sm" label="Cancel snooze and release lock" onPress={() => act({ t: 'cancelAll' })} /></View></Card>}
    </View>
  );
}
