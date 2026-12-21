import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, Chip, Field, PrimaryButton, Button, Group, Row, Avatar, AVATARS, SubHeader, Heading, Notice } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { levelInfo, rankFor, rankNumber, xpTotal } from '../lib/progress';
import { useStore } from '../store';
import { syncReminders } from '../lib/plan';
import { scheduleFromData } from '../lib/notify';
import FocusSettings from './FocusSettings';
import { VoicePanel, DataPanel } from './SettingsPanels';
import ToolsHost, { type Tool } from './Tools';
import Reminders from './Reminders';
import ProgrammeBuilder from './ProgrammeBuilder';
import { isUserOwned, userApproval } from '../lib/programmeGuard';
import type { Programme } from '../store';
import { versionLine } from '../lib/appUpdates';
import app from '../../app.json';
import { BORDERS } from '../lib/ranks';

// Borders 0 to 9 (saved as a number). The tier borders unlock when you reach each tier (see lib/ranks.ts).
const borders = BORDERS.map((b, i) => (i === 0 ? { ...b, color: colors.borderStrong } : i === 1 ? { ...b, color: colors.purple } : i === 3 ? { ...b, color: colors.warning } : b));
const coaches = [
  { name: 'Calm and encouraging', desc: 'Steady, reassuring, unhurried.' },
  { name: 'Energetic and motivating', desc: 'Upbeat and lively.' },
  { name: 'Direct and challenging', desc: 'Short, clear, to the point.' },
  { name: 'Friendly and conversational', desc: 'Relaxed, like a training buddy.' },
];
const EQUIP = ['Dumbbells', 'Treadmill', 'Parallettes', 'Dip bars', 'Pull-up bar', 'Weight bench', 'Barbell and weights', 'Resistance bands', 'Exercise mat', 'Stationary bike'];
const SOURCE: Record<Programme['source'], string> = { manual: 'Built by you', rules: 'Rule-based draft', coach: 'Changed with your coach', imported: 'Imported by you' };
type Sub = 'main' | 'look' | 'training' | 'coach' | 'reminders' | 'programme' | 'focus' | 'voice' | 'data';
const TITLES: Record<Exclude<Sub, 'main'>, string> = { look: 'Avatar and name', training: 'Training preferences', coach: 'Coach personality', reminders: 'Reminder times', programme: 'Edit programme', focus: 'Reminders & Distraction Lock', voice: 'Coach voice', data: 'Data & privacy' };

