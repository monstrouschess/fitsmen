import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Card, Pill } from '../components/ui';
import { colors, type } from '../theme';
import { DAYS, fmt, restDays } from '../lib/plan';

/** One reminder time per workout day. Rest days have none. Times move in 15-minute steps. */
export default function Reminders({ days, pref, value, onChange }: { days: number; pref: number[]; value: (string | null)[]; onChange: (v: (string | null)[]) => void }) {
  const rest = restDays(days, pref);
  const shift = (i: number, delta: number) => {
    const [h, m] = (value[i] ?? '17:00').split(':').map(Number);
    const total = (h * 60 + m + delta + 1440) % 1440;
    const next = [...value]; next[i] = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; onChange(next);
  };
  return (
    <View>
      {DAYS.map((d, i) => rest.includes(i) ? (
        <Card key={d} style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', opacity: 0.6 }}>
          <Text style={type.body}>{d}</Text><Pill label="Rest day" />
        </Card>
      ) : (
        <Card key={d} style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={type.body}>{d}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable onPress={() => shift(i, -15)} accessibilityLabel={`${d} 15 minutes earlier`} hitSlop={8}><Text style={{ color: colors.purple, fontSize: 26 }}>−</Text></Pressable>
            <Text style={[type.title, { minWidth: 82, textAlign: 'center' }]}>{fmt(value[i] ?? '17:00')}</Text>
            <Pressable onPress={() => shift(i, 15)} accessibilityLabel={`${d} 15 minutes later`} hitSlop={8}><Text style={{ color: colors.purple, fontSize: 26 }}>+</Text></Pressable>
          </View>
        </Card>
      ))}
    </View>
  );
}
