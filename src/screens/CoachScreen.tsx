import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, Pressable, Animated, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, Button, PrimaryButton, IconButton, Notice, Group, Row, useHardwareBack } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useChats, mid, Msg } from '../store/chats';
import { askCoach, coachStatus, CoachError, CoachStatus } from '../lib/coachApi';
import { buildContext, changedDays, hydrateDays, proposalIsApplicable, STARTERS } from '../lib/coachLogic';
import { isUserOwned, userApproval } from '../lib/programmeGuard';
import { speak, speechAvailable, stopSpeaking } from '../lib/speak';
import { clean } from '../lib/voice';
import CoachAvatar from '../components/CoachAvatar';

const NAMES = ['Calm', 'Energetic', 'Direct', 'Friendly'];
const OFFLINE: Record<string, string> = {
  no_backend: 'The coach is not connected. Supabase is not set up in this app yet (see the README).',
  signed_out: 'Log in to use the coach. It needs an account so the AI key can stay on the server.',
  no_key: 'The coach is not connected. The server has no AI key yet (see the README).',
  unreachable: 'No connection to the coach right now. It keeps trying by itself. You can still send a message.',
};

function Typing() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1000, useNativeDriver: true })); l.start(); return () => l.stop(); }, [a]);
  const ranges = [[1, 0.3, 1], [0.3, 1, 0.3], [0.6, 0.4, 0.6]];
  return (
    <View style={[s.bubble, s.coach, { flexDirection: 'row', gap: 6 }]} accessibilityLabel="Coach is typing">
      {ranges.map((r, i) => <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.purple, opacity: a.interpolate({ inputRange: [0, 0.5, 1], outputRange: r }) }} />)}
    </View>
  );
}

