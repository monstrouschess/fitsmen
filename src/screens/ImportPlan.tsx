import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Field, Pill, PrimaryButton, Screen, Button, IconButton } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { Draft, DraftItem, addItem, copyDay, draftToProgramme, emptyDraft, moveItem, parseToDraft, removeItem, renameDay, scheduleNotes, setDayRest, updateItem, validateDraft } from '../lib/importPlan';
import { isHold } from '../lib/holds';
import { readDocument, recognizeImage } from '../lib/importSources';
import type { Programme } from '../store';

const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const box = { color: colors.text, backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 } as const;

function Num({ label, value, onChange }: { label: string; value?: number; onChange: (n: number | undefined) => void }) {
  return (
    <View style={{ width: 70 }}>
      <Text style={type.caption}>{label}</Text>
      <TextInput value={value === undefined ? '' : String(value)} onChangeText={(t) => { const d = t.replace(/\D/g, ''); onChange(d === '' ? undefined : parseInt(d, 10)); }}
        keyboardType="number-pad" maxLength={3} accessibilityLabel={label} style={[box, { textAlign: 'center' }]} placeholderTextColor={colors.textFaint} />
    </View>
  );
}

export default function ImportPlan({ visible, onClose, onApprove, replacing }: { visible: boolean; onClose: () => void; onApprove: (p: Programme) => void; replacing: boolean }) {
  const [step, setStep] = useState<'source' | 'review'>('source');
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<Draft>(emptyDraft()); const [copyFrom, setCopyFrom] = useState<number | null>(null); const [targets, setTargets] = useState<number[]>([]);
  const errors = useMemo(() => validateDraft(draft), [draft]); const notes = useMemo(() => scheduleNotes(draft), [draft]);
  const bad = new Set(errors.filter((e) => e.uid).map((e) => e.uid));
  const reset = () => { setStep('source'); setText(''); setMsg(''); setDraft(emptyDraft()); setCopyFrom(null); };
  const close = () => { reset(); onClose(); };
  const fromSource = async (load: () => Promise<{ ok: boolean; text?: string; note?: string; message?: string }>) => {
    setBusy(true); setMsg(''); const r = await load(); setBusy(false);
    if (!r.ok) setMsg(r.message ?? 'That did not work.'); else { setText(r.text ?? ''); setMsg(r.note ?? 'Text found. Check it below, then tap "Read my plan".'); }
  };
  const read = () => { const d = parseToDraft(text); setDraft(d); setStep('review'); };
  const D = (f: (d: Draft) => Draft) => setDraft((d) => f(d));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={step === 'review' ? () => setStep('source') : close}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
          <View style={s.row}><Text style={type.display}>{step === 'source' ? 'Import my plan' : 'Review your plan'}</Text><IconButton icon="close" label="Close" onPress={close} /></View>

          {step === 'source' && (<View>
            <Text style={[type.caption, { marginVertical: 8 }]}>Bring in a plan you already have. FITSMEN reads it, then shows you everything to check and fix before anything changes. Pictures are read on your phone and are never uploaded.</Text>
            <TextInput value={text} onChangeText={setText} multiline placeholder={'Paste your plan here, for example:\nMonday - Upper body\nPush-ups 3x12\nPlank 3 x 45s\nTuesday: Rest'} placeholderTextColor={colors.textFaint}
              accessibilityLabel="Paste your workout plan" style={[box, { minHeight: 180, textAlignVertical: 'top' }]} />
            {busy && <ActivityIndicator color={colors.purple} style={{ marginTop: 12 }} />}
            {msg ? <Text style={[type.caption, { color: colors.text, marginTop: 10 }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
            <View style={{ marginTop: space.md, gap: 10 }}>
              <PrimaryButton label="Read my plan" onPress={text.trim() ? read : undefined} />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Button size="sm" label="Upload a text file" onPress={() => fromSource(readDocument)} disabled={busy} />
                <Button size="sm" label="Choose a screenshot" onPress={() => fromSource(recognizeImage)} disabled={busy} />
                <Button size="sm" label="Start from blank" onPress={() => { setDraft(emptyDraft()); setStep('review'); }} />
              </View>
              <Text style={type.caption}>Text files (.txt, .csv, .md) work. PDF and Word files cannot be read yet: copy the text and paste it, or screenshot it.</Text>
            </View>
          </View>)}

          {step === 'review' && (<View>
            <Field label="Plan name" value={draft.name} onChangeText={(n) => D((d) => ({ ...d, name: n }))} maxLength={40} />
            {draft.warnings.map((w) => <Card key={w} style={{ marginBottom: 8, borderColor: colors.warning + '66' }}><Text style={type.caption}>{w}</Text></Card>)}
            {notes.map((w) => <Card key={w} style={{ marginBottom: 8 }}><Text style={type.caption}>{w}</Text></Card>)}
            {draft.unread.length > 0 && <Card style={{ marginBottom: 8 }}><Text style={type.title}>Lines that could not be read</Text>{draft.unread.map((l, i) => <Text key={i} style={[type.caption, { marginTop: 4 }]}>• {l}</Text>)}<Text style={[type.caption, { marginTop: 6 }]}>Add any that matter yourself below.</Text></Card>}

            {draft.days.map((day, i) => (
              <Card key={i} style={{ marginBottom: 12, opacity: day.rest ? 0.75 : 1 }}>
                <View style={s.row}><Text style={type.title}>{FULL[i]}</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}><Chip label="Training" on={!day.rest} onPress={() => D((d) => (d.days[i].rest ? addItem(setDayRest(d, i, false), i) : d))} /><Chip label="Rest day" on={day.rest} onPress={() => D((d) => setDayRest(d, i, true))} /></View></View>
                {!day.rest && (<View style={{ marginTop: 10 }}>
                  <Field label="Session name (optional)" value={day.title} onChangeText={(t) => D((d) => renameDay(d, i, t))} maxLength={40} />
                  {day.items.map((it: DraftItem, k) => (
                    <View key={it.uid} style={[s.item, bad.has(it.uid) && { borderColor: colors.warning }]}>
                      <TextInput value={it.name} onChangeText={(n) => D((d) => updateItem(d, i, it.uid, { name: n }))} placeholder="Exercise name" placeholderTextColor={colors.textFaint} maxLength={60} accessibilityLabel={`Exercise ${k + 1} name`} style={box} />
                      {it.libraryId ? <Text style={[type.caption, { marginTop: 4 }]}>In the FITSMEN library: guide and 3D video{['pushup', 'squat', 'situp'].includes(it.libraryId) ? ', plus camera counting' : ''}.</Text> : <Text style={[type.caption, { marginTop: 4 }]}>Your own exercise: manual counting or timer.</Text>}
                      {it.note ? <Text style={[type.caption, { color: colors.warning, marginTop: 4 }]}>{it.note}</Text> : null}
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <Num label="Sets" value={it.sets} onChange={(n) => D((d) => updateItem(d, i, it.uid, { sets: n ?? 0 }))} />
                        <Num label={it.seconds !== undefined ? 'Seconds' : 'Reps'} value={it.seconds ?? it.reps} onChange={(n) => D((d) => updateItem(d, i, it.uid, it.seconds !== undefined ? { seconds: n } : { reps: n }))} />
                        <Num label="Rest (s)" value={it.rest} onChange={(n) => D((d) => updateItem(d, i, it.uid, { rest: n }))} />
                      </View>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        {isHold(it.libraryId ?? 'custom:x', it.name) ? <Text style={type.caption}>A hold, so it is timed in seconds.</Text> : <>
                          <Chip label="Reps" on={it.seconds === undefined} onPress={() => D((d) => (it.seconds !== undefined ? updateItem(d, i, it.uid, { reps: 10 }) : d))} />
                          <Chip label="Seconds" on={it.seconds !== undefined} onPress={() => D((d) => (it.seconds === undefined ? updateItem(d, i, it.uid, { seconds: 30 }) : d))} /></>}
                        <Chip label={`Each ${it.each ?? 'side'}`} on={!!it.each} onPress={() => D((d) => updateItem(d, i, it.uid, { each: it.each ? undefined : 'side' }))} />
                      </View>
                      <View style={{ flexDirection: 'row', gap: 16, marginTop: 10 }}>
                        <Pressable onPress={() => D((d) => moveItem(d, i, it.uid, -1))} disabled={k === 0} accessibilityLabel={`Move ${it.name || 'exercise'} up`} hitSlop={8}><Ionicons name="arrow-up" size={22} color={k === 0 ? colors.border : colors.text} /></Pressable>
                        <Pressable onPress={() => D((d) => moveItem(d, i, it.uid, 1))} disabled={k === day.items.length - 1} accessibilityLabel={`Move ${it.name || 'exercise'} down`} hitSlop={8}><Ionicons name="arrow-down" size={22} color={k === day.items.length - 1 ? colors.border : colors.text} /></Pressable>
                        <Pressable onPress={() => D((d) => removeItem(d, i, it.uid))} accessibilityLabel={`Delete ${it.name || 'exercise'}`} hitSlop={8}><Ionicons name="trash-outline" size={22} color={colors.textDim} /></Pressable>
                      </View>
                    </View>))}
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                    <Button size="sm" label="Add exercise" onPress={() => D((d) => addItem(d, i))} />
                    {day.items.length > 0 && <Chip label="Copy to other days" on={copyFrom === i} onPress={() => { setCopyFrom(copyFrom === i ? null : i); setTargets([]); }} />}
                  </View>
                  {copyFrom === i && (<View style={{ marginTop: 10 }}>
                    <Text style={type.caption}>Copy this session to:</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 }}>{FULL.map((n, k) => k !== i && <Chip key={n} label={n.slice(0, 3)} on={targets.includes(k)} onPress={() => setTargets(targets.includes(k) ? targets.filter((x) => x !== k) : [...targets, k])} />)}</View>
                    <Button size="sm" label="Copy now (replaces those days)" onPress={() => { D((d) => copyDay(d, i, targets)); setCopyFrom(null); setTargets([]); }} disabled={targets.length === 0} />
                  </View>)}
                </View>)}
              </Card>))}

            {errors.length > 0 && <Card style={{ borderColor: colors.warning + '88', marginBottom: 12 }}><Text style={type.title}>To fix before you can activate</Text>{errors.map((e, k) => <Text key={k} style={[type.caption, { marginTop: 4 }]}>• {e.message}</Text>)}</Card>}
            <Card style={{ marginBottom: 12 }}><Text style={type.caption}>{replacing ? 'This will replace your current plan. A backup is kept, so you can restore it from Profile.' : 'Nothing changes until you tap the button below.'} Your approved plan stays yours: the quick draft and the AI coach can only suggest changes, and you choose whether to accept them.</Text></Card>
            <PrimaryButton label={errors.length ? `Fix ${errors.length} thing${errors.length === 1 ? '' : 's'} first` : replacing ? 'Approve and replace my plan' : 'Approve and activate'} onPress={errors.length ? undefined : () => { onApprove(draftToProgramme(draft)); reset(); }} />
            <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Button size="sm" label="Back to the text" onPress={() => setStep('source')} /></View>
          </View>)}
        </ScrollView>
      </SafeAreaView></Screen>
    </Modal>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  item: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginBottom: 10, backgroundColor: colors.surfaceHigh },
});
