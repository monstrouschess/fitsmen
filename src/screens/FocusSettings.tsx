import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Linking, Switch, AppState, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import { Card, Chip, Field, PrimaryButton, Pill, Button, Group, Row, Notice, Heading } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useReminders } from '../store/reminders';
import { capability, status as lockStatus, openUsageAccessSettings, openOverlaySettings, installedApps, activate, release, reliability, openBatterySettings, openAutoStartSettings, type LockStatus } from '../lib/focusLock';
import { END_WAIT_S, endWaitLeft, reliabilitySteps } from '../lib/lockLogic';
import { LOCK_MINUTES, lockEnd, mergeInstalled, remaining, PKG_RE, lockList, lockedNames } from '../lib/lockLogic';
import { AppPicker } from '../components/AppPicker';
import { scheduleFromData } from '../lib/notify';
import { BedtimePicker } from '../components/BedtimePicker';
import { DEFAULT_BEDTIME, clock } from '../lib/lockLogic';
import { bedtimeStatus, openExactAlarmSettings } from '../lib/focusLock';

export default function FocusSettings() {
  const { data, set } = useStore();
  const { openReminder, flow, act } = useReminders();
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

      <LockPanel />
      <ReliabilityCard />

      <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Also lock during a snooze</Text>
      <Text style={[type.caption, { marginBottom: 8 }]}>When you snooze a workout reminder, your chosen apps can stay locked until the reminder comes back. It only starts after you tap Snooze and confirm. Starting a workout never locks anything.</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Lock during snooze" on={data.focus.enabled} onPress={() => upd(apps, true)} /><Chip label="Off" on={!data.focus.enabled} onPress={() => upd(apps, false)} />
      </View>

      {flow.snooze && <Card style={{ marginTop: space.lg }}><Text style={type.body}>A snooze is running.</Text>
        <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Button size="sm" label="Cancel snooze and release lock" onPress={() => act({ t: 'cancelAll' })} /></View></Card>}
    </View>
  );
}


/** The checklist that makes reminders, the 30-minute warning and the lock arrive on time (phone makers like OPPO stop them otherwise). */
function ReliabilityCard() {
  const [r, setR] = useState(reliability());
  useEffect(() => { const s = AppState.addEventListener('change', (a) => { if (a === 'active') setR(reliability()); }); return () => s.remove(); }, []);
  if (!r) return null;
  const steps = reliabilitySteps(r);
  const open = { notifications: () => Linking.openSettings(), battery: openBatterySettings, autostart: openAutoStartSettings, alarms: openExactAlarmSettings } as const;
  const left = steps.filter((x) => !x.done && x.id !== 'autostart').length;   // auto launch cannot be checked from the app
  return (
    <View style={{ marginTop: space.lg }}>
      <Heading title={left ? `Make reminders arrive (${left} to do)` : 'Reminders will arrive'} />
      <Text style={[type.caption, { marginBottom: 8 }]}>Some phones stop apps in the background to save battery, so warnings and the bedtime lock can go missing. These settings stop that.</Text>
      <Group>
        {steps.map((x) => <Row key={x.id} icon={x.icon as any} title={x.title} subtitle={x.detail}
          right={x.done ? <Ionicons name="checkmark-circle" size={22} color={colors.success} /> : <Button label={x.action} size="sm" onPress={open[x.id]} />} />)}
      </Group>
    </View>
  );
}

