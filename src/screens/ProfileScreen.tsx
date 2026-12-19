import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Card, Pill, Chip, Field, PrimaryButton } from '../components/ui';
import { colors, space, type } from '../theme';
import { levelInfo, rankFor, xpTotal, ACHIEVEMENTS } from '../lib/progress';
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

const avatars = ['🙂', '😎', '🦁', '🐺', '🦅', '🐉', '🦊', '🐻', '🚀', '🔥', '⚡', '👑'];
const borders = [
  { name: 'Plain', color: colors.border, level: 1 }, { name: 'Violet', color: colors.purple, level: 1 },
  { name: 'Deep glow', color: '#C4B5FD', level: 5 }, { name: 'Ember', color: colors.warning, level: 10 },
];
const coaches = ['Calm and encouraging', 'Energetic and motivating', 'Direct and challenging', 'Friendly and conversational'];

export default function ProfileScreen() {
  const { data, set, session, signOut, cloud, activateProgramme, restoreProgramme } = useStore();
  const [pending, setPending] = useState<Programme | null>(null);
  const tryActivate = (p: Programme, confirmed = false) => { const r = activateProgramme(p, userApproval(confirmed)); if (r.ok) { setPending(null); setSub('main'); scheduleFromData(r.data, false); } else if (r.error === 'confirm_replace_required') setPending(p); else setNote('That plan could not be activated.'); };
  const lv = levelInfo(xpTotal(data)).level;
  const [sub, setSub] = useState<'main' | 'reminders' | 'programme' | 'focus' | 'voice' | 'data'>('main');
  const [note, setNote] = useState('');
  const [tool, setTool] = useState<Tool | null>(null);
  const back = <Chip label="Back to profile" onPress={() => setSub('main')} />;

  if (sub !== 'main') return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}><ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 130 }}>
      {back}
      <Text style={[type.display, { marginVertical: space.md }]}>{sub === 'reminders' ? 'Reminder times' : sub === 'focus' ? 'Reminders & Distraction Lock' : sub === 'voice' ? 'Coach voice' : sub === 'data' ? 'Data & privacy' : 'Edit programme'}</Text>
      {sub === 'reminders' ? <View>
        <Reminders days={data.days} pref={data.restDays} value={syncReminders(data.days, data.restDays, data.reminders)} onChange={(v) => set({ reminders: v })} />
        <PrimaryButton label="Save and schedule" onPress={async () => { const r = syncReminders(data.days, data.restDays, data.reminders); set({ reminders: r }); setNote(await scheduleFromData({ ...data, reminders: r }, true)); }} />
        {note ? <Text style={[type.caption, { marginTop: 10 }]}>{note}</Text> : null}
      </View> : sub === 'focus' ? <FocusSettings /> : sub === 'voice' ? <VoicePanel /> : sub === 'data' ? <DataPanel /> : (<View>
        {pending && <Card style={{ marginBottom: 12, borderColor: colors.warning + '88' }}><Text style={type.title}>Replace your current plan?</Text><Text style={[type.caption, { marginVertical: 8 }]}>Your current plan is yours. This replaces it, and a backup is kept so you can restore it from Profile.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}><Chip label="Replace it" onPress={() => tryActivate(pending, true)} /><Chip label="Keep my plan" onPress={() => setPending(null)} /></View></Card>}
        {note ? <Text style={[type.caption, { marginBottom: 8 }]}>{note}</Text> : null}
        <ProgrammeBuilder data={data} replacing={isUserOwned(data.programme)} onActivate={(p) => tryActivate(p)} />
      </View>)}
    </ScrollView></SafeAreaView></Screen>
  );

  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 130 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginTop: space.md }}>
          <View style={[s.avatar, { borderColor: borders[data.border].color }]}><Text style={{ fontSize: 54 }}>{data.avatar}</Text></View>
          <Text style={[type.display, { marginTop: 12 }]}>{data.username || 'You'}</Text>
          <Pill label={`${rankFor(lv)} · Level ${lv}`} />
          <Text style={[type.caption, { marginTop: 6 }]}>{session?.user.email ?? 'Local profile, not backed up'}</Text>
        </View>
        <Text style={[type.title, s.h]}>Avatar</Text>
        <View style={s.grid}>{avatars.map((a) => (
          <Pressable key={a} onPress={() => set({ avatar: a })} accessibilityLabel={`Avatar ${a}`} style={[s.cell, data.avatar === a && s.sel]}><Text style={{ fontSize: 28 }}>{a}</Text></Pressable>
        ))}</View>
        <Text style={[type.title, s.h]}>Border</Text>
        <View style={s.grid}>{borders.map((b, i) => {
          const locked = b.level > lv;
          return <Chip key={b.name} label={locked ? `${b.name} · Level ${b.level}` : b.name} on={data.border === i} disabled={locked} onPress={() => set({ border: i })} />;
        })}</View>
        <Text style={[type.title, s.h]}>Coach personality</Text>
        {coaches.map((c, i) => (
          <Pressable key={c} onPress={() => set({ coach: i })}>
            <Card style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', borderColor: data.coach === i ? colors.purple : colors.border }}>
              <Text style={type.body}>{c}</Text>{data.coach === i && <Pill label="Selected" />}
            </Card>
          </Pressable>
        ))}
        <Text style={[type.caption, { marginTop: 4 }]}>Coach voice audio is not built yet. Your choice is saved for later.</Text>
        <Text style={[type.title, s.h]}>Achievements</Text>
        {Object.keys(data.achievements).length === 0 ? <Text style={type.caption}>None yet. They unlock automatically as you train.</Text> :
          ACHIEVEMENTS.filter((a) => data.achievements[a.id]).map((a) => <Card key={a.id} style={{ marginBottom: 8 }}><Text style={type.body}>{a.name}</Text><Text style={type.caption}>{a.desc}</Text></Card>)}
        <Text style={[type.title, s.h]}>Training</Text>
        <Card><Text style={type.body}>{data.days} days a week · {data.duration} min sessions</Text>
          <Text style={type.caption}>Programme: {data.programme ? ({ manual: 'built by you', rules: 'rule-based draft', coach: 'changed with your coach', imported: 'imported by you' }[data.programme.source]) : 'none'}</Text></Card>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Chip label="Reminder times" onPress={() => setSub('reminders')} />{data.programmeBackup && <Chip label="Restore previous plan" onPress={() => { const r = restoreProgramme(userApproval(true)); if (r.ok) scheduleFromData(r.data, false); }} />}<Chip label="Edit programme" onPress={() => setSub('programme')} /><Chip label="Distraction Lock" onPress={() => setSub('focus')} />
        </View>
        <Text style={[type.title, s.h]}>Wellbeing and records</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Chip label="Journal" onPress={() => setTool('journal')} /><Chip label="Breathing" onPress={() => setTool('breathing')} /><Chip label="Personal records" onPress={() => setTool('records')} /></View>
        <Text style={[type.title, s.h]}>Settings</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Chip label="Coach voice" onPress={() => setSub('voice')} /><Chip label="Data & privacy" onPress={() => setSub('data')} /></View>
        <Text style={[type.title, s.h]}>Account</Text>
        <Text style={type.caption}>{cloud}</Text>
        <View style={{ marginTop: 12, alignItems: 'flex-start' }}><Chip label={session ? 'Log out' : 'Leave local mode'} onPress={signOut} /></View>
      </ScrollView>
      <ToolsHost tool={tool} onClose={() => setTool(null)} />
    </SafeAreaView></Screen>
  );
}
const s = StyleSheet.create({
  avatar: { width: 112, height: 112, borderRadius: 56, borderWidth: 3, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' },
  h: { marginTop: space.lg, marginBottom: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: 62, height: 62, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  sel: { borderColor: colors.purple, backgroundColor: colors.purpleSoft },
});
