// The full rank ladder: all 21 ranks from Dog to GOAT in their tiers, where you are, what each rank unlocks,
// and how XP is earned. Ranks only go up: XP is never taken away.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { RankBadge, RankCard, XpBar } from './ui';
import { LADDER, MAX_RANK } from '../lib/progress';
import { standing, TIERS, tierForRank, xpForLevel, RANK_MOTTO, rankPerks, XP_WAYS } from '../lib/ranks';
import { font, game, radius, space } from '../theme';

export function RankLadder({ xp, visible, onClose }: { xp: number; visible: boolean; onClose: () => void }) {
  const s = standing(xp); const t = s.tier;
  const scroll = useRef<ScrollView>(null);
  const rowY = useRef<Record<number, number>>({});
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    pop.setValue(0);
    Animated.timing(pop, { toValue: 1, duration: 650, easing: Easing.out(Easing.back(1.5)), useNativeDriver: true }).start();
    const id = setTimeout(() => { const y = rowY.current[s.rankNo]; if (y !== undefined && s.rankNo >= 3) scroll.current?.scrollTo({ y: Math.max(0, y - 220), animated: true }); }, 450);
    return () => clearTimeout(id);
  }, [visible]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: game.bg }}>
        <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
          <View style={st.top}>
            <Text style={st.topTitle}>Ranks</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close ranks"><Ionicons name="close" size={26} color={game.text} /></Pressable>
          </View>
          <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: space.xl }}>
            {/* You */}
            <View style={st.hero}>
              <LinearGradient pointerEvents="none" colors={[t.colors[1] + '55', t.colors[0] + '18', 'transparent']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
              <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}><RankBadge level={s.level} size={108} /></Animated.View>
              <Text style={[st.tier, { color: t.ink }]}>{t.tier} tier</Text>
              <Text style={st.rank}>{s.rank}</Text>
              <Text style={st.motto}>{RANK_MOTTO[s.rankNo]}</Text>
              <View style={{ alignSelf: 'stretch', marginTop: 16 }}><XpBar value={s.pct} level={s.level} height={10} /></View>
              <Text style={st.toGo}>{s.nextRank ? `${s.nextRank.xpToGo.toLocaleString()} XP to ${s.nextRank.rank}` : 'Top rank. Legendary.'}</Text>
              {s.nextTier && <Text style={st.toGoSmall}>{s.nextTier.xpToGo.toLocaleString()} XP to {s.nextTier.tier} tier</Text>}
            </View>

            {/* How to earn XP */}
            <Text style={st.h}>How to earn XP</Text>
            <View style={st.box}>
              {XP_WAYS.map(([icon, what, xpText]) => (
                <View key={what} style={st.wayRow}>
                  <View style={st.wayIcon}><Ionicons name={icon as any} size={17} color="#FFFFFF" /></View>
                  <Text style={st.wayText}>{what}</Text>
                  <Text style={st.wayXp}>{xpText.split(' (')[0]}</Text>
                </View>
              ))}
              <Text style={st.note}>Habits and routines give up to 30 XP a day. XP is never taken away, so rest days never cost you a rank.</Text>
            </View>

            {/* The road */}
            <Text style={st.h}>The road to GOAT</Text>
            {LADDER.map((name, rankNo) => {
              const tier = tierForRank(rankNo);
              const reached = rankNo <= s.rankNo; const current = rankNo === s.rankNo;
              const startsTier = TIERS.find((x) => x.fromRank === rankNo);
              const perks = rankPerks(rankNo);
              return (
                <View key={name} onLayout={(e) => { rowY.current[rankNo] = e.nativeEvent.layout.y; }}>
                  {startsTier && <View style={st.tierBand}>
                    <LinearGradient colors={tier.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.tierLine} />
                    <Text style={[st.tierName, { color: tier.ink }]}>{tier.tier}</Text>
                    <LinearGradient colors={[tier.colors[1], tier.colors[0]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.tierLine} />
                  </View>}
                  <View style={[st.row, current && { borderColor: tier.colors[1], backgroundColor: tier.colors[0] + '22' }]}>
                    <View style={st.rail}>
                      <View style={[st.railLine, { backgroundColor: reached ? tier.colors[1] : game.line }, rankNo === 0 && { opacity: 0 }]} />
                      <RankBadge level={rankNo + 1} size={50} locked={!reached} />
                      <View style={[st.railLine, { backgroundColor: rankNo < s.rankNo ? tierForRank(rankNo + 1).colors[1] : game.line }, rankNo === MAX_RANK && { opacity: 0 }]} />
                    </View>
                    <View style={{ flex: 1, paddingVertical: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={[st.rowName, !reached && { color: game.dim }]}>{name}</Text>
                        {current && <View style={[st.you, { backgroundColor: tier.colors[1] }]}><Text style={[st.youText, { color: tier.onTier }]}>YOU</Text></View>}
                      </View>
                      <Text style={st.rowSub}>{reached ? (current ? RANK_MOTTO[rankNo] : 'Reached') : `At ${xpForLevel(rankNo + 1).toLocaleString()} XP`}</Text>
                      {perks.map((p) => <Text key={p} style={[st.perk, { color: reached ? tier.ink : game.dim }]}>{reached ? '✓ ' : '🔒 '}{p}</Text>)}
                    </View>
                  </View>
                </View>
              );
            })}
            <Text style={[st.note, { marginTop: space.md }]}>Ranks are just for fun. They never change what the app lets you do, and nobody can see yours unless you share it with friends.</Text>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  topTitle: { fontFamily: font.display, fontSize: 22, color: game.text },
  hero: { alignItems: 'center', borderRadius: radius.lg, padding: 20, paddingTop: 28, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)' },
  tier: { fontFamily: font.semibold, fontSize: 14, marginTop: 14 },
  rank: { fontFamily: font.display, fontSize: 34, lineHeight: 40, color: game.text, letterSpacing: -0.8 },
  motto: { fontFamily: font.regular, fontSize: 14.5, color: game.dim, marginTop: 2, textAlign: 'center' },
  toGo: { fontFamily: font.semibold, fontSize: 14, color: game.text, marginTop: 10, fontVariant: ['tabular-nums'] },
  toGoSmall: { fontFamily: font.regular, fontSize: 12.5, color: game.dim, marginTop: 2 },
  h: { fontFamily: font.display, fontSize: 18, color: game.text, marginTop: space.lg, marginBottom: 10 },
  box: { borderRadius: radius.lg, padding: 14, backgroundColor: 'rgba(255,255,255,0.05)' },
  wayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  wayIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  wayText: { flex: 1, fontFamily: font.medium, fontSize: 15, color: game.text },
  wayXp: { fontFamily: font.semibold, fontSize: 14, color: '#7EE2B8', fontVariant: ['tabular-nums'] },
  note: { fontFamily: font.regular, fontSize: 12.5, color: game.dim, marginTop: 8, lineHeight: 18 },
  tierBand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, marginBottom: 8 },
  tierLine: { flex: 1, height: 2, borderRadius: 1 },
  tierName: { fontFamily: font.display, fontSize: 15, letterSpacing: 0.5 },
  row: { flexDirection: 'row', gap: 12, borderRadius: radius.lg, borderWidth: 1.5, borderColor: 'transparent', paddingRight: 12 },
  rail: { width: 58, alignItems: 'center' },
  railLine: { width: 3, flex: 1, minHeight: 8, borderRadius: 2 },
  rowName: { fontFamily: font.display, fontSize: 17, color: game.text },
  rowSub: { fontFamily: font.regular, fontSize: 13, color: game.dim, marginTop: 2 },
  perk: { fontFamily: font.medium, fontSize: 12.5, marginTop: 3 },
  you: { paddingHorizontal: 8, height: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  youText: { fontFamily: font.display, fontSize: 11, letterSpacing: 0.6 },
});

/** The rank card; tapping it opens the full ladder. */
export function RankCardLadder({ xp, title }: { xp: number; title?: string }) {
  const [open, setOpen] = React.useState(false);
  return (<>
    <RankCard xp={xp} title={title} onPress={() => setOpen(true)} />
    <RankLadder xp={xp} visible={open} onClose={() => setOpen(false)} />
  </>);
}
