import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Pill, Screen, Button, IconButton } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { ExerciseRecord, byCategory, categoryName, exerciseRecords, fmtValue } from '../lib/records';

const nice = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const Src = ({ s }: { s: 'camera' | 'manual' }) => <Pill label={s === 'camera' ? 'Camera-counted' : 'Counted by hand'} tone={s === 'camera' ? 'purple' : 'success'} />;

export default function PRZone({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data } = useStore(); const all = exerciseRecords(data.workouts);
  const [open, setOpen] = useState<string | null>(null);
  const rec = all.find((r) => r.id === open);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (rec ? setOpen(null) : onClose())}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl }}>
          {rec ? <Detail r={rec} back={() => setOpen(null)} /> : (<View>
            <View style={s.row}><Text style={type.display}>Personal records</Text><IconButton icon="close" label="Close" onPress={onClose} /></View>
            <Text style={[type.caption, { marginVertical: 8 }]}>Your best single set for each exercise, taken only from workouts you actually saved. Nothing here is estimated or made up.</Text>
            {all.length === 0 && <Card><Text style={type.title}>No records yet</Text><Text style={[type.caption, { marginTop: 6 }]}>Finish a workout and your best sets will show up here. The first time you do an exercise sets your starting point. A personal record means beating it later.</Text></Card>}
            {byCategory(all).map((g) => (<View key={g.category} style={{ marginTop: space.md }}>
              <Text style={[type.title, { marginBottom: 8 }]}>{categoryName(g.category)}</Text>
              {g.items.map((r) => (
                <Pressable key={r.id} onPress={() => setOpen(r.id)} accessibilityRole="button" accessibilityLabel={`${r.name}, best ${fmtValue(r.best.value, r.unit)}`}>
                  <Card style={{ marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1 }}><Text style={type.title}>{r.name}</Text><Text style={type.caption}>{nice(r.best.date)} · {r.recordCount === 0 ? 'first recorded' : `${r.recordCount} record${r.recordCount === 1 ? '' : 's'} set`}</Text></View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}><Text style={type.title}>{fmtValue(r.best.value, r.unit)}</Text><Src s={r.best.source} /></View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
                  </Card></Pressable>))}
            </View>))}
            <Text style={[type.caption, { marginTop: space.lg }]}>Camera counting is an estimate. Records stay honest: camera-counted and hand-counted results are labelled separately. There is no pressure to beat anything. Rest and recovery matter too.</Text>
          </View>)}
        </ScrollView>
      </SafeAreaView></Screen>
    </Modal>
  );
}
function Detail({ r, back }: { r: ExerciseRecord; back: () => void }) {
  const hist = [...r.history].reverse();
  return (
    <View>
      <View style={{ alignItems: 'flex-start' }}><Button size="sm" label="Back to records" onPress={back} /></View>
      <Text style={[type.display, { marginTop: space.md }]}>{r.name}</Text>
      <Card style={{ marginTop: space.md }}>
        <Text style={type.caption}>Best set</Text><Text style={[type.display, { marginTop: 2 }]}>{fmtValue(r.best.value, r.unit)}</Text>
        <Text style={[type.caption, { marginVertical: 6 }]}>{nice(r.best.date)} · {r.best.workoutName}</Text><Src s={r.best.source} />
      </Card>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        {[[r.sets, 'Sets logged'], [r.cameraSets, 'By camera'], [r.manualSets, 'By hand']].map(([n, l]) => <Card key={l as string} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6 }}><Text style={type.title}>{n}</Text><Text style={type.caption}>{l}</Text></Card>)}
      </View>
      <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>How your best has changed</Text>
      {hist.map((p, i) => (
        <Card key={p.workoutId + p.value} style={{ marginBottom: 8, borderColor: p.isRecord ? colors.purple + '88' : colors.border }}>
          <View style={s.row}><Text style={type.title}>{fmtValue(p.value, r.unit)}</Text><Pill label={p.isRecord ? 'Personal record' : 'First recorded'} tone={p.isRecord ? 'success' : 'purple'} /></View>
          <Text style={[type.caption, { marginTop: 4 }]}>{nice(p.date)} · {p.workoutName}{p.isRecord && p.previous !== undefined ? ` · up from ${fmtValue(p.previous, r.unit)}` : ''}</Text>
          <View style={{ marginTop: 6, alignItems: 'flex-start' }}><Src s={p.source} /></View>
        </Card>))}
      {r.history.length === 1 && <Text style={type.caption}>This is your starting point. It is not a record yet, because there is nothing earlier to beat.</Text>}
    </View>
  );
}
const s = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
