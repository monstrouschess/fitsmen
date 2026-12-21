// After a workout: a picture of the session (name, date, sets, minutes, XP, rank) to share to a story or group chat.
import React, { useRef, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Button, RankBadge } from './ui';
import { font, space, type, colors } from '../theme';
import { rankFor, rankNumber } from '../lib/progress';

export function ShareCard({ name, date, sets, minutes, xp, level, username }: { name: string; date: string; sets: number; minutes: number; xp: number; level: number; username: string }) {
  const ref = useRef<View>(null);
  const [note, setNote] = useState('');
  const share = async () => {
    setNote('');
    try {
      const { captureRef } = require('react-native-view-shot');
      const Sharing = require('expo-sharing');
      const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
      if (!(await Sharing.isAvailableAsync())) { setNote('Sharing is not available on this phone.'); return; }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your workout' });
    } catch { setNote('The picture could not be made on this phone.'); }
  };
  return (
    <View style={{ marginTop: space.lg }}>
      <View ref={ref} collapsable={false} style={s.card}>
        <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.55)', 'rgba(236,72,153,0.18)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Text style={s.brand}>FITSMEN</Text>
        <Text style={s.name} numberOfLines={2}>{name}</Text>
        <Text style={s.dim}>{date} · @{username}</Text>
        <View style={s.row}>
          <View><Text style={s.big}>{sets}</Text><Text style={s.dim}>sets</Text></View>
          <View><Text style={s.big}>{minutes}</Text><Text style={s.dim}>minutes</Text></View>
          <View><Text style={s.big}>+{xp}</Text><Text style={s.dim}>XP</Text></View>
        </View>
        <View style={s.rank}>
          <RankBadge level={level} size={40} />
          <View><Text style={s.rankName}>{rankFor(level)}</Text><Text style={s.dim}>Rank {rankNumber(level)} of 20</Text></View>
        </View>
      </View>
      <View style={{ marginTop: 10 }}><Button label="Share this card" icon="share-social-outline" onPress={share} /></View>
      {note ? <Text style={[type.small, { marginTop: 6, color: colors.danger }]}>{note}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#0E0E14', borderRadius: 24, padding: 22, overflow: 'hidden' },
  brand: { fontFamily: font.display, fontSize: 14, letterSpacing: 3, color: '#B58CFF' },
  name: { fontFamily: font.display, fontSize: 28, lineHeight: 33, letterSpacing: -0.6, color: '#FFFFFF', marginTop: 10 },
  dim: { fontFamily: font.medium, fontSize: 13, color: '#A2A3AD' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 22 },
  big: { fontFamily: font.display, fontSize: 34, color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  rank: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  rankName: { fontFamily: font.display, fontSize: 18, color: '#FFFFFF' },
});
