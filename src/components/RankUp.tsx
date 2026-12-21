// Full-screen moment the first time Home sees a new rank (Dog → Alley Cat and so on). Shown once per rank.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { RankBadge } from './ui';
import { Celebration } from './Celebration';
import { useStore } from '../store';
import { levelInfo, rankFor, rankNumber, xpTotal } from '../lib/progress';
import { tierFor } from '../lib/ranks';
import { colors, font } from '../theme';

/** The rank to celebrate, or null. A brand-new account (no seenRank yet) just records its rank without a party. */
export function rankToCelebrate(rankNow: number, seen: number | undefined): number | null {
  if (seen === undefined) return null;
  return rankNow > seen ? rankNow : null;
}

export function RankUp() {
  const { data, set } = useStore();
  const level = levelInfo(xpTotal(data)).level;
  const rank = rankNumber(level);
  const [show, setShow] = useState<number | null>(null);
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (data.seenRank === undefined) { set({ seenRank: rank }); return; }
    const r = rankToCelebrate(rank, data.seenRank);
    if (r !== null) { setShow(r); set({ seenRank: r }); }
  }, [rank]);
  useEffect(() => { if (show !== null) { spin.setValue(0); Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start(); } }, [show]);
  if (show === null) return null;
  return (
    <Celebration visible title={`You're a ${rankFor(level)} now`} body={`Rank ${rank} of 20, ${tierFor(level).tier} tier. Every workout and habit got you here.`}
      personality={data.coach} onClose={() => setShow(null)}
      badge={<Animated.View style={{ marginTop: 14, transform: [{ scale: spin.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['-180deg', '0deg'] }) }] }}>
        <View style={{ alignItems: 'center' }}><RankBadge level={level} size={84} /><Text style={{ fontFamily: font.semibold, fontSize: 13, color: colors.purple, marginTop: 6 }}>New rank</Text></View>
      </Animated.View>} />
  );
}
