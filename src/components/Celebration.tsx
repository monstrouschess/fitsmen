// Full-screen moment for a new record or a new rank: falling confetti, the coach cheering, one line and one button.
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, Modal, Text, View, StyleSheet } from 'react-native';
import { PrimaryButton } from './ui';
import CoachAvatar from './CoachAvatar';
import { colors, font, space, type } from '../theme';

const COLORS = ['#5B3DF5', '#F2B93B', '#EC4899', '#10B981', '#3B82F6', '#F97316'];

export function Celebration({ visible, title, body, personality = 0, onClose, badge }: { visible: boolean; title: string; body: string; personality?: number; onClose: () => void; badge?: React.ReactNode }) {
  const { width, height } = Dimensions.get('window');
  const pieces = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ x: Math.random() * width, delay: Math.random() * 600, size: 6 + Math.random() * 8, color: COLORS[i % COLORS.length], spin: Math.random() > 0.5 ? 1 : -1, drift: (Math.random() - 0.5) * 80 })), [visible]);
  const fall = useRef(pieces.map(() => new Animated.Value(0))).current;
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
    const anims = fall.map((v, i) => { v.setValue(0); return Animated.timing(v, { toValue: 1, duration: 2200 + Math.random() * 900, delay: pieces[i]?.delay ?? 0, easing: Easing.in(Easing.quad), useNativeDriver: true }); });
    Animated.parallel(anims).start();
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.scrim}>
        {pieces.map((p, i) => (
          <Animated.View key={i} pointerEvents="none" style={{ position: 'absolute', top: -20, left: p.x, width: p.size, height: p.size * 1.6, borderRadius: 2, backgroundColor: p.color,
            transform: [{ translateY: fall[i].interpolate({ inputRange: [0, 1], outputRange: [0, height + 40] }) }, { translateX: fall[i].interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: fall[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin * 540}deg`] }) }] }} />
        ))}
        <Animated.View style={[s.card, { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }], opacity: pop }]}>
          <CoachAvatar size={96} personality={personality} cheer />
          {badge}
          <Text style={s.title} accessibilityRole="header">{title}</Text>
          <Text style={[type.body, { textAlign: 'center', marginTop: 6, color: colors.textDim }]}>{body}</Text>
          <View style={{ alignSelf: 'stretch', marginTop: space.lg }}><PrimaryButton label="Nice" onPress={onClose} /></View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(10,10,20,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: colors.surface, borderRadius: 28, padding: space.lg, alignItems: 'center', alignSelf: 'stretch' },
  title: { fontFamily: font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.8, color: colors.text, textAlign: 'center', marginTop: space.md },
});
