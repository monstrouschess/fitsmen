// Home: "You did every session this week" with a slightly harder plan to approve.
import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, PrimaryButton } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { levelUpChanges, levelUpDue, levelUpPlan } from '../lib/levelUp';
import { dateStr, weekStart } from '../lib/progress';
import { userApproval } from '../lib/programmeGuard';
import { itemName } from '../lib/programmeItems';

export function LevelUpCard() {
  const { data, set, activateProgramme } = useStore();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  if (done) return <Card style={{ borderColor: colors.success }}><Text style={type.body}>{done}</Text></Card>;
  if (!data.programme || !levelUpDue(data, Date.now())) return null;
  const next = levelUpPlan(data.programme);
  const lines = levelUpChanges(data.programme, next, (id) => itemName({ id } as any));
  const later = () => set({ levelUpWeek: weekStart(dateStr(Date.now())) });
  return (
    <>
      <Card style={{ borderColor: colors.purple, borderWidth: 2 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="trending-up" size={22} color={colors.purple} />
          <Text style={[type.title, { flex: 1 }]}>You did every session this week</Text>
        </View>
        <Text style={[type.caption, { marginTop: 6 }]}>Ready for a slightly harder week? About 10% more reps and hold time. You see every change first.</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <PrimaryButton label="See the harder plan" onPress={() => setOpen(true)} />
        </View>
        <View style={{ alignItems: 'flex-start', marginTop: 4 }}><Button label="Not this week" size="sm" variant="ghost" onPress={later} /></View>
      </Card>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <ScrollView contentContainerStyle={{ padding: 24 }}>
            <Text style={type.display}>Next week, a bit harder</Text>
            <Text style={[type.caption, { marginTop: 6, marginBottom: space.md }]}>Same days, same exercises, same rest days. Stop any set that hurts.</Text>
            <Card>{lines.length ? lines.map((l) => <Text key={l} style={[type.body, { marginVertical: 3 }]}>{l}</Text>) : <Text style={type.body}>Nothing to change.</Text>}</Card>
            <View style={{ marginTop: space.lg, gap: 10 }}>
              <PrimaryButton label="Use the harder plan" onPress={() => { const r = activateProgramme({ ...next, source: data.programme!.source }, userApproval(true)); setOpen(false); later(); setDone(r.ok ? 'Done. Your plan is a little harder from now on. You can change it any time in Profile.' : 'The plan could not be changed.'); }} />
              <Button label="Keep my current plan" onPress={() => { setOpen(false); later(); }} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}