export default function ProfileScreen() {
  const { data, set, session, signOut, cloud, activateProgramme, restoreProgramme } = useStore();
  const [pending, setPending] = useState<Programme | null>(null);
  const [sub, setSub] = useState<Sub>('main');
  const [note, setNote] = useState('');
  const [tool, setTool] = useState<Tool | null>(null);
  const [name, setName] = useState(data.username);
  const [callMe, setCallMe] = useState(data.name ?? '');
  const [kg, setKg] = useState(data.weightKg ?? '');
  const nav = useNavigation<any>();
  const tryActivate = (p: Programme, confirmed = false) => { const r = activateProgramme(p, userApproval(confirmed)); if (r.ok) { setPending(null); setSub('main'); scheduleFromData(r.data, false); } else if (r.error === 'confirm_replace_required') setPending(p); else setNote('That plan could not be activated.'); };
  const lv = levelInfo(xpTotal(data)).level;
  const go = (x: Sub) => { setNote(''); setSub(x); };
  const toggleEquip = (g: string) => set({ equipment: data.equipment.includes(g) ? data.equipment.filter((x) => x !== g) : [...data.equipment, g] });

  if (sub !== 'main') return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}><ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={() => { setPending(null); go('main'); }} backLabel="Profile" title={TITLES[sub]} />

      {sub === 'look' && <View>
        <View style={{ alignItems: 'center', marginBottom: space.lg }}><Avatar value={data.avatar} name={data.username} size={96} ring={borders[data.border]?.color} /></View>
        <Field label="Username" value={name} onChangeText={setName} autoCapitalize="none" maxLength={20}
          error={name.trim().length > 0 && name.trim().length < 2 ? 'At least 2 characters.' : undefined}
          onEndEditing={() => { if (name.trim().length >= 2) set({ username: name.trim() }); else setName(data.username); }} />
        <Field label="What your coach calls you" value={callMe} onChangeText={setCallMe} maxLength={30} autoCapitalize="words"
          onEndEditing={() => { if (callMe.trim()) set({ name: callMe.trim() }); else setCallMe(data.name ?? ''); }} />
        <Field label="Weight in kg (optional, private)" value={kg} onChangeText={(v) => setKg(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" maxLength={3}
          hint="Only used for starting-weight suggestions. Leave empty to remove it."
          onEndEditing={() => { const n = Number(kg); if (!kg || (n >= 25 && n <= 300)) set({ weightKg: kg }); else setKg(data.weightKg ?? ''); }} />
        <Heading title="Avatar" />
        <View style={s.grid}>{AVATARS.map((a) => (
          <Pressable key={a} onPress={() => set({ avatar: a })} accessibilityRole="button" accessibilityLabel={`Avatar ${a}`} accessibilityState={{ selected: data.avatar === a }} style={[s.cell, data.avatar === a && s.sel]}>
            <Ionicons name={a} size={24} color={data.avatar === a ? colors.text : colors.textDim} />
          </Pressable>
        ))}</View>
        <Heading title="Border" style={{ marginTop: space.lg }} />
        <View style={s.chips}>{borders.map((b, i) => {
          const locked = b.level > lv;
          return <Chip key={b.name} label={locked ? `${b.name}, level ${b.level}` : b.name} icon={locked ? 'lock-closed' : undefined} on={data.border === i} disabled={locked} onPress={() => set({ border: i })} />;
        })}</View>
        <Text style={[type.small, { marginTop: 10 }]}>New borders unlock as you level up: Ember at level 10, and one for each rank tier from Bronze to Legend.</Text>
      </View>}

      {sub === 'training' && <View>
        <Group>
          <Row icon="calendar-outline" title="Training days" value={`${data.days} a week`} />
          <Row icon="barbell-outline" title="Programme" value={data.programme ? SOURCE[data.programme.source] : 'None'} onPress={() => go('programme')} />
        </Group>
        <Text style={[type.small, { marginTop: 8 }]}>Training days come from your programme. Edit the programme to change them.</Text>
        <Heading title="Session length" style={{ marginTop: space.lg }} />
        <View style={s.chips}>{[20, 30, 40, 60].map((n) => <Chip key={n} label={`${n} min`} on={data.duration === n} onPress={() => set({ duration: n })} />)}</View>
        <Heading title="Where you train" style={{ marginTop: space.lg }} />
        <View style={s.chips}><Chip label="Home" on={data.env === 'home'} onPress={() => set({ env: 'home' })} /><Chip label="Gym" on={data.env === 'gym'} onPress={() => set({ env: 'gym' })} /></View>
        <Heading title="Equipment" style={{ marginTop: space.lg }} />
        <View style={s.chips}>
          {EQUIP.map((g) => <Chip key={g} label={g} on={data.equipment.includes(g)} onPress={() => toggleEquip(g)} />)}
          <Chip label="No equipment" on={data.equipment.length === 0} onPress={() => set({ equipment: [] })} />
        </View>
        <Text style={[type.small, { marginTop: 10 }]}>Used for exercise suggestions, the library filter and your coach. It never changes your current programme by itself.</Text>
      </View>}

      {sub === 'coach' && <View>
        <Group>{coaches.map((c, i) => (
          <Row key={c.name} title={c.name} subtitle={c.desc} onPress={() => set({ coach: i })}
            right={data.coach === i ? <Ionicons name="checkmark-circle" size={22} color={colors.purpleBright} /> : <Ionicons name="ellipse-outline" size={22} color={colors.textFaint} />} />))}
        </Group>
        <Text style={[type.small, { marginTop: 10 }]}>Changes how the coach writes and, if voice is on, how it sounds. Safety rules are the same for every personality.</Text>
        <View style={{ marginTop: space.lg }}><Button label="Coach voice settings" icon="volume-high-outline" onPress={() => go('voice')} /></View>
      </View>}

      {sub === 'reminders' && <View>
        <Reminders days={data.days} pref={data.restDays} value={syncReminders(data.days, data.restDays, data.reminders)} onChange={(v) => set({ reminders: v })} />
        <PrimaryButton label="Save and schedule" onPress={async () => { const r = syncReminders(data.days, data.restDays, data.reminders); set({ reminders: r }); setNote(await scheduleFromData({ ...data, reminders: r }, true)); }} />
        {note ? <Text style={[type.caption, { marginTop: 10 }]}>{note}</Text> : null}
      </View>}

      {sub === 'focus' && <FocusSettings />}
      {sub === 'voice' && <VoicePanel />}
      {sub === 'data' && <DataPanel />}

      {sub === 'programme' && <View>
        {pending && <Card tone="warning" style={{ marginBottom: 12 }}>
          <Text style={type.title}>Replace your current plan?</Text>
          <Text style={[type.caption, { marginVertical: 8 }]}>Your current plan is yours. This replaces it, and a backup is kept so you can restore it from Profile.</Text>
          <View style={{ gap: 8 }}><Button label="Replace it" variant="danger" onPress={() => tryActivate(pending, true)} /><Button label="Keep my plan" onPress={() => setPending(null)} /></View>
        </Card>}
        {note ? <View style={{ marginBottom: 8 }}><Notice text={note} /></View> : null}
        <ProgrammeBuilder data={data} replacing={isUserOwned(data.programme)} onActivate={(p) => tryActivate(p)} />
      </View>}
    </ScrollView></SafeAreaView></Screen>
  );

  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={s.page}>
        <Pressable onPress={() => go('look')} style={s.head} accessibilityRole="button" accessibilityLabel="Change avatar and name">
          <Avatar value={data.avatar} name={data.username} size={72} ring={borders[data.border]?.color} />
          <View style={{ flex: 1 }}>
            <Text style={type.display} numberOfLines={1}>{data.username || 'You'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}><Pill label={`Rank ${rankNumber(lv)}`} /><Text style={[type.label, { color: colors.purpleBright }]}>{rankFor(lv)}</Text></View>
          </View>
          <Ionicons name="create-outline" size={20} color={colors.textDim} />
        </Pressable>
        <Text style={[type.caption, { marginTop: 12 }]}>{session?.user.email ?? 'Local profile on this phone. Not backed up.'}</Text>

        <Heading title="Training" style={s.h} />
        <Group>
          <Row icon="options-outline" title="Training preferences" subtitle={`${data.days} days a week, ${data.duration} min, ${data.equipment.length ? `${data.equipment.length} equipment` : 'no equipment'}`} onPress={() => go('training')} />
          <Row icon="barbell-outline" title="Edit programme" subtitle={data.programme ? SOURCE[data.programme.source] : 'No programme yet'} onPress={() => go('programme')} />
          {data.programmeBackup ? <Row icon="arrow-undo-outline" title="Restore previous plan" subtitle="Swap back to the plan you had before" onPress={() => { const r = restoreProgramme(userApproval(true)); if (r.ok) scheduleFromData(r.data, false); }} /> : null}
          <Row icon="alarm-outline" title="Reminder times" onPress={() => go('reminders')} />
        </Group>

        <Heading title="Coach" style={s.h} />
        <Group>
          <Row icon="chatbubbles-outline" title="Open the AI coach" onPress={() => nav.navigate('Coach')} />
          <Row icon="sparkles-outline" title="Coach personality" subtitle={coaches[data.coach]?.name} onPress={() => go('coach')} />
          <Row icon="volume-high-outline" title="Coach voice" subtitle={data.voice?.enabled ? 'On' : 'Off'} onPress={() => go('voice')} />
        </Group>

        <Heading title="Social" style={s.h} />
        <Group>
          <Row icon="people-outline" title="Friends" subtitle={session ? 'Friends, requests, challenges and privacy' : 'Needs an account'} onPress={() => nav.navigate('Friends')} />
        </Group>

        <Heading title="Wellbeing and records" style={s.h} />
        <Group>
          <Row icon="book-outline" title="Journal" subtitle="Private. Never sent to the coach." onPress={() => setTool('journal')} />
          <Row icon="leaf-outline" title="Breathing" onPress={() => setTool('breathing')} />
          <Row icon="nutrition-outline" title="Food" subtitle="Your daily range, scanning, meals and recipes" onPress={() => nav.navigate('Food')} />
          <Row icon="trophy-outline" title="Personal records" onPress={() => setTool('records')} />
        </Group>

        <Heading title="Focus" style={s.h} />
        <Group>
          <Row icon="timer-outline" title="Distraction Lock" subtitle="Locks the apps you choose for a set time. Calls are never locked." onPress={() => go('focus')} />
        </Group>

        <Heading title="Privacy and data" style={s.h} />
        <Group>
          <Row icon="shield-checkmark-outline" title="Data & privacy" subtitle="Export, delete, cloud sync" onPress={() => go('data')} />
          <Row icon="cloud-outline" title="Sync status" subtitle={cloud} />
          <Row icon="key-outline" title="Permissions" subtitle="Camera, only for rep counting, analysed on the phone and never saved. Notifications, only for your reminders." />
        </Group>

        <Heading title="About" style={s.h} />
        <Group>
          <Row icon="information-circle-outline" title="FITSMEN" value={`Version ${versionLine(app.expo.version)}`} subtitle="Free. No ads, no subscriptions, no tracking." />
        </Group>

        <View style={{ marginTop: space.xl }}>
          <Button label={session ? 'Log out' : 'Leave local mode'} icon="log-out-outline" onPress={signOut} />
          <Text style={[type.small, { marginTop: 8, textAlign: 'center' }]}>{session ? 'Your data stays on this phone.' : 'Your data stays on this phone. You can log in or come back to local mode.'}</Text>
        </View>
      </ScrollView>
      <ToolsHost tool={tool} onClose={() => setTool(null)} />
    </SafeAreaView></Screen>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: space.sm },
  h: { marginTop: space.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  sel: { borderColor: colors.purple, backgroundColor: colors.purpleSoft },
});
