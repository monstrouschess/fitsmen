import React from 'react';
import { View, Text, StyleSheet, ViewStyle, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius, space, type } from '../theme';

/** Page background: black fading into a soft purple glow at the top. */
export function Screen({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={['rgba(76,29,149,0.85)', 'rgba(20,10,40,0.5)', 'transparent']}
        style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.45 }} />
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Pill({ label, tone = 'purple' }: { label: string; tone?: 'purple' | 'success' | 'warning' }) {
  const c = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.purple;
  return (
    <View style={[s.pill, { borderColor: c + '66', backgroundColor: c + '22' }]}>
      <Text style={{ color: c, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function PrimaryButton({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <LinearGradient colors={[colors.purple, colors.purpleDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
        <Text style={[type.title, { fontSize: 16 }]}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function Heading({ title, action }: { title: string; action?: string }) {
  return (
    <View style={s.row}>
      <Text style={type.title}>{title}</Text>
      {action ? <Text style={{ color: colors.purple, fontSize: 13 }}>{action}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: 'rgba(255,255,255,0.04)', borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, padding: space.md },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  btn: { borderRadius: radius.pill, paddingVertical: 16, alignItems: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
});

import { TextInput, TextInputProps } from 'react-native';
export function Field(p: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[type.caption, { marginBottom: 6 }]}>{p.label}</Text>
      <TextInput placeholderTextColor={colors.textDim} accessibilityLabel={p.label} {...p}
        style={{ color: colors.text, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16 }} />
    </View>
  );
}
export function Chip({ label, on, onPress, disabled }: { label: string; on?: boolean; onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: !!on, disabled }}
      style={{ paddingHorizontal: 16, paddingVertical: 11, borderRadius: radius.pill, borderWidth: 1, opacity: disabled ? 0.35 : 1,
        borderColor: on ? colors.purple : colors.border, backgroundColor: on ? colors.purpleSoft : 'rgba(255,255,255,0.05)' }}>
      <Text style={{ color: on ? colors.text : colors.textDim, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
