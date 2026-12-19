import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Field, Pill, PrimaryButton, Screen, Button, IconButton, Segmented } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useToday } from '../lib/useToday';
import { addDays, monthDays } from '../lib/daily';
import { Entry, EntryKind, GRATITUDE_PROMPT, KIND_LABEL, MAX_TEXT, MOODS, Mood, datesWithEntries, deleteEntry, entriesOn, moodLabel, promptFor, saveEntry, searchEntries } from '../lib/journal';

const ERR: Record<string, string> = { empty: 'Write something, or just pick a mood.', too_long: `Keep it under ${MAX_TEXT} characters.`, bad_date: 'That date is not valid.', not_found: 'That entry no longer exists.' };
const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default function Journal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data, journalAction, set, session } = useStore();
  const today = useToday(); const list = data.journal ?? [];
  const [tab, setTab] = useState<'write' | 'history'>('write');
  const [editing, setEditing] = useState<Entry | null>(null);
  const [kind, setKind] = useState<EntryKind>('reflection'); const [pi, setPi] = useState(0); const [text, setText] = useState(''); const [mood, setMood] = useState<Mood | undefined>(); const [msg, setMsg] = useState('');
  const [q, setQ] = useState(''); const [kf, setKf] = useState<EntryKind | 'all'>('all'); const [mo, setMo] = useState(0); const [sel, setSel] = useState<string | null>(null); const [confirm, setConfirm] = useState<string | null>(null);
  const prompt = kind === 'reflection' ? promptFor(pi) : kind === 'gratitude' ? GRATITUDE_PROMPT : undefined;
  const clear = () => { setEditing(null); setText(''); setMood(undefined); setKind('reflection'); };
  const save = () => {
    const r = journalAction((l) => saveEntry(l, { id: editing?.id, date: editing?.date ?? today, kind, prompt, text, mood }, Date.now()));
    if (!r.ok) { setMsg(ERR[r.error] ?? 'Could not save.'); return; }
    setMsg(editing ? 'Updated.' : 'Saved. Thank you for taking a moment.'); if (editing) { clear(); setTab('history'); } else { setText(''); setMood(undefined); }
  };
  const startEdit = (e: Entry) => { setEditing(e); setKind(e.kind); setText(e.text); setMood(e.mood); setMsg(''); setTab('write'); };

  const [ty, tm] = today.split('-').map(Number); const first = new Date(ty, tm - 1 + mo, 1); const days = monthDays(first.getFullYear(), first.getMonth()); const lead = (first.getDay() + 6) % 7; const has = datesWithEntries(list);
  const results = sel ? entriesOn(list, sel) : searchEntries(list, q, kf);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (confirm) setConfirm(null); else if (sel) setSel(null); else if (editing) { clear(); setMsg(''); } else onClose(); }}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={{ paddingHorizontal: 20, paddingTop: space.md }}>
          <View style={s.row}><Text style={type.display}>Journal</Text><IconButton icon="close" label="Close" onPress={onClose} /></View>
          <View style={{ paddingVertical: 12 }}><Segmented options={[['write', editing ? 'Editing' : 'Write'], ['history', `History (${list.length})`]]} value={tab} onChange={(k) => { setTab(k); if (k === 'history') setMsg(''); }} /></View>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 0, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
          {tab === 'write' && (<View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{(['reflection', 'gratitude', 'note'] as EntryKind[]).map((k) => <Chip key={k} label={KIND_LABEL[k]} on={kind === k} onPress={() => setKind(k)} />)}</View>
            {prompt && <Card style={{ marginTop: 12 }}><Text style={type.title}>{prompt}</Text>{kind === 'reflection' && !editing && <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Button size="sm" label="Another prompt" onPress={() => setPi(pi + 1)} /></View>}</Card>}
            <TextInput value={text} onChangeText={setText} multiline maxLength={MAX_TEXT} placeholder={kind === 'note' ? 'Write whatever you like…' : 'Write a few lines, as much or as little as you want…'} placeholderTextColor={colors.textFaint}
              accessibilityLabel="Journal entry" style={{ marginTop: 12, minHeight: 170, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 14, fontSize: 16 }} />
            <Text style={[type.caption, { marginTop: 14, marginBottom: 8 }]}>How are you feeling? (optional, you can skip this)</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{MOODS.map((m) => <Chip key={m.v} label={`${m.emoji} ${m.label}`} on={mood === m.v} onPress={() => setMood(mood === m.v ? undefined : m.v)} />)}</View>
            {msg ? <Text style={[type.caption, { color: colors.text, marginTop: 12 }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
            <View style={{ marginTop: space.md }}><PrimaryButton label={editing ? 'Save changes' : 'Save entry'} onPress={save} /></View>
            {editing && <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button size="sm" label="Cancel editing" onPress={() => { clear(); setMsg(''); }} /></View>}
            <PrivacyCard signedIn={!!session} sync={data.journalSync} setSync={(v) => set({ journalSync: v })} />
          </View>)}

          {tab === 'history' && (<View>
            <Field label="Search your entries" value={q} onChangeText={(t) => { setQ(t); setSel(null); }} placeholder="Search words" />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>{(['all', 'reflection', 'gratitude', 'note'] as const).map((k) => <Chip key={k} label={k === 'all' ? 'All' : KIND_LABEL[k]} on={kf === k} onPress={() => { setKf(k); setSel(null); }} />)}</View>
            <Card>
              <View style={s.row}>
                <Pressable onPress={() => setMo(mo - 1)} accessibilityLabel="Previous month" hitSlop={10}><Ionicons name="chevron-back" size={22} color={colors.text} /></Pressable>
                <Text style={type.title}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
                <Pressable onPress={() => mo < 0 && setMo(mo + 1)} accessibilityLabel="Next month" hitSlop={10}><Ionicons name="chevron-forward" size={22} color={mo < 0 ? colors.text : colors.border} /></Pressable>
              </View>
              <View style={s.grid}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => <Text key={i} style={[s.cell, type.caption]}>{l}</Text>)}
                {[...Array(lead).fill(null), ...days].map((d: string | null, i) => d ? (
                  <Pressable key={i} style={s.cell} onPress={() => setSel(sel === d ? null : d)} accessibilityRole="button" accessibilityLabel={`${nice(d)}${has.has(d) ? ', has entries' : ''}`}>
                    <View style={[s.day, has.has(d) && { backgroundColor: colors.purple }, sel === d && { borderWidth: 2, borderColor: colors.text }]}><Text style={{ color: colors.text, fontSize: 12 }}>{Number(d.slice(8))}</Text></View></Pressable>) : <View key={i} style={s.cell} />)}
              </View>
              {sel && <View style={{ alignItems: 'flex-start' }}><Button size="sm" label={`Showing ${nice(sel)}. Show all`} onPress={() => setSel(null)} /></View>}
            </Card>
            <View style={{ marginTop: space.md }}>
              {results.length === 0 && <Card><Text style={type.title}>{list.length === 0 ? 'No entries yet' : 'Nothing found'}</Text><Text style={[type.caption, { marginTop: 6 }]}>{list.length === 0 ? 'Your private entries will appear here. There is no right or wrong way to write.' : 'Try different words, or clear the filters.'}</Text></Card>}
              {results.map((e) => (
                <Card key={e.id} style={{ marginBottom: 10 }}>
                  <View style={s.row}><Text style={type.caption}>{nice(e.date)}</Text><View style={{ flexDirection: 'row', gap: 6 }}><Pill label={KIND_LABEL[e.kind]} />{e.mood ? <Pill label={`${MOODS.find((m) => m.v === e.mood)!.emoji} ${moodLabel(e.mood)}`} /> : null}</View></View>
                  {e.prompt ? <Text style={[type.caption, { marginTop: 8, fontStyle: 'italic' }]}>{e.prompt}</Text> : null}
                  {e.text ? <Text style={[type.body, { marginTop: 6 }]}>{e.text}</Text> : null}
                  {confirm === e.id ? (<View style={{ marginTop: 10 }}><Text style={type.caption}>Delete this entry for good? This cannot be undone.</Text><View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Delete" onPress={() => { journalAction((l) => deleteEntry(l, e.id)); setConfirm(null); }} /><Button size="sm" label="Keep it" onPress={() => setConfirm(null)} /></View></View>)
                    : <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Button size="sm" label="Edit" onPress={() => startEdit(e)} /><Button size="sm" variant="danger" label="Delete" onPress={() => setConfirm(e.id)} /></View>}
                </Card>))}
            </View>
            <PrivacyCard signedIn={!!session} sync={data.journalSync} setSync={(v) => set({ journalSync: v })} />
          </View>)}
        </ScrollView>
      </SafeAreaView></Screen>
    </Modal>
  );
}
export function PrivacyCard({ signedIn, sync, setSync }: { signedIn: boolean; sync: boolean; setSync: (v: boolean) => void }) {
  return (
    <Card style={{ marginTop: space.lg }}>
      <Text style={type.title}>Private to you</Text>
      <Text style={[type.caption, { marginTop: 6 }]}>{signedIn ? (sync ? 'Your journal is saved on this phone and in your own private account space, which only you can read.' : 'Your journal stays only on this phone.') : 'Your journal is saved only on this phone.'} The AI coach never sees it and friends never see it. You can delete any entry, or all your data, at any time in Profile.</Text>
      {signedIn && <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Chip label="Sync journal to my account" on={sync} onPress={() => setSync(true)} /><Chip label="Keep on this phone only" on={!sync} onPress={() => setSync(false)} /></View>}
      <Text style={[type.caption, { marginTop: 10 }]}>This is a personal notebook. It is not therapy or medical advice, and the app cannot diagnose anything. If you are feeling very low or unsafe, please talk to someone you trust or contact your local emergency or crisis service.</Text>
    </Card>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 10 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, textAlign: 'center' },
  day: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
