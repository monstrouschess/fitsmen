import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, Animated, StyleSheet, ScrollView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, PrimaryButton, Pill } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useReminders } from '../store/reminders';
import { capability } from '../lib/focusLock';
import { DAYS, fmt } from '../lib/plan';
import { pickMessage, remainingMs } from '../lib/reminderFlow';

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const LOCK_TEXT = { off: 'No apps are restricted. Distraction Lock is not in use for this snooze.', unavailable: 'No apps are restricted. App restriction is not available in this build, so this is only a countdown.',
  pending: 'Activating restrictions…', active: 'Your selected apps are restricted until the timer ends. Emergency calls and essential phone functions are never restricted.', failed: 'Restrictions could not be activated, so nothing is restricted. The countdown is still running.' } as const;

function Glow() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { const l = Animated.loop(Animated.sequence([Animated.timing(a, { toValue: 1, duration: 2600, useNativeDriver: true }), Animated.timing(a, { toValue: 0, duration: 2600, useNativeDriver: true })])); l.start(); return () => l.stop(); }, [a]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]}>
    <LinearGradient colors={['rgba(91,61,245,0.14)', 'rgba(91,61,245,0.04)', 'transparent']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.7 }} style={StyleSheet.absoluteFill} /></Animated.View>;
}
const Ghost = ({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.ghost, danger && { borderColor: colors.warning + '88' }]}><Text style={[type.title, { fontSize: 16 }]}>{label}</Text></Pressable>
);

export default function ReminderOverlay() {
  const { data } = useStore();
  const { flow, act, startWorkout, confirmSnooze, lockWanted } = useReminders();
  const o = flow.overlay;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (o?.screen !== 'snoozing') return; const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, [o?.screen]);
  if (!o) return null;
  const title = data.programme?.days[o.dayIndex]?.title ?? 'Your workout';
  const time = data.reminders[o.dayIndex];
  const cap = capability();
  const wanted = lockWanted();
  const close = () => (o.screen === 'confirm' ? act({ t: 'cancelConfirm' }) : o.screen === 'snoozing' ? act({ t: 'cancelAll' }) : act({ t: 'dismiss' }));

  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}><Glow />
        <SafeAreaView style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={s.body}>
            {o.preview && <Pill label="Preview only. Nothing was scheduled." tone="warning" />}

            {o.screen === 'reminder' && (<View style={s.center}>
              <Ionicons name="alarm" size={64} color={colors.text} />
              <Text style={[type.caption, { marginTop: space.lg }]}>{DAYS[o.dayIndex]}{time ? ` · ${fmt(time)}` : ''}</Text>
              <Text style={[type.display, { fontSize: 40, lineHeight: 48, paddingBottom: 4, textAlign: 'center', marginVertical: 8 }]}>{pickMessage(Date.now(), o.dayIndex)}</Text>
              <Text style={[type.title, { color: colors.textDim, textAlign: 'center' }]}>{title}</Text>
              <View style={s.actions}>
                <PrimaryButton label="Start Workout" onPress={startWorkout} />
                <Ghost label="Snooze 5 Minutes" onPress={() => act({ t: 'askSnooze', minutes: 5 })} />
                <Ghost label="Snooze 10 Minutes" onPress={() => act({ t: 'askSnooze', minutes: 10 })} />
              </View>
              <Pressable onPress={close} accessibilityRole="button" style={{ marginTop: space.lg }}><Text style={type.caption}>Not now</Text></Pressable>
            </View>)}

            {o.screen === 'confirm' && (<View style={s.center}>
              <Text style={[type.display, { textAlign: 'center' }]}>Snooze {o.minutes} minutes?</Text>
              <Card style={{ marginTop: space.lg, width: '100%' }}>
                <Text style={type.body}>You're choosing to delay your workout. Distraction Lock can temporarily restrict the apps you've selected until your reminder returns.</Text>
              </Card>
              {wanted && cap.available && <Card style={s.card}><Text style={type.body}>Selected apps: {data.focus.apps.filter((a) => a.on).map((a) => a.name).join(', ')}. They stay restricted for {o.minutes} minutes. You can release them at any time, and emergency calls are never restricted.</Text></Card>}
              {wanted && !cap.available && <Card style={{ ...s.card, borderColor: colors.warning + '88' }}><Text style={type.body}>{cap.headline}. Nothing will be restricted. Confirming only starts the {o.minutes}-minute countdown.</Text><Text style={[type.caption, { marginTop: 6 }]}>{cap.detail}</Text></Card>}
              {!wanted && <Card style={s.card}><Text style={type.body}>Distraction Lock is off, so no apps will be restricted. You can turn it on in Profile.</Text></Card>}
              <View style={s.actions}>
                <PrimaryButton label={wanted && cap.available ? 'Confirm & Activate' : 'Start snooze'} onPress={confirmSnooze} />
                <Ghost label="Cancel" onPress={() => act({ t: 'cancelConfirm' })} />
              </View>
            </View>)}

            {o.screen === 'snoozing' && flow.snooze && (<View style={s.center}>
              <Text style={type.caption}>Reminder returns in</Text>
              <Text style={{ fontSize: 84, fontWeight: '700', color: colors.text, marginVertical: 8 }}>{mmss(remainingMs(flow.snooze, now))}</Text>
              <Card style={{ width: '100%' }}><Text style={type.body}>{LOCK_TEXT[flow.snooze.lock]}</Text></Card>
              <View style={s.actions}>
                <PrimaryButton label="Start workout now" onPress={startWorkout} />
                <Ghost label={flow.snooze.lock === 'active' ? 'Release lock and end snooze' : 'End snooze now'} onPress={() => act({ t: 'endSnooze' })} danger={flow.snooze.lock === 'active'} />
                <Ghost label="Cancel and close" onPress={() => act({ t: 'cancelAll' })} />
              </View>
            </View>)}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  body: { flexGrow: 1, padding: space.lg, justifyContent: 'center' },
  center: { alignItems: 'center' },
  actions: { width: '100%', gap: 12, marginTop: space.xl },
  card: { marginTop: 10, width: '100%' },
  ghost: { alignItems: 'center', paddingVertical: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