export default function CoachScreen() {
  const { data, session, activateProgramme } = useStore();
  const navigation = useNavigation<any>();
  const { chats, active, ready, create, add, setProposal, remove, select } = useChats(`fitsmen:chats:${session?.user.id ?? 'local'}`);
  const [status, setStatus] = useState<CoachStatus>('checking');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const voice = clean(data.voice);
  useFocusEffect(useCallback(() => () => { stopSpeaking(); setSpeakingId(null); }, []));   // never keep talking after leaving the screen
  const scroll = useRef<ScrollView>(null);

  // Only a missing login or server key switches the box off. While checking, or after a dropout, messages are still tried.
  const connected = status === 'ready' || status === 'checking' || status === 'unreachable';
  const refresh = useCallback(() => { setStatus((cur) => (cur === 'ready' ? cur : 'checking')); coachStatus(!!session).then(setStatus).catch(() => setStatus('unreachable')); }, [session]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  useEffect(() => { if (status !== 'unreachable') return; const t = setTimeout(refresh, 15_000); return () => clearTimeout(t); }, [status, refresh]);

  const toApi = (ms: Msg[]) => ms.slice(-20).map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), content: m.text }));
  const run = async (chatId: string, history: Msg[]) => {
    setBusy(true); setError(null); setNote('');
    try {
      const r = await askCoach({ messages: toApi(history), context: buildContext(data), personality: data.coach });
      const reply: Msg = { id: mid(), role: 'coach', text: r.reply, proposal: r.proposal ? { ...r.proposal, status: 'pending' } : undefined };
      add(chatId, reply);
      if (voice.enabled && voice.autoSpeak) { setSpeakingId(reply.id); if (!speak(r.reply, voice, data.coach, () => setSpeakingId(null))) setSpeakingId(null); }
      if (r.proposalInvalid) setNote('The coach suggested a programme change that was not valid, so it was ignored. Ask again if you still want one.');
    } catch (e) {
      setError(e instanceof CoachError ? e.message : 'Something went wrong. Try again.');
      if (e instanceof CoachError && e.kind === 'not_configured') refresh();
    }
    setBusy(false);
  };
  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy || !connected) return;
    const id = active?.id ?? create();
    const m: Msg = { id: mid(), role: 'user', text: t };
    add(id, m); setInput('');
    run(id, [...(active?.messages ?? []), m]);
  };
  const retry = () => { if (active && active.messages.length) run(active.id, active.messages); };
  const approve = (m: Msg) => {
    if (!active || !m.proposal) return;
    if (!proposalIsApplicable(m.proposal, data)) { setNote('That change no longer fits your schedule, so it was not applied.'); setProposal(active.id, m.id, 'declined'); return; }
    // the user pressed Approve on a card that shows exactly what changes, so this counts as confirmed. The plan keeps its owner (imported/manual).
    const r = activateProgramme({ source: isUserOwned(data.programme) ? data.programme!.source : 'coach', days: hydrateDays(m.proposal.days, data) }, userApproval(true));
    if (!r.ok) { setNote('That change could not be applied.'); return; }
    setProposal(active.id, m.id, 'applied');
  };

  const messages = active?.messages ?? [];
  const lastIsUser = messages.length > 0 && messages[messages.length - 1].role === 'user';
  useHardwareBack(() => setShowHistory(false), showHistory);
  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={s.header}>
          {!showHistory && <CoachAvatar size={46} personality={data.coach} speaking={busy || speakingId !== null} />}
          <View style={{ flex: 1 }}>
            <Text style={type.display}>{showHistory ? 'History' : 'Coach'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <View style={[s.dot, { backgroundColor: status === 'checking' ? colors.textFaint : status === 'ready' ? colors.success : colors.warning }]} />
              <Text style={type.caption}>{status === 'checking' ? 'Connecting…' : status === 'unreachable' ? 'No connection, trying again' : connected ? `Online, ${NAMES[data.coach].toLowerCase()} style` : 'Not connected'}</Text>
            </View>
          </View>
          <IconButton icon={showHistory ? 'chatbubble-outline' : 'time-outline'} label={showHistory ? 'Back to chat' : `History, ${chats.length} conversations`} onPress={() => setShowHistory(!showHistory)} />
          <IconButton icon="create-outline" label="New chat" onPress={() => { stopSpeaking(); setSpeakingId(null); create(); setError(null); setNote(''); setShowHistory(false); }} />
        </View>

        {showHistory ? (
          <ScrollView contentContainerStyle={s.page}>
            {chats.length === 0 ? <Text style={type.caption}>No conversations yet.</Text> : (
              <Group>
                {chats.map((c) => (
                  <Row key={c.id} icon={c.id === active?.id ? 'chatbubble' : 'chatbubble-outline'} title={c.title} subtitle={`${c.messages.length} messages, ${new Date(c.updated).toLocaleDateString()}`}
                    onPress={() => { select(c.id); setShowHistory(false); }}
                    right={<Pressable onPress={() => remove(c.id)} accessibilityRole="button" accessibilityLabel="Delete conversation" hitSlop={10} style={{ padding: 4 }}><Ionicons name="trash-outline" size={19} color={colors.textDim} /></Pressable>} />
                ))}
              </Group>
            )}
          </ScrollView>
        ) : (
          <ScrollView ref={scroll} onContentSizeChange={() => { if (messages.length) scroll.current?.scrollToEnd({ animated: true }); }} contentContainerStyle={[s.page, { paddingBottom: 16 }]} keyboardShouldPersistTaps="handled">
            {status !== 'ready' && status !== 'checking' && (
              <View style={{ marginBottom: space.md }}>
                <Notice text={OFFLINE[status]}>
                  {(status === 'unreachable') && <Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={refresh} style={{ marginTop: 6 }} />}
                </Notice>
              </View>
            )}
            {messages.length === 0 && (
              <View>
                <View style={{ alignItems: 'center', marginTop: space.sm, marginBottom: space.md }}><CoachAvatar size={120} personality={data.coach} /></View>
                <Text style={[type.title, { fontSize: 20, marginTop: space.sm }]}>What can I help with?</Text>
                <Text style={[type.caption, { marginTop: 6, marginBottom: space.md }]}>To personalise replies, your saved profile (age, goals, equipment, limitations and programme) is sent securely to the AI provider. Your journal is never sent. Chats are stored on this phone only.</Text>
                <Group>
                  {STARTERS.map((q) => <Row key={q} title={q} icon="chatbubble-ellipses-outline" onPress={connected ? () => send(q) : undefined} chevron={connected} />)}
                </Group>
              </View>
            )}
            {messages.map((m) => (
              <View key={m.id}>
                <View style={[s.bubble, m.role === 'user' ? s.user : s.coach]}><Text style={[type.body, m.role === 'user' && { color: colors.onInk }]}>{m.text}</Text>
                  {m.role === 'coach' && voice.enabled && speechAvailable() && (
                    <Pressable onPress={() => { if (speakingId === m.id) { stopSpeaking(); setSpeakingId(null); } else { setSpeakingId(m.id); if (!speak(m.text, voice, data.coach, () => setSpeakingId(null))) setSpeakingId(null); } }} accessibilityRole="button" accessibilityLabel={speakingId === m.id ? 'Stop speaking' : 'Read this aloud'} hitSlop={8} style={{ marginTop: 8, alignSelf: 'flex-start' }}>
                      <Ionicons name={speakingId === m.id ? 'stop-circle-outline' : 'volume-high-outline'} size={22} color={colors.textDim} /></Pressable>)}
                </View>
                {m.proposal && (
                  <Card tone={m.proposal.status === 'applied' ? 'success' : 'accent'} style={{ marginBottom: 12 }}>
                    <Pill label={m.proposal.status === 'pending' ? 'Needs your approval' : m.proposal.status === 'applied' ? 'Applied' : 'Declined'} tone={m.proposal.status === 'applied' ? 'success' : m.proposal.status === 'declined' ? 'neutral' : 'purple'} />
                    <Text style={[type.title, { marginTop: 10 }]}>{m.proposal.summary}</Text>
                    <Text style={[type.caption, { marginTop: 4 }]}>Why: {m.proposal.reason}</Text>
                    {changedDays(m.proposal, data).map((c) => (
                      <View key={c.day} style={s.change}>
                        <Text style={type.label}>{c.day}</Text>
                        <Text style={type.caption}>Now: {c.before}</Text>
                        <Text style={[type.caption, { color: colors.text }]}>Proposed: {c.after}</Text>
                      </View>
                    ))}
                    {m.proposal.status === 'pending' && (
                      <View style={{ marginTop: 14, gap: 8 }}>
                        <PrimaryButton label="Approve change" onPress={() => approve(m)} />
                        <Button label="Not now" onPress={() => active && setProposal(active.id, m.id, 'declined')} />
                      </View>
                    )}
                    {m.proposal.status === 'applied' && <Text style={[type.caption, { marginTop: 8 }]}>Saved to your programme. Change it any time in Profile.</Text>}
                  </Card>
                )}
              </View>
            ))}
            {busy && <Typing />}
            {note ? <Text style={[type.caption, { marginTop: 8 }]}>{note}</Text> : null}
            {error && (
              <View style={{ marginTop: 8 }}>
                <Notice text={error}>
                  {lastIsUser && <Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={retry} style={{ marginTop: 6 }} />}
                </Notice>
              </View>
            )}
          </ScrollView>
        )}

        {!showHistory && <View style={s.inputRow}>
          <TextInput value={input} onChangeText={setInput} editable={connected && !busy} placeholder={connected ? 'Message your coach' : 'Coach not connected'} placeholderTextColor={colors.textFaint}
            style={s.input} multiline maxLength={1000} onSubmitEditing={() => send(input)} accessibilityLabel="Message the coach" selectionColor={colors.purple} />
          <Pressable onPress={() => send(input)} disabled={!connected || busy || !input.trim()} accessibilityRole="button" accessibilityLabel="Send"
            style={[s.send, (!connected || busy || !input.trim()) && { opacity: 0.35 }]}><Ionicons name="arrow-up" size={20} color={colors.onInk} /></Pressable>
        </View>}
      </KeyboardAvoidingView>
    </SafeAreaView></Screen>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingBottom: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.md },
  dot: { width: 7, height: 7, borderRadius: 4 },
  bubble: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 20, marginBottom: 10, maxWidth: '86%' },
  user: { alignSelf: 'flex-end', backgroundColor: colors.ink, borderBottomRightRadius: 6 },
  coach: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 6 },
  change: { marginTop: 10, borderLeftWidth: 2, borderLeftColor: colors.purple, paddingLeft: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  input: { flex: 1, maxHeight: 120, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, fontFamily: font.regular },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
