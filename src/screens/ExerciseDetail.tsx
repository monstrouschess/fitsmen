import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Chip, Pill, Screen, Button, SubHeader } from '../components/ui';
import DemoVideo from '../components/DemoVideo';
import { colors, space, type } from '../theme';
import { CATEGORY_LABEL, SAFETY_NOTE } from '../data/library';
import { exercises } from '../data/exercises';
import { getExercise } from '../lib/library';
import { isCameraExercise } from '../lib/repCounter';

const H = ({ t }: { t: string }) => <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>{t}</Text>;

export default function ExerciseDetail({ id, onBack, backLabel = 'Back', closeFor }: { id: string; onBack: () => void; backLabel?: string; closeFor?: string }) {
  const info = getExercise(id);
  if (!info) return (
    <Screen><SafeAreaView style={{ flex: 1, paddingHorizontal: 20, paddingTop: space.md }}><SubHeader onBack={onBack} backLabel={backLabel} /><Text style={[type.body, { marginTop: space.lg }]}>{id.startsWith('custom:') ? 'This is your own exercise, so there is no built-in guide or video. Count it by hand, or use the hold timer for timed ones.' : 'That exercise could not be found.'}</Text></SafeAreaView></Screen>
  );
  const def = exercises.find((e) => e.id === id);
  const counted = def?.seconds !== undefined ? def.sides ? `Timed hold, once per ${def.sides}` : 'Timed hold, counted with the timer' : isCameraExercise(id) ? 'Counted by hand or with camera counting' : 'Counted by hand';
  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl }}>
        <SubHeader onBack={onBack} backLabel={backLabel} title={info.name} />
        {closeFor && <Text style={[type.caption, { marginTop: 4 }]}>There is no exact guide for "{closeFor}" yet. This is the closest move.</Text>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
          <Pill label={CATEGORY_LABEL[info.category]} /><Pill label={info.equipment.length ? info.equipment.join(', ') : 'No equipment'} tone="neutral" />
        </View>
        <DemoVideo id={info.id} note={info.videoNote} />
        <Text style={[type.body, { marginTop: space.md }]}>{info.description}</Text>
        <Text style={[type.caption, { marginTop: 6 }]}>{counted}</Text>

        <H t="Equipment" />
        <Card><Text style={type.body}>{info.equipment.length ? `Needed: ${info.equipment.join(', ')}` : 'None needed. Your body weight is enough.'}</Text>
          {info.optionalEquipment?.length ? <Text style={[type.caption, { marginTop: 4 }]}>Optional: {info.optionalEquipment.join(', ')}</Text> : null}</Card>

        <H t="How to do it" />
        {info.steps.map((st, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, marginBottom: 10 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontWeight: '700' }}>{i + 1}</Text></View>
            <Text style={[type.body, { flex: 1 }]}>{st}</Text>
          </View>))}

        <H t="Muscles involved" />
        <Card>
          <Text style={{ color: colors.purple, fontWeight: '600' }}>Main muscles</Text>
          {info.muscles.primary.map((m) => <Text key={m} style={[type.body, { marginTop: 4 }]}>• {m}</Text>)}
          {info.muscles.secondary.length ? <Text style={{ color: colors.purple, fontWeight: '600', marginTop: 12 }}>Also working</Text> : null}
          {info.muscles.secondary.map((m) => <Text key={m} style={[type.body, { marginTop: 4 }]}>• {m}</Text>)}
        </Card>

        <H t="Common mistakes" />
        {info.mistakes.map((m) => <Text key={m} style={[type.body, { marginBottom: 6 }]}>• {m}</Text>)}
        <H t="Technique tips" />
        {info.tips.map((m) => <Text key={m} style={[type.body, { marginBottom: 6 }]}>• {m}</Text>)}

        <Card style={{ marginTop: space.lg, borderColor: colors.warning + '66' }}><Text style={type.caption}>{SAFETY_NOTE}</Text></Card>
      </ScrollView>
    </SafeAreaView></Screen>
  );
}
