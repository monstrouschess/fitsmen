import React, { useEffect, useReducer, useRef } from 'react';
import { useAwake } from '../lib/awake';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, Chip, PrimaryButton, Screen, Button, IconButton } from '../components/ui';
import { colors, space, type } from '../theme';
import { DURATIONS, PATTERNS, initial, patternOf, phaseAt, reduce, remainingMs, scaleAt, totalMs } from '../lib/breathing';

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export default function Breathing({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  useAwake(visible);
  const [s, dispatch] = useReducer(reduce, initial());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // The ticker only exists while a session is running. Pausing, stopping, finishing or closing always clears it.
  useEffect(() => {
    if (s.status !== 'running') return;
    timer.current = setInterval(() => dispatch({ t: 'tick', now: Date.now() }), 100);
    return () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  }, [s.status]);
  useEffect(() => { if (!visible) dispatch({ t: 'reset' }); }, [visible]);
  const p = patternOf(s.patternId); const ph = phaseAt(p, s.elapsedMs); const size = 120 + 130 * scaleAt(ph);
  const live = s.status === 'running' || s.status === 'paused';
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { dispatch({ t: 'stop', now: Date.now() }); onClose(); }}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.xl, flexGrow: 1 }}>
          <View style={s2.row}><Text style={type.display}>Breathe</Text><IconButton icon="close" label="Close" onPress={onClose} /></View>

          {s.status === 'idle' && (<View style={{ marginTop: space.md }}>
            <Text style={type.caption}>A few slow breaths. Breathe comfortably, never strain, and stop whenever you like.</Text>
            <Text style={[type.title, { marginTop: space.lg, marginBottom: 8 }]}>Pace</Text>
            {PATTERNS.map((x) => <Pressable key={x.id} onPress={() => dispatch({ t: 'pattern', id: x.id })} accessibilityRole="button" accessibilityState={{ selected: s.patternId === x.id }}><Card style={{ marginBottom: 8, borderColor: s.patternId === x.id ? colors.purple : colors.border }}><Text style={type.title}>{x.name}</Text><Text style={type.caption}>{x.blurb}</Text></Card></Pressable>)}
            <Text style={[type.title, { marginTop: space.md, marginBottom: 8 }]}>How long</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{DURATIONS.map((m) => <Chip key={m} label={`${m} min`} on={s.minutes === m} onPress={() => dispatch({ t: 'minutes', m })} />)}</View>
            <View style={{ marginTop: space.xl }}><PrimaryButton label="Begin" onPress={() => dispatch({ t: 'start', now: Date.now() })} /></View>
          </View>)}

          {live && (<View style={{ alignItems: 'center', marginTop: space.lg }}>
            <View style={{ height: 270, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${ph.phase === 'inhale' ? 'Breathe in' : 'Breathe out'}, ${ph.secondsLeft} seconds`}>
              <LinearGradient colors={['rgba(91,61,245,0.22)', 'rgba(91,61,245,0.07)']} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: 'rgba(91,61,245,0.35)' }} />
            </View>
            <Text style={[type.display, { marginTop: space.md }]}>{s.status === 'paused' ? 'Paused' : ph.phase === 'inhale' ? 'Breathe in' : 'Breathe out'}</Text>
            <Text style={[type.title, { color: colors.textDim, marginTop: 4 }]}>{s.status === 'paused' ? 'Take your time' : `${ph.secondsLeft}`}</Text>
            <Text style={[type.caption, { marginTop: space.md }]}>{mmss(remainingMs(s))} left · {p.name}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: space.xl }}>
              {s.status === 'running' ? <Button size="sm" label="Pause" onPress={() => dispatch({ t: 'pause', now: Date.now() })} /> : <Button size="sm" label="Resume" onPress={() => dispatch({ t: 'resume', now: Date.now() })} />}
              <Button size="sm" label="Finish now" onPress={() => dispatch({ t: 'stop', now: Date.now() })} />
            </View>
            <Text style={[type.caption, { marginTop: space.lg, textAlign: 'center' }]}>If you feel dizzy or uncomfortable, stop and breathe normally.</Text>
          </View>)}

          {(s.status === 'finished' || s.status === 'stopped') && (<View style={{ alignItems: 'center', marginTop: space.xl }}>
            <Text style={{ fontSize: 56 }}>🌿</Text>
            <Text style={[type.display, { marginTop: space.md, textAlign: 'center' }]}>{s.status === 'finished' ? 'Well done' : 'That is okay'}</Text>
            <Text style={[type.caption, { textAlign: 'center', marginVertical: space.md }]}>{s.status === 'finished' ? `You breathed slowly for ${s.minutes} minute${s.minutes === 1 ? '' : 's'}. Notice how you feel.` : `You stopped after ${mmss(s.elapsedMs)}. Even a few slow breaths count. Come back any time.`}</Text>
            <View style={{ width: '100%', gap: 10 }}><PrimaryButton label="Done" onPress={onClose} /><Button size="sm" label="Breathe again" onPress={() => dispatch({ t: 'reset' })} /></View>
          </View>)}
        </ScrollView>
      </SafeAreaView></Screen>
    </Modal>
  );
}
const s2 = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
