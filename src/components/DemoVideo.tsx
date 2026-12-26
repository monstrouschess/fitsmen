import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEvent } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Button } from './ui';
import { colors, radius, type } from '../theme';
import { POSTERS, VIDEOS } from '../data/videos';

/** Looping, silent exercise demonstration. Shows a poster while loading, an error card with Retry, and a clear
 *  placeholder (never a fake video) if the exercise has no video. Pause and Replay are always available. */
export default function DemoVideo({ id, note }: { id: string; note: string }) {
  const source = VIDEOS[id];
  if (!source) return (
    <View style={[s.box, s.center]} accessibilityLabel="Video demonstration not available yet">
      <Ionicons name="videocam-off-outline" size={36} color="#C9C3E8" />
      <Text style={[type.body, { marginTop: 8, color: '#FFFFFF' }]}>No video for this exercise yet</Text>
      <Text style={[type.caption, { marginTop: 4, textAlign: 'center', color: '#C9C3E8' }]}>Follow the steps below.</Text>
    </View>
  );
  return <Player id={id} source={source} note={note} />;
}

/** The small looping 3D preview in the workout player. No buttons: tapping it opens the full guide. */
export function MiniDemo({ id, size = 180, close, onPress }: { id?: string; size?: number; close?: boolean; onPress: () => void }) {
  if (!id || !VIDEOS[id]) return null;
  return <MiniInner key={id} id={id} size={size} close={close} onPress={onPress} />;
}
function MiniInner({ id, size, close, onPress }: { id: string; size: number; close?: boolean; onPress: () => void }) {
  const player = useVideoPlayer(VIDEOS[id], (p) => { p.loop = true; p.muted = true; p.play(); });
  const [shown, setShown] = useState(false);   // the still picture stays until the first video frame is really on screen
  return (
    <View style={{ width: size }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="3D preview. Open the full guide" style={{ width: size, height: size, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#0C0A14' }}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" onFirstFrameRender={() => setShown(true)} pointerEvents="none" />
        {!shown && <Image source={POSTERS[id]} style={{ width: size, height: size }} resizeMode="cover" />}
      </Pressable>
      {close && <Text style={[type.small, { textAlign: 'center', marginTop: 4 }]}>Closest match</Text>}
    </View>
  );
}

function Player({ id, source, note }: { id: string; source: number; note: string }) {
  const [attempt, setAttempt] = useState(0);        // changing the key rebuilds the player, which is how Retry works
  return <Inner key={attempt} id={id} source={source} note={note} retry={() => setAttempt((a) => a + 1)} />;
}

function Inner({ id, source, note, retry }: { id: string; source: number; note: string; retry: () => void }) {
  const player = useVideoPlayer(source, (p) => { p.loop = true; p.muted = true; p.play(); }); // silent, so autoplay is fine
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [shown, setShown] = useState(false);
  const loading = status === 'idle' || status === 'loading' || !shown;
  return (
    <View>
      <View style={s.box}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" onFirstFrameRender={() => setShown(true)} accessibilityLabel={`${id} demonstration video`} />
        {loading && status !== 'error' && <View style={[StyleSheet.absoluteFill, s.center]}><Image source={POSTERS[id]} style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.75 }} resizeMode="contain" /><ActivityIndicator color={colors.purple} /></View>}
        {status === 'error' && (
          <View style={[StyleSheet.absoluteFill, s.center, { backgroundColor: 'rgba(8,5,13,0.92)' }]}>
            <Ionicons name="alert-circle-outline" size={34} color={colors.warning} />
            <Text style={[type.body, { marginVertical: 8, color: '#FFFFFF' }]}>The video could not be loaded.</Text>
            <Button size="sm" label="Try again" onPress={retry} style={{ alignSelf: 'center' }} />
          </View>
        )}
      </View>
      <View style={s.controls}>
        <Pressable onPress={() => (isPlaying ? player.pause() : player.play())} style={s.btn} accessibilityRole="button" accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'} disabled={status === 'error'}>
          <Ionicons name={isPlaying ? 'pause' : 'play'} size={20} color={colors.text} /><Text style={s.btnText}>{isPlaying ? 'Pause' : 'Play'}</Text>
        </Pressable>
        <Pressable onPress={() => { player.replay(); }} style={s.btn} accessibilityRole="button" accessibilityLabel="Replay from the start" disabled={status === 'error'}>
          <Ionicons name="refresh" size={20} color={colors.text} /><Text style={s.btnText}>Replay</Text>
        </Pressable>
      </View>
      <Text style={[type.caption, { marginTop: 8 }]}>{note} A 3D animation, not a recording of a person. No sound.</Text>
    </View>
  );
}
const s = StyleSheet.create({
  box: { width: '100%', aspectRatio: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#0C0A14', borderWidth: 1, borderColor: colors.border },
  center: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  controls: { flexDirection: 'row', gap: 10, marginTop: 10 },
  btn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(255,255,255,0.05)' },
  btnText: { color: colors.text, fontWeight: '600' },
});
