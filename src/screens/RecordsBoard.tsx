// Friends > Records: pick an exercise, see where everyone stands, and set a record. Records are camera-counted only,
// so nobody can type in 200 push-ups.
import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, Chip, Notice, PrimaryButton, Segmented } from '../components/ui';
import { colors, font, space, type } from '../theme';
import { RECORD_EXERCISES, RecordExercise, recordBoard, toBeat, recordMessage, fmtRecord, duelLine, duelResult, DUEL_XP, type Duel } from '../lib/friendsLogic';
import { Celebration } from '../components/Celebration';

const MEDAL = ['#E0A526', '#A7B1BF', '#C47A3E'];
import type { FriendsState } from '../lib/friendsApi';
import { loadCameraCounter } from '../lib/loadCamera';

type Saved = { improved: boolean; best: number; previous?: number | null; duelsWon?: number };

export default function RecordsBoard({ state, data, busy, onSave, onAdd, onDuel }: {
  state: FriendsState; data: any; busy: boolean; onAdd: () => void;
  onSave: (exercise: RecordExercise, value: number, source: 'camera') => Promise<Saved | null>;
  onDuel: (opponentId: string, exercise: RecordExercise) => Promise<boolean>;
}) {
  const [ex, setEx] = useState<RecordExercise>('pushup');
  const [attempt, setAttempt] = useState<null | 'ready' | 'camera'>(null);
  const [msg, setMsg] = useState('');
  const [range, setRange] = useState<'all' | 'week'>('all');
  const [duelWith, setDuelWith] = useState<{ id: string; name: string } | null>(null);
  const [party, setParty] = useState<{ title: string; body: string } | null>(null);
  const reps = useRef(0);
  const me = state.me!;
  const now = Date.now();
  const board = recordBoard(ex, { id: me.id, username: me.username, avatar: me.avatar }, state.friends, (range === 'week' ? state.weekly : state.records) ?? []);
  const allTime = range === 'all' ? board : recordBoard(ex, { id: me.id, username: me.username, avatar: me.avatar }, state.friends, state.records ?? []);
  const myBest = allTime.find((e) => e.you)!;
  const names: Record<string, string> = Object.fromEntries(state.friends.map((f) => [f.id, f.username]));
  // Duels to show: open ones, and finished ones from the last 2 days.
  const duels = (state.duels ?? []).filter((d: Duel) => duelResult(d, me.id, now) === 'open' || now - Date.parse(d.expiresAt) < 48 * 3_600_000).slice(0, 6);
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
    if (!r) return;
    setMsg(recordMessage(r, ex, beat));
    if (r.improved || (r.duelsWon ?? 0) > 0) setParty({
      title: (r.duelsWon ?? 0) > 0 ? 'Duel won!' : beat !== null && r.best > beat ? 'You\'re top!' : 'New record!',
      body: (r.duelsWon ?? 0) > 0 ? `${fmtRecord(value, ex)} beat the target. +${DUEL_XP} XP.` : `${fmtRecord(r.best, ex)}${r.previous ? `, up from ${r.previous}` : ''}.`,
    });
  };

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: space.md, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {RECORD_EXERCISES.map((e) => <Chip key={e.id} label={e.name} on={ex === e.id} onPress={() => { setEx(e.id); setMsg(''); }} />)}
      </ScrollView>

      <View style={{ marginBottom: space.md }}><Segmented options={[['all', 'All time'], ['week', 'This week']]} value={range} onChange={setRange} /></View>

      {duels.length > 0 && <View style={{ marginBottom: space.md }}>
        <Text style={[type.title, { marginBottom: 8 }]}>Duels</Text>
        {duels.map((d: Duel) => { const r = duelResult(d, me.id, now); const other = names[d.challenger === me.id ? d.opponent : d.challenger] ?? 'A friend';
          const yourTurn = r === 'open' && d.opponent === me.id;
          return (
            <View key={d.id} style={[s.duel, r === 'won' && { borderColor: colors.success }, r === 'lost' && { opacity: 0.7 }, yourTurn && { borderColor: colors.purple, borderWidth: 2 }]}>
              <Ionicons name={r === 'won' ? 'trophy' : r === 'lost' ? 'flag-outline' : 'flash'} size={18} color={r === 'won' ? colors.success : colors.purple} />
              <Text style={[type.label, { flex: 1 }]}>{duelLine(d, me.id, other, now)}</Text>
              {yourTurn && <Button size="sm" variant="primary" label="Go" onPress={() => { setEx(d.exercise); setMsg(''); setAttempt('ready'); }} />}
            </View>);
        })}
      </View>}

      <Card style={{ marginBottom: space.md, borderColor: colors.purple }}>
        <Text style={type.caption}>{beat === null ? (range === 'week' ? 'Nobody has a score this week yet. Be the first.' : 'Nobody has set a record yet. Be the first.') : mine.value > beat ? 'You are top. Can you go higher?' : `${fmtRecord(beat, ex)} to beat${range === 'week' ? ' this week' : ''}`}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
          <Text style={s.mine}>{mine.value}</Text><Text style={type.caption}>{timed ? `seconds, your best plank${range === 'week' ? ' this week' : ''}` : `your best ${exInfo.name.toLowerCase()}${range === 'week' ? ' this week' : ''}`}</Text>
        </View>
        <View style={{ marginTop: 12 }}><PrimaryButton label="Set a record" icon="videocam-outline" onPress={busy ? undefined : () => { setMsg(''); setAttempt('ready'); }} /></View>
      </Card>
      {msg ? <View style={{ marginBottom: space.md }}><Notice text={msg} tone="accent" icon="trophy-outline" /></View> : null}

      <View>{board.map((e) => (
        <Pressable key={e.userId} disabled={e.you} onPress={() => setDuelWith({ id: e.userId, name: e.username })} accessibilityRole={e.you ? undefined : 'button'} accessibilityHint={e.you ? undefined : 'Challenge to a duel'} style={[s.row, e.place !== null && e.place <= 3 && { borderColor: MEDAL[e.place - 1], borderWidth: 2 }, e.you && { backgroundColor: colors.purple + '10', borderColor: colors.purple, borderWidth: 2 }]} accessibilityLabel={`${e.you ? 'You' : e.username}: ${e.tried ? fmtRecord(e.value, ex) : 'not tried yet'}`}>
          <Text style={s.place}>{e.place ?? '–'}</Text>
          <Avatar value={e.avatar} name={e.username} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={type.body} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            <Text style={type.small}>{e.tried ? 'Counted by camera' : 'Not tried yet'}</Text>
          </View>
          <Text style={[s.value, !e.tried && { color: colors.textFaint }]}>{String(e.value).padStart(2, '0')}{timed ? <Text style={s.unit}>s</Text> : null}</Text>
          {!e.you && <Ionicons name="flash-outline" size={16} color={colors.purple} />}
        </Pressable>))}
      </View>
      {state.friends.length === 0 && <View style={{ marginTop: space.md }}><Button label="Add friends to compete" icon="person-add-outline" onPress={onAdd} /></View>}
      <Text style={[type.small, { marginTop: space.md }]}>{range === 'week' ? 'This week\'s best sets. A fresh board every Monday. ' : ''}Records are counted by the camera only, so everyone is compared fairly. Your best is shared with friends when you save it. Tap a friend to challenge them to a duel.</Text>

      {/* Duel a friend */}
      <Modal visible={!!duelWith} transparent animationType="fade" onRequestClose={() => setDuelWith(null)}>
        <Pressable style={s.scrim} onPress={() => setDuelWith(null)} />
        <SafeAreaView edges={['bottom']} style={s.sheet}><View style={{ padding: space.lg }}>
          <Text style={type.display}>Duel {duelWith?.name}</Text>
          {myBest.tried ? <>
            <Text style={[type.body, { marginTop: 8 }]}>{duelWith?.name} gets 24 hours to beat your {fmtRecord(myBest.value, ex)} with one camera-counted set. Whoever wins gets +{DUEL_XP} XP.</Text>
            <View style={{ marginTop: space.lg }}><PrimaryButton label="Send duel" icon="flash" onPress={busy || !duelWith ? undefined : async () => { const w = duelWith; setDuelWith(null); if (await onDuel(w.id, ex)) setMsg(`Duel sent. ${w.name} has 24 hours to beat your ${fmtRecord(myBest.value, ex)}.`); }} /></View>
          </> : <Text style={[type.body, { marginTop: 8 }]}>Set your own {exInfo.name.toLowerCase()} record first. Then you can challenge {duelWith?.name} to beat it.</Text>}
        </View></SafeAreaView>
      </Modal>

      <Celebration visible={!!party} title={party?.title ?? ''} body={party?.body ?? ''} personality={data.coach} onClose={() => setParty(null)} />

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
  // Every person gets their own outlined card; the top three get gold, silver and bronze outlines, you get purple.
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 8 },
  place: { width: 22, textAlign: 'center', fontFamily: font.semibold, fontSize: 15, color: colors.textDim },
  value: { fontFamily: font.display, fontSize: 24, color: colors.text, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  unit: { fontSize: 15, color: colors.textDim },
  duel: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 8 },
  scrim: { flex: 1, backgroundColor: 'rgba(10,10,20,0.45)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '80%' },
});
