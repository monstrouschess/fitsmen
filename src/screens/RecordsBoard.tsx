// Friends > Records: pick an exercise, see where everyone stands, and set a record. Records are camera-counted only,
// so nobody can type in 200 push-ups.
import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, Chip, Group, Notice, PrimaryButton } from '../components/ui';
import { colors, font, space, type } from '../theme';
import { RECORD_EXERCISES, RecordExercise, recordBoard, toBeat, recordMessage, fmtRecord } from '../lib/friendsLogic';
import type { FriendsState } from '../lib/friendsApi';
import { loadCameraCounter } from '../lib/loadCamera';

type Saved = { improved: boolean; best: number; previous?: number | null };

export default function RecordsBoard({ state, data, busy, onSave, onAdd }: {
  state: FriendsState; data: any; busy: boolean; onAdd: () => void;
  onSave: (exercise: RecordExercise, value: number, source: 'camera') => Promise<Saved | null>;
}) {
  const [ex, setEx] = useState<RecordExercise>('pushup');
  const [attempt, setAttempt] = useState<null | 'ready' | 'camera'>(null);
  const [msg, setMsg] = useState('');
  const reps = useRef(0);
  const me = state.me!;
  const board = recordBoard(ex, { id: me.id, username: me.username, avatar: me.avatar }, state.friends, state.records ?? []);
  const beat = toBeat(board);
  const mine = board.find((e) => e.you)!;
  const exInfo = RECORD_EXERCISES.find((e) => e.id === ex)!;
  const timed = exInfo.unit === 's';
  // The camera is loaded only when opened. Without it (Expo Go, web preview) records cannot be set at all.
  const CamC = attempt === 'camera' ? loadCameraCounter() : null;
  const hasCamera = attempt === 'ready' ? !!loadCameraCounter() : true;

  const save = async (value: number) => {
    setAttempt(null);
    if (value < 1) { setMsg(timed ? 'The camera did not see a plank, so nothing was saved.' : 'No reps were counted, so nothing was saved.'); return; }
    const r = await onSave(ex, value, 'camera');
    if (r) setMsg(recordMessage(r, ex, beat));
  };

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: space.md, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {RECORD_EXERCISES.map((e) => <Chip key={e.id} label={e.name} on={ex === e.id} onPress={() => { setEx(e.id); setMsg(''); }} />)}
      </ScrollView>

      <Card style={{ marginBottom: space.md, borderColor: colors.purple }}>
        <Text style={type.caption}>{beat === null ? 'Nobody has set a record yet. Be the first.' : mine.value > beat ? 'You are top. Can you go higher?' : `${fmtRecord(beat, ex)} to beat`}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
          <Text style={s.mine}>{mine.value}</Text><Text style={type.caption}>{timed ? 'seconds, your best plank' : `your best ${exInfo.name.toLowerCase()}`}</Text>
        </View>
        <View style={{ marginTop: 12 }}><PrimaryButton label="Set a record" icon="videocam-outline" onPress={busy ? undefined : () => { setMsg(''); setAttempt('ready'); }} /></View>
      </Card>
      {msg ? <View style={{ marginBottom: space.md }}><Notice text={msg} tone="accent" icon="trophy-outline" /></View> : null}

      <Group>{board.map((e) => (
        <View key={e.userId} style={[s.row, e.you && { backgroundColor: colors.purple + '10' }]} accessibilityLabel={`${e.you ? 'You' : e.username}: ${e.tried ? fmtRecord(e.value, ex) : 'not tried yet'}`}>
          <Text style={s.place}>{e.place ?? '–'}</Text>
          <Avatar value={e.avatar} name={e.username} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={type.body} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            <Text style={type.small}>{e.tried ? 'Counted by camera' : 'Not tried yet'}</Text>
          </View>
          <Text style={[s.value, !e.tried && { color: colors.textFaint }]}>{String(e.value).padStart(2, '0')}{timed ? <Text style={s.unit}>s</Text> : null}</Text>
        </View>))}
      </Group>
      {state.friends.length === 0 && <View style={{ marginTop: space.md }}><Button label="Add friends to compete" icon="person-add-outline" onPress={onAdd} /></View>}
      <Text style={[type.small, { marginTop: space.md }]}>Records are counted by the camera only, so everyone is compared fairly. Your best is shared with friends when you save it.</Text>

      {/* Before the camera opens */}
      <Modal visible={attempt === 'ready'} transparent animationType="fade" onRequestClose={() => setAttempt(null)}>
        <Pressable style={s.scrim} onPress={() => setAttempt(null)} />
        <SafeAreaView edges={['bottom']} style={s.sheet}><ScrollView contentContainerStyle={{ padding: space.lg }}>
          <Text style={type.display}>{exInfo.name} record</Text>
          <Text style={[type.caption, { marginTop: 4 }]}>{timed ? (beat === null ? 'Hold a straight plank as long as you can.' : `Hold longer than ${beat} seconds to go top.`) : beat === null ? 'One set, as many good reps as you can.' : `One set. Beat ${beat} to go top.`}</Text>
          <Card style={{ marginTop: space.md }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Ionicons name="videocam" size={18} color={colors.purple} style={{ marginTop: 2 }} />
              <Text style={[type.caption, { flex: 1 }]}>{timed
                ? 'The camera times you. The clock only runs while your shoulders, hips and ankles are in a straight line, and the hold ends if you drop out of position for 2 seconds.'
                : 'The camera counts your reps. Only full reps count. Warm up first, and stop when your form breaks or anything hurts.'}</Text>
            </View>
          </Card>
          <View style={{ marginTop: space.lg }}>
            {hasCamera
              ? <PrimaryButton label="Start the camera" icon="videocam-outline" onPress={() => { reps.current = 0; setAttempt('camera'); }} />
              : <Notice text="Records need the camera, which is not in this version of the app. Install the full app from the download link." />}
          </View>
        </ScrollView></SafeAreaView>
      </Modal>

      {attempt === 'camera' && CamC && (
        <CamC exercise={ex} name={exInfo.name} set={1} sets={1} target={timed ? 3600 : 500} startReps={0} voice={data.voice} personality={data.coach}
          record={{ toBeat: beat }}
          onCount={(n: number) => { reps.current = n; }}
          onFinish={() => save(reps.current)}
          onManual={() => setAttempt(null)}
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
  unit: { fontSize: 15, color: colors.textDim },
  scrim: { flex: 1, backgroundColor: 'rgba(10,10,20,0.45)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '80%' },
});
