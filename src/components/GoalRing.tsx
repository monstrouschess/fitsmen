// Weekly goal ring on Home: completed workouts this week against the days you chose in setup. No pressure when it is short.
import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors, font } from '../theme';
import { weeklyGoal } from '../lib/progress';

export { weeklyGoal };

export function GoalRing({ done, days, size = 64 }: { done: number; days: number; size?: number }) {
  const g = weeklyGoal(done, days);
  const stroke = 7, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`Weekly goal: ${g.done} of ${g.goal} workouts${g.met ? ', goal met' : ''}`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.tint} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={g.met ? colors.success : colors.purple} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - g.pct)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: font.display, fontSize: size * 0.3, color: colors.text, lineHeight: size * 0.34 }}>{Math.min(g.done, 99)}</Text>
        <Text style={{ fontFamily: font.medium, fontSize: size * 0.15, color: colors.textDim, lineHeight: size * 0.18 }}>of {g.goal}</Text>
      </View>
    </View>
  );
}