/** Distraction Lock: permissions, "lock now" focus session, and which apps to lock. */
function LockPanel() {
  const { data, set } = useStore();
  const [st, setSt] = useState<LockStatus>(lockStatus());
  const [now, setNow] = useState(Date.now());
  const [minutes, setMinutes] = useState(30);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [endFrom, setEndFrom] = useState(0);   // "End early" waits a minute, so it is never an impulse tap
  const [q, setQ] = useState('');
  const [name, setName] = useState(''); const [pkg, setPkg] = useState('');
  const refresh = useCallback(() => setSt(lockStatus()), []);
  // Re-check when coming back from Android Settings, and tick the countdown while a lock runs.
  useEffect(() => { const s = AppState.addEventListener('change', (a) => { if (a === 'active') refresh(); }); return () => s.remove(); }, [refresh]);
  useEffect(() => { if (!st.active) return; const i = setInterval(() => { setNow(Date.now()); if (Date.now() >= st.endsAt) refresh(); }, 1000); return () => clearInterval(i); }, [st.active, st.endsAt, refresh]);
  // Offer the apps installed on this phone (the native list already leaves out calls, Settings and the home screen).
  useEffect(() => { if (st.available) { const merged = mergeInstalled(data.focus.apps, installedApps()); if (merged.length !== data.focus.apps.length) set({ focus: { ...data.focus, apps: merged } }); } }, [st.available]);
  const apps = data.focus.apps;
  const chosen = lockList(apps);
  const ready = st.available && st.usageAccess && st.overlay;
  const shown = useMemo(() => apps.filter((a) => a.pkg && (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => Number(b.on) - Number(a.on) || a.name.localeCompare(b.name)), [apps, q]);
  const toggle = (id: string) => set({ focus: { ...data.focus, apps: apps.map((x) => (x.id === id ? { ...x, on: !x.on } : x)) } });
  const start = async () => {
    const end = lockEnd(Date.now(), minutes); if (!end || busy) return;
    setBusy(true); setMsg('');
    const r = await activate(chosen, end);
    setBusy(false); refresh();
    setMsg(r.ok ? '' : lockStatus().kind === 'bedtime' && lockStatus().active ? 'Your bedtime lock is on. It ends at your wake-up time.' : r.reason === 'permission_denied' ? 'Turn on both permissions first. Settings opened for you; come back here afterwards.' : r.reason === 'no_apps' ? 'Pick at least one app to lock.' : r.reason === 'unavailable' ? 'App locking is not in this build.' : 'The lock could not start. Check the permissions and try again.');
  };
  const bedtime = st.active && st.kind === 'bedtime';
  const pill = !st.available ? 'Not in this build' : bedtime ? 'Bedtime lock is on' : st.active ? `Locked for ${remaining(st.endsAt, now)}` : ready ? 'Ready' : 'Permissions needed';
  const waitLeft = endFrom ? endWaitLeft(endFrom, now) : null;
  useEffect(() => { if (endFrom && waitLeft === 0) { setEndFrom(0); release().then(refresh); } }, [endFrom, waitLeft]);
  return (
    <View>
      <View style={s.hero}>
        <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.4)', 'rgba(236,72,153,0.12)', 'transparent']} locations={[0, 0.55, 1]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={s.heroIcon}><Ionicons name={st.active ? 'lock-closed' : 'lock-open-outline'} size={20} color="#FFFFFF" /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.display, fontSize: 20, color: game.text }}>Distraction Lock</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: st.active ? '#FFC857' : ready ? '#7EE2B8' : game.dim }}>{pill}</Text>
          </View>
        </View>
        {st.active ? (<>
          <Text style={{ fontFamily: font.display, fontSize: 44, color: game.text, marginTop: 12, letterSpacing: -1.5, fontVariant: ['tabular-nums'] }}>{remaining(st.endsAt, now)}</Text>
          {bedtime ? <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim }}>Your apps open at your wake-up time. There is no early unlock, so get some sleep. Calls always work.</Text>
            : <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim }}>{chosen.length} app{chosen.length === 1 ? '' : 's'} locked. Opening one shows the lock screen instead.</Text>}
          {!bedtime && <View style={{ marginTop: 14 }}>
            {waitLeft ? <Button label={`Ending in ${waitLeft}s. Tap to keep the lock`} icon="lock-closed" variant="ghost" onPress={() => setEndFrom(0)} />
              : <Button label="End early" icon="lock-open-outline" variant="ghost" onPress={() => { setEndFrom(Date.now()); setNow(Date.now()); }} />}
            {waitLeft ? <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: game.dim, marginTop: 6 }}>Wait {END_WAIT_S} seconds to end it. Most urges pass in less.</Text> : null}
          </View>}
        </>) : (<>
          <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim, marginTop: 8 }}>Lock the apps that pull you away, for a set time. When the time is up they unlock by themselves, even if FITSMEN is closed.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {LOCK_MINUTES.map((m) => <Chip key={m} label={`${m} min`} on={minutes === m} onPress={() => setMinutes(m)} />)}
          </View>
          <View style={{ marginTop: 14 }}><Button label={busy ? 'Starting…' : `Lock ${chosen.length || ''} app${chosen.length === 1 ? '' : 's'} for ${minutes} min`.replace('  ', ' ')} icon="lock-closed" variant="primary" onPress={ready && chosen.length && !busy ? start : undefined} /></View>
        </>)}
      </View>
      {msg ? <View style={{ marginTop: space.md }}><Notice text={msg} /></View> : null}

      {st.available && (<>
        <Heading title="Permissions" style={{ marginTop: space.lg }} />
        <Group>
          <Row icon="stats-chart-outline" title="Usage access" subtitle="Lets FITSMEN see which app is open. Nothing is recorded or sent." right={st.usageAccess ? <Ionicons name="checkmark-circle" size={22} color={colors.success} /> : <Button label="Turn on" size="sm" onPress={openUsageAccessSettings} />} />
          <Row icon="layers-outline" title="Display over other apps" subtitle="Lets the lock screen appear over a locked app." right={st.overlay ? <Ionicons name="checkmark-circle" size={22} color={colors.success} /> : <Button label="Turn on" size="sm" onPress={openOverlaySettings} />} />
        </Group>
        {!ready && <Text style={[type.small, { marginTop: 8 }]}>In Settings, find FITSMEN in the list and switch it on, then come back. This screen updates by itself.</Text>}
      </>)}
      {!st.available && <View style={{ marginTop: space.md }}><Notice text={capability().detail} tone="accent" /></View>}

      <Heading title={`Bedtime lock, every night ${clock((data.bedtime ?? DEFAULT_BEDTIME).bed)} to ${clock((data.bedtime ?? DEFAULT_BEDTIME).wake)}`} style={{ marginTop: space.lg }} />
      <BedtimePicker value={data.bedtime ?? DEFAULT_BEDTIME} onChange={(v) => set({ bedtime: v })} apps={lockedNames(apps)} />
      {st.available && bedtimeStatus()?.exactAlarms === false && <View style={{ marginTop: 10 }}><Notice text="Android may start the bedtime lock a few minutes late. Allow alarms for FITSMEN to make it start on time." tone="accent"><Button label="Allow alarms" size="sm" variant="ghost" onPress={openExactAlarmSettings} style={{ marginTop: 6 }} /></Notice></View>}

      <Heading title={`Apps to lock`} style={{ marginTop: space.lg }} />
      <AppPicker apps={apps} onChange={(next) => set({ focus: { ...data.focus, apps: next } })} />
      {!st.available && (<View style={{ marginTop: space.md }}>
        <Field label="Add another app (name)" value={name} onChangeText={setName} maxLength={30} />
        <Field label="Android package name" value={pkg} onChangeText={setPkg} autoCapitalize="none" placeholder="com.reddit.frontpage" error={pkg && !PKG_RE.test(pkg.trim()) ? 'That does not look like a package name.' : undefined} />
        <Button label="Add app" size="sm" onPress={name.trim() && PKG_RE.test(pkg.trim()) ? () => { set({ focus: { ...data.focus, apps: [...apps, { id: `c-${Date.now()}`, name: name.trim(), on: true, custom: true, pkg: pkg.trim() }] } }); setName(''); setPkg(''); } : undefined} />
      </View>)}
    </View>
  );
}
const s = StyleSheet.create({
  hero: { backgroundColor: game.bg, borderRadius: radius.lg, padding: space.md, overflow: 'hidden' },
  heroIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
});
