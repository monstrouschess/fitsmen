// Rest-day mobility: a gentle 8-minute guided stretch. Optional, no XP, no pressure; stop anything that hurts.
import React, { useEffect, useRef, useState } from 'react';
import { useAwake } from '../lib/awake';
import { Modal, Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, PrimaryButton } from './ui';
import { useTapGuard } from '../lib/tapGuard';
import { colors, font, space, type } from '../theme';

export const MOBILITY = [
  { name: 'Cat-cow', secs: 60, how: 'On hands and knees, slowly round your back up, then let your chest sink. Breathe with each move.' },
  { name: 'Hip flexor stretch, left', secs: 45, how: 'Kneel on your left knee, right foot forward. Tuck your hips and lean forward gently.' },
  { name: 'Hip flexor stretch, right', secs: 45, how: 'Swap sides: kneel on your right knee, left foot forward.' },
  { name: 'Hamstring fold', secs: 60, how: 'Stand, soften your knees and fold forward. Let your arms hang. No bouncing.' },
  { name: 'Thoracic twist, left', secs: 45, how: 'Lie on your right side, knees bent. Open your left arm across to the floor behind you.' },
  { name: 'Thoracic twist, right', secs: 45, how: 'Swap sides and open your right arm behind you.' },
  { name: 'Child’s pose', secs: 60, how: 'Knees wide, sit back on your heels and stretch your arms forward. Breathe slowly.' },
  { name: 'Slow breathing', secs: 60, how: 'Lie on your back. Breathe in for 4, out for 6.' },
] as const;
export const MOBILITY_MINUTES = Math.round(MOBILITY.reduce((a, m) => a + m.secs, 0) / 60);

/** A short warm-up before a workout: about 3 minutes, gentle, skippable. */
export const WARMUP = [
  { name: 'March on the spot', secs: 40, how: 'Lift your knees to a comfortable height and swing your arms. Breathe easily.' },
  { name: 'Arm circles', secs: 30, how: 'Arms out to the sides. Make small circles, then bigger ones. Switch direction halfway.' },
  { name: 'Hip circles', secs: 30, how: 'Hands on hips, feet apart. Draw slow circles with your hips, both ways.' },
  { name: 'Slow squats', secs: 30, how: 'Squat halfway down and up, slowly. Only as low as feels easy.' },
  { name: 'Leg swings', secs: 30, how: 'Hold a wall. Swing one leg forward and back, gently, then swap legs at 15 seconds.' },
  { name: 'Shoulder rolls', secs: 20, how: 'Roll your shoulders up, back and down. Relax your neck.' },
] as const;
export const WARMUP_MINUTES = Math.round(WARMUP.reduce((a, m) => a + m.secs, 0) / 60);
type Move = { readonly name: string; readonly secs: number; readonly how: string };
type GuideText = { doneTitle: string; doneText: string; doneLabel: string; skipLabel?: string };
const MOBILITY_TEXT: GuideText = { doneTitle: 'Nice and loose', doneText: "That's your rest-day mobility done. Your body recovers best when you rest like this.", doneLabel: 'Close' };
export const WARMUP_TEXT: GuideText = { doneTitle: 'Warmed up', doneText: 'Your muscles and joints are ready. Time for the workout.', doneLabel: 'Start workout', skipLabel: 'Skip warm-up' };

export function Mobility({ visible, onClose, onDone, moves = MOBILITY, text = MOBILITY_TEXT }: { visible: boolean; onClose: () => void; onDone?: () => void; moves?: readonly Move[]; text?: GuideText }) {
  useAwake(visible);
  const MOBILITY = moves;
  const done = onDone ?? onClose;
  const [i, setI] = useState(0);
  const [left, setLeft] = useState<number>(MOBILITY[0].secs);
  const [paused, setPaused] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const finished = i >= MOBILITY.length;
  const doneTap = useTapGuard(finished, 1000);   // Pause turns into the done button in the same spot
  useEffect(() => { if (visible) { setI(0); setLeft(MOBILITY[0].secs); setPaused(false); } }, [visible]);
  useEffect(() => {
    if (!visible || paused || finished) return;
    timer.current = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [visible, paused, i, finished]);
  useEffect(() => { if (left <= 0 && !finished) next(); }, [left]);
  const next = () => { const n = i + 1; setI(n); if (n < MOBILITY.length) setLeft(MOBILITY[n].secs); };
  const m = MOBILITY[Math.min(i, MOBILITY.length - 1)];
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Text style={[type.label, { color: colors.textDim }]}>{finished ? 'Done' : `Move ${i + 1} of ${MOBILITY.length}`}</Text>
        <View style={s.bar}><View style={[s.fill, { width: `${(Math.min(i, MOBILITY.length) / MOBILITY.length) * 100}%` }]} /></View>
        {finished ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={type.hero}>{text.doneTitle}</Text>
            <Text style={[type.body, { marginTop: 8, color: colors.textDim }]}>{text.doneText}</Text>
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={type.display}>{m.name}</Text>
            <Text style={[type.body, { marginTop: 10 }]}>{m.how}</Text>
            <Text style={s.clock} accessibilityLiveRegion="polite">{left}</Text>
            <Text style={[type.caption, { textAlign: 'center' }]}>seconds · stop if anything hurts</Text>
          </View>
        )}
        <View style={{ gap: 10 }}>
          {finished ? <PrimaryButton label={text.doneLabel} onPress={doneTap.guard(done)} /> : <>
            <PrimaryButton label={paused ? 'Resume' : 'Pause'} onPress={() => setPaused(!paused)} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button label="Skip move" onPress={next} /></View>
              <View style={{ flex: 1 }}><Button label={text.skipLabel ?? 'Stop'} onPress={text.skipLabel ? done : onClose} /></View>
            </View>
          </>}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginTop: 10, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.purple },
  clock: { fontFamily: font.display, fontSize: 96, lineHeight: 104, color: colors.text, textAlign: 'center', marginTop: space.xl, fontVariant: ['tabular-nums'] },
});
