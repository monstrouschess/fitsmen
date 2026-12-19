import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, Pressable, Animated, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Card, Pill, Chip, PrimaryButton } from '../components/ui';
import { colors, radius, space, type } from '../theme';
import { useStore } from '../store';
import { useChats, mid, Msg } from '../store/chats';
import { askCoach, coachStatus, CoachError, CoachStatus } from '../lib/coachApi';
import { buildContext, changedDays, hydrateDays, proposalIsApplicable, STARTERS } from '../lib/coachLogic';
import { isUserOwned, userApproval } from '../lib/programmeGuard';
import { speak, speechAvailable, stopSpeaking } from '../lib/speak';
import { clean } from '../lib/voice';

const NAMES = ['Calm', 'Energetic', 'Direct', 'Friendly'];
const OFFLINE: Record<string, string> = {
  no_backend: 'The coach is not connected. Supabase is not set up in this app yet (see the README).',
  signed_out: 'Log in to use the coach. It needs an account so the AI key can stay on the server.',
  no_key: 'The coach is not connected. The server has no AI key yet (see the README).',
  unreachable: 'Could not reach the coach server. Check your connection, then try again.',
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

  const refresh = useCallback(() => { setStatus('checking'); coachStatus(!!session).then(setStatus).catch(() => setStatus('unreachable')); }, [session]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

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
    if (!t || busy || status !== 'ready') return;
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
  const connected = status === 'ready';
  const lastIsUser = messages.length > 0 && messages[messages.length - 1].role === 'user';
  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.header}>
          <View style={s.botIcon}><Ionicons name="sparkles" size={20} color={colors.text} /></View>
          <View style={{ flex: 1 }}>
            <Text style={type.title}>AI coach</Text>
            <Text style={type.caption}>{NAMES[data.coach]} style</Text>
          </View>
          <Pill label={status === 'checking' ? 'Checking…' : connected ? 'Online' : 'Not connected'} tone={connected ? 'success' : 'warning'} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: space.md, marginBottom: 8 }}>
          <Chip label="New chat" onPress={() => { stopSpeaking(); setSpeakingId(null); create(); setError(null); setNote(''); setShowHistory(false); }} />
          <Chip label={`History (${chats.length})`} on={showHistory} onPress={() => setShowHistory(!showHistory)} />
        </View>

        {showHistory ? (
          <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: 130 }}>
            {chats.length === 0 && <Text style={type.caption}>No conversations yet.</Text>}
            {chats.map((c) => (
              <Pressable key={c.id} onPress={() => { select(c.id); setShowHistory(false); }}>
                <Card style={{ marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderColor: c.id === active?.id ? colors.purple : colors.border }}>
                  <View style={{ flex: 1 }}><Text style={type.body} numberOfLines={1}>{c.title}</Text><Text style={type.caption}>{c.messages.length} messages · {new Date(c.updated).toLocaleDateString()}</Text></View>
                  <Pressable onPress={() => remove(c.id)} accessibilityLabel="Delete conversation" hitSlop={10}><Ionicons name="trash-outline" size={20} color={colors.textDim} /></Pressable>
                </Card>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: space.md, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            {!connected && status !== 'checking' && (
              <Card style={{ marginBottom: 12, borderColor: colors.warning + '77' }}>
                <Text style={type.body}>{OFFLINE[status]}</Text>
                {(status === 'unreachable') && <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Chip label="Try again" onPress={refresh} /></View>}
              </Card>
            )}
            {messages.length === 0 && (
              <View>
                <Text style={[type.title, { marginBottom: 6 }]}>What can I help with?</Text>
                <Text style={[type.caption, { marginBottom: 12 }]}>To personalise replies, your saved profile (age, goals, equipment, limitations and programme) is sent securely to the AI provider. Chats are stored on this phone only.</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{STARTERS.map((q) => <Chip key={q} label={q} disabled={!connected} onPress={() => send(q)} />)}</View>
              </View>
            )}
            {messages.map((m) => (
              <View key={m.id}>
                <View style={[s.bubble, m.role === 'user' ? s.user : s.coach]}><Text style={type.body}>{m.text}</Text>
                  {m.role === 'coach' && voice.enabled && speechAvailable() && (
                    <Pressable onPress={() => { if (speakingId === m.id) { stopSpeaking(); setSpeakingId(null); } else { setSpeakingId(m.id); if (!speak(m.text, voice, data.coach, () => setSpeakingId(null))) setSpeakingId(null); } }} accessibilityRole="button" accessibilityLabel={speakingId === m.id ? 'Stop speaking' : 'Read this aloud'} hitSlop={8} style={{ marginTop: 8, alignSelf: 'flex-start' }}>
                      <Ionicons name={speakingId === m.id ? 'stop-circle-outline' : 'volume-high-outline'} size={22} color={colors.textDim} /></Pressable>)}
                </View>
                {m.proposal && (
                  <Card style={{ marginBottom: 12, borderColor: m.proposal.status === 'applied' ? colors.success + '66' : colors.purple + '88' }}>
                    <Pill label={m.proposal.status === 'pending' ? 'Needs your approval' : m.proposal.status === 'applied' ? 'Applied' : 'Declined'} tone={m.proposal.status === 'applied' ? 'success' : 'purple'} />
                    <Text style={[type.title, { marginTop: 8 }]}>{m.proposal.summary}</Text>
                    <Text style={[type.caption, { marginTop: 4 }]}>Why: {m.proposal.reason}</Text>
                    {changedDays(m.proposal, data).map((c) => (
                      <View key={c.day} style={{ marginTop: 10, borderLeftWidth: 2, borderLeftColor: colors.purple, paddingLeft: 10 }}>
                        <Text style={type.body}>{c.day}</Text>
                        <Text style={type.caption}>Now: {c.before}</Text>
                        <Text style={[type.caption, { color: colors.text }]}>Proposed: {c.after}</Text>
                      </View>
                    ))}
                    {m.proposal.status === 'pending' && (
                      <View style={{ marginTop: 12 }}>
                        <PrimaryButton label="Approve change" onPress={() => approve(m)} />
                        <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Chip label="Not now" onPress={() => active && setProposal(active.id, m.id, 'declined')} /></View>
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
              <Card style={{ marginTop: 8, borderColor: colors.warning + '77' }}>
                <Text style={type.body}>{error}</Text>
                {lastIsUser && <View style={{ marginTop: 10, alignItems: 'flex-start' }}><Chip label="Try again" onPress={retry} /></View>}
              </Card>
            )}
          </ScrollView>
        )}

        <View style={s.inputRow}>
          <TextInput value={input} onChangeText={setInput} editable={connected && !busy} placeholder={connected ? 'Type to start chatting…' : 'Coach not connected'} placeholderTextColor={colors.textDim}
            style={s.input} multiline maxLength={1000} onSubmitEditing={() => send(input)} accessibilityLabel="Message the coach" />
          <Pressable onPress={() => send(input)} disabled={!connected || busy || !input.trim()} accessibilityRole="button" accessibilityLabel="Send"
            style={[s.send, (!connected || busy || !input.trim()) && { opacity: 0.35 }]}><Ionicons name="send" size={18} color="#fff" /></Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView></Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: space.md, padding: 12, borderRadius: radius.pill, backgroundColor: colors.purpleSoft, borderWidth: 1, borderColor: colors.border },
  botIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.purpleDeep, alignItems: 'center', justifyContent: 'center' },
  bubble: { padding: 14, borderRadius: radius.md, marginBottom: 10, maxWidth: '88%' },
  user: { alignSelf: 'flex-end', backgroundColor: colors.purpleDeep },
  coach: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: space.md, paddingBottom: 100, paddingTop: 8 },
  input: { flex: 1, maxHeight: 110, color: colors.text, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: colors.border, borderRadius: 24, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
});
