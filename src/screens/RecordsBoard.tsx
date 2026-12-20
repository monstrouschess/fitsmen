// Friends > Records: pick an exercise, see where everyone stands, and set a record with the camera or by hand.
import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, Chip, Field, Group, Notice, PrimaryButton } from '../components/ui';
import { colors, font, space, type } from '../theme';
import { RECORD_EXERCISES, RecordExercise, recordBoard, toBeat, recordMessage } from '../lib/friendsLogic';
import type { FriendsState } from '../lib/friendsApi';
import { loadCameraCounter } from '../lib/loadCamera';

type Saved = { improved: boolean; best: number; previous?: number | null };

export default function RecordsBoard({ state, data, busy, onSave, onAdd }: {
  state: FriendsState; data: any; busy: boolean; onAdd: () => void;
  onSave: (exercise: RecordExercise, value: number, source: 'camera' | 'manual') => Promise<Saved | null>;
}) {
  const [ex, setEx] = useState<RecordExercise>('pushup');
  const [attempt, setAttempt] = useState<null | 'choose' | 'camera' | 'manual'>(null);
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState('');
  const reps = useRef(0);
  const me = state.me!;
  const board = recordBoard(ex, { id: me.id, username: me.username, avatar: me.avatar }, state.friends, state.records ?? []);
  const beat = toBeat(board);
  const mine = board.find((e) => e.you)!;
  // The camera is loaded only when opened; without it (Expo Go, web preview) people enter reps by hand.
  const CamC = attempt === 'camera' ? loadCameraCounter() : null;
  const exName = RECORD_EXERCISES.find((e) => e.id === ex)!.name;

  const save = async (value: number, source: 'camera' | 'manual') => {
    setAttempt(null); setTyped('');
    if (value < 1) { setMsg('No reps were counted, so nothing was saved.'); return; }
    const r = await onSave(ex, value, source);
    if (r) setMsg(recordMessage(r, ex, beat));
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: space.md }}>
        {RECORD_EXERCISES.map((e) => <Chip key={e.id} label={e.name} on={ex === e.id} onPress={() => { setEx(e.id); setMsg(''); }} />)}
      </View>

      <Card style={{ marginBottom: space.md, borderColor: colors.purple }}>
        <Text style={type.caption}>{beat === null ? 'Nobody has set a record yet. Be the first.' : mine.value > beat ? 'You are top. Can you go higher?' : `${beat} to beat`}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
          <Text style={s.mine}>{mine.value}</Text><Text style={type.caption}>your best {exName.toLowerCase()}</Text>
        </View>
        <View style={{ marginTop: 12 }}><PrimaryButton label="Set a record" icon="trophy-outline" onPress={busy ? undefined : () => { setMsg(''); setAttempt('choose'); }} /></View>
      </Card>
      {msg ? <View style={{ marginBottom: space.md }}><Notice text={msg} tone="accent" icon="trophy-outline" /></View> : null}

      <Group>{board.map((e) => (
        <View key={e.userId} style={[s.row, e.you && { backgroundColor: colors.purple + '10' }]} accessibilityLabel={`${e.you ? 'You' : e.username}: ${e.tried ? `${e.value} ${exName}` : 'not tried yet'}`}>
          <Text style={s.place}>{e.place ?? '–'}</Text>
          <Avatar value={e.avatar} name={e.username} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={type.body} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {e.source === 'camera' && <Ionicons name="videocam" size={12} color={colors.success} />}
              <Text style={[type.small, e.source === 'camera' && { color: colors.success }]}>{!e.tried ? 'Not tried yet' : e.source === 'camera' ? 'Counted by camera' : 'Entered by hand'}</Text>
            </View>
          </View>
          <Text style={[s.value, !e.tried && { color: colors.textFaint }]}>{String(e.value).padStart(2, '0')}</Text>
        </View>))}
      </Group>
      {state.friends.length === 0 && <View style={{ marginTop: space.md }}><Button label="Add friends to compete" icon="person-add-outline" onPress={onAdd} /></View>}
      <Text style={[type.small, { marginTop: space.md }]}>Your best set is shared with your friends when you save it. Only your highest score is kept.</Text>

      {/* Choose how to count */}
      <Modal visible={attempt === 'choose' || attempt === 'manual'} transparent animationType="fade" onRequestClose={() => setAttempt(null)}>
        <Pressable style={s.scrim} onPress={() => setAttempt(null)} />
        <SafeAreaView edges={['bottom']} style={s.sheet}><ScrollView contentContainerStyle={{ padding: space.lg }} keyboardShouldPersistTaps="handled">
          <Text style={type.display}>{exName} record</Text>
          <Text style={[type.caption, { marginTop: 4 }]}>{beat === null ? 'One set, as many good reps as you can.' : `One set. Beat ${beat} to go top.`}</Text>
          <Card style={{ marginTop: space.md }}><Text style={type.caption}>Warm up first. Count only full, controlled reps, and stop when your form breaks or anything hurts.</Text></Card>
          {attempt === 'choose' ? (
            <View style={{ marginTop: space.lg, gap: 10 }}>
              <PrimaryButton label="Count with the camera" icon="videocam-outline" onPress={() => { reps.current = 0; setAttempt(loadCameraCounter() ? 'camera' : 'manual'); }} />
              <Button label="Enter my reps by hand" icon="create-outline" onPress={() => setAttempt('manual')} />
            </View>
          ) : (
            <View style={{ marginTop: space.lg }}>
              <Field label={`${exName} in one set`} value={typed} onChangeText={(v) => setTyped(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} autoFocus hint="Entered scores are marked as entered by hand." />
              <PrimaryButton label="Save record" onPress={Number(typed) >= 1 && Number(typed) <= 500 ? () => save(Number(typed), 'manual') : undefined} />
            </View>
          )}
        </ScrollView></SafeAreaView>
      </Modal>

      {attempt === 'camera' && CamC && (
        <CamC exercise={ex} name={exName} set={1} sets={1} target={500} startReps={0} voice={data.voice} personality={data.coach}
          record={{ toBeat: beat }}
          onCount={(n: number) => { reps.current = n; }}
          onFinish={() => save(reps.current, 'camera')}
          onManual={() => { setTyped(reps.current ? String(reps.current) : ''); setAttempt('manual'); }}
          onExit={() => setAttempt(null)} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  mine: { fontFamily: font.display, fontSize: 44, lineHeight: 50, color: colors.text, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  place: { width: 22, textAlign: 'center', fontFamily: font.semibold, fontSize: 15, color: colors.textDim },
  value: { fontFamily: font.display, fontSize: 24, color: colors.text, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  scrim: { flex: 1, backgroundColor: 'rgba(10,10,20,0.45)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '80%' },
});
