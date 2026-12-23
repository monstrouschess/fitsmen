import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Chip, Empty, Group, Notice, SubHeader, useHardwareBack } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import type { Friend } from '../lib/friendsApi';
import { errorText } from '../lib/friendsLogic';
import { deleteMessage, loadHeads, loadMessages, markRead, reportMessage, sendMessage } from '../lib/chatApi';
import { addRows, chatOrder, clockText, dayBreak, headTime, MAX_MESSAGE, newClientId, PAGE, replaceNewest, toMessages, type Head, type Msg, type Pending, type Row } from '../lib/chatLogic';
import { setOpenChat, useUnreadChats } from '../lib/chatWatch';

const REASONS: [string, string][] = [['harassment', 'Bullying or harassment'], ['spam', 'Spam'], ['other', 'Something else']];
const kindOf = (e: any): string => (typeof e?.kind === 'string' ? e.kind : 'server');

export function CountBadge({ n }: { n: number }) {
  return n > 0 ? <View style={s.count}><Text style={s.countText}>{n > 99 ? '99+' : n}</Text></View> : null;
}

/** All chats: every friend, the ones you talked to most recently on top. */
export function ChatList({ me, friends, onOpen, onBack, onAdd }: { me: string; friends: Friend[]; onOpen: (id: string) => void; onBack: () => void; onAdd: () => void }) {
  const [heads, setHeads] = useState<Head[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const unread = useUnreadChats();
  const focused = useIsFocused();
  const load = useCallback(() => { loadHeads(me).then((h) => { setHeads(h); setErr(null); }).catch((e) => setErr(kindOf(e))); }, [me]);
  // Again whenever something new arrives, and when coming back to this screen.
  useEffect(() => { if (focused) load(); }, [focused, load, unread]);
  const now = Date.now();
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" title="Chats" />
      {err && <View style={{ marginBottom: space.md }}><Notice text={errorText(err)}><Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={load} style={{ marginTop: 6 }} /></Notice></View>}
      {friends.length === 0 ? (
        <Empty icon="chatbubbles-outline" title="No one to chat with yet" body="Add a friend. Once they accept, you can message each other here."><Button label="Add a friend" icon="person-add-outline" onPress={onAdd} /></Empty>
      ) : !heads && !err ? <ActivityIndicator color={colors.purple} style={{ marginTop: space.lg }} /> : (
        <Group>{chatOrder(friends, heads ?? []).map(({ f, head }) => {
          const n = unread[f.id] ?? 0;
          return (
            <Pressable key={f.id} onPress={() => onOpen(f.id)} accessibilityRole="button" accessibilityLabel={`Chat with ${f.username}${n ? `, ${n} new` : ''}`} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceHigher }]}>
              <Avatar value={f.avatar} name={f.username} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, n > 0 && { fontFamily: font.semibold }]} numberOfLines={1}>{f.username}</Text>
                <Text style={[type.caption, n > 0 && { color: colors.text }]} numberOfLines={1}>{head ? `${head.mine ? 'You: ' : ''}${head.text.replace(/\s+/g, ' ')}` : 'No messages yet'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                {head && <Text style={type.small}>{headTime(head.at, now)}</Text>}
                <CountBadge n={n} />
              </View>
            </Pressable>
          );
        })}</Group>
      )}
    </ScrollView>
  );
}

/** One chat. Checks for new messages every 3 seconds while it is on screen. */
export function ChatView({ me, f, onBack, onProfile }: { me: string; f: Friend; onBack: () => void; onProfile: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Msg | null>(null);
  const [more, setMore] = useState(false);
  const focused = useIsFocused();
  const alive = useRef(true), busy = useRef(false), loadingOlder = useRef(false), seen = useRef(0), fetched = useRef(0);   // fetched: newest id the server gave us (not counting our own sends)
  const rowsRef = useRef<Row[]>([]); rowsRef.current = rows;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const check = useCallback(async (full: boolean) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const top = fetched.current, known = rowsRef.current.length ? rowsRef.current[rowsRef.current.length - 1].id : 0;
      const got = await loadMessages(f.id, full || !top ? {} : { after: top });
      if (!alive.current) return;
      if (full || !top) { setRows((cur) => replaceNewest(cur, got, known)); if (!top) setMore(got.length === PAGE); }
      else if (got.length) setRows((cur) => addRows(cur, got));
      fetched.current = got.reduce((m, r) => Math.max(m, r.id), top);
      setLoaded(true); setErr(null);
      const newest = got.reduce((m, r) => (r.from_user === f.id && !r.read_at ? Math.max(m, r.id) : m), 0);
      if (newest > seen.current && AppState.currentState === 'active') { await markRead(f.id, newest); seen.current = newest; }
    } catch (e) { if (alive.current) { setErr(kindOf(e)); setLoaded(true); } }
    finally { busy.current = false; }
  }, [f.id]);

  useEffect(() => {
    if (!focused) return;
    setOpenChat(f.id); check(true);
    let n = 0;
    // New messages every 3 s; every fifth time the whole newest page, so "Seen" and deleted messages catch up too.
    const t = setInterval(() => { if (AppState.currentState === 'active') check(++n % 5 === 0); }, 3000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(true); });
    return () => { clearInterval(t); sub.remove(); setOpenChat(null); };
  }, [focused, f.id, check]);

  const older = async () => {
    if (!more || loadingOlder.current || !rows.length) return;
    loadingOlder.current = true;
    try { const got = await loadMessages(f.id, { before: rows[0].id }); if (alive.current) { setRows((cur) => addRows(cur, got)); setMore(got.length === PAGE); } }
    catch { /* scrolling up again retries */ } finally { loadingOlder.current = false; }
  };

  const push = async (p: Pending) => {
    setPending((cur) => [...cur.filter((x) => x.clientId !== p.clientId), { ...p, failed: false }]);
    try {
      const r = await sendMessage(f.id, p.text, p.clientId);
      if (!alive.current) return;
      setRows((cur) => addRows(cur, [{ id: r.id, from_user: me, to_user: f.id, body: p.text, client_id: p.clientId, created_at: r.at, read_at: null }]));
      setPending((cur) => cur.filter((x) => x.clientId !== p.clientId)); setNote('');
    } catch (e) {
      if (!alive.current) return;
      setPending((cur) => cur.map((x) => (x.clientId === p.clientId ? { ...x, failed: true } : x))); setNote(errorText(kindOf(e)));
    }
  };
  const send = () => { const text = draft.trim(); if (!text) return; setDraft(''); push({ clientId: newClientId(), text, at: new Date().toISOString(), failed: false }); };
  const act = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setPicked(null); setNote('');
    try { await fn(); if (alive.current) { after?.(); setNote(done); } } catch (e) { if (alive.current) setNote(errorText(kindOf(e))); }
  };

  useHardwareBack(() => (picked ? setPicked(null) : onBack()));
  const list = useMemo(() => toMessages(rows, pending, me).reverse(), [rows, pending, me]);   // newest first: the list is upside down
  const lastMine = list.find((m) => m.mine && m.id != null);
  const now = Date.now();
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.head}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ padding: 4 }}><Ionicons name="chevron-back" size={24} color={colors.text} /></Pressable>
        <Pressable onPress={onProfile} accessibilityRole="button" accessibilityLabel={`${f.username}. Open profile, block or report`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar value={f.avatar} name={f.username} size={38} />
          <Text style={[type.title, { flexShrink: 1 }]} numberOfLines={1}>{f.username}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
        </Pressable>
      </View>
      {err && <View style={s.pad}><Notice text={errorText(err)}><Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={() => check(true)} style={{ marginTop: 6 }} /></Notice></View>}
      {!loaded ? <View style={s.center}><ActivityIndicator color={colors.purple} /></View> : list.length === 0 ? (
        <View style={s.center}>
          <Avatar value={f.avatar} name={f.username} size={64} />
          <Text style={[type.title, { marginTop: 12 }]}>Say something to {f.username}</Text>
          <Text style={[type.caption, { marginTop: 6, textAlign: 'center' }]}>Only you two can see this chat in the app. Messages are kept on the FITSMEN server and are not end-to-end encrypted, so don't send passwords or private details.</Text>
        </View>
      ) : (
        <FlatList data={list} inverted keyExtractor={(m) => m.key} style={{ flex: 1 }} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" onEndReached={older} onEndReachedThreshold={0.4}
          renderItem={({ item: m, index }) => {
            const day = dayBreak(list[index + 1], m, now);
            return (
              <View>
                {day && <Text style={s.day}>{day}</Text>}
                <Pressable onPress={m.state === 'failed' ? () => { const p = pending.find((x) => x.clientId === m.key); if (p) push(p); } : undefined}
                  onLongPress={m.id != null ? () => setPicked(m) : undefined} delayLongPress={300}
                  accessibilityLabel={`${m.mine ? 'You' : f.username}: ${m.text}, ${clockText(m.at)}`} accessibilityHint={m.state === 'failed' ? 'Not sent. Tap to try again' : m.mine ? 'Hold to delete' : 'Hold to report'}
                  style={[s.bubble, m.mine ? s.mine : s.theirs, picked?.key === m.key && { borderColor: colors.purple }, m.state === 'sending' && { opacity: 0.6 }]}>
                  <Text style={[type.body, m.mine && { color: colors.onInk }]}>{m.text}</Text>
                </Pressable>
                <Text style={[type.small, s.meta, m.mine && { alignSelf: 'flex-end' }, m.state === 'failed' && { color: colors.danger }]}>
                  {m.state === 'failed' ? 'Not sent. Tap the message to try again.' : m.state === 'sending' ? 'Sending…' : `${clockText(m.at)}${m === lastMine && m.read ? ', seen' : ''}`}
                </Text>
              </View>
            );
          }} />
      )}
      {note ? <View style={s.pad}><Notice text={note} tone={/^(Deleted|Reported)/.test(note) ? 'success' : 'warning'} /></View> : null}
      {picked && (
        <View style={s.sheet}>
          <Text style={type.caption} numberOfLines={2}>{picked.text}</Text>
          {picked.mine ? (
            <View style={s.acts}>
              <Button label="Delete for both" size="sm" variant="danger" onPress={() => { const id = picked.id!; act(() => deleteMessage(id), 'Deleted for both of you.', () => setRows((cur) => cur.filter((r) => r.id !== id))); }} />
              <Button label="Cancel" size="sm" onPress={() => setPicked(null)} />
            </View>
          ) : (<>
            <Text style={[type.label, { marginTop: 8 }]}>Report this message for:</Text>
            <View style={s.acts}>
              {REASONS.map(([k, l]) => <Chip key={k} label={l} on={false} onPress={() => { const id = picked.id!; act(() => reportMessage(id, k), `Reported. You can also block ${f.username} from their profile (tap their name).`); }} />)}
              <Button label="Cancel" size="sm" onPress={() => setPicked(null)} />
            </View>
          </>)}
        </View>
      )}
      <View style={s.inputRow}>
        <TextInput value={draft} onChangeText={setDraft} placeholder={`Message ${f.username}`} placeholderTextColor={colors.textFaint} style={s.input} multiline maxLength={MAX_MESSAGE} accessibilityLabel={`Message ${f.username}`} selectionColor={colors.purple} />
        <Pressable onPress={send} disabled={!draft.trim()} accessibilityRole="button" accessibilityLabel="Send" style={[s.send, !draft.trim() && { opacity: 0.35 }]}><Ionicons name="arrow-up" size={20} color={colors.onInk} /></Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.xl },
  pad: { paddingHorizontal: 16, paddingVertical: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 68, paddingVertical: 10 },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.purpleFill, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: font.semibold, fontSize: 12, color: '#FFFFFF' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  list: { paddingHorizontal: 16, paddingVertical: 12 },
  day: { fontFamily: font.medium, fontSize: 13, color: colors.textDim, textAlign: 'center', marginTop: 10, marginBottom: 8 },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, maxWidth: '82%', borderWidth: 1 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.ink, borderColor: colors.ink, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderColor: colors.border, borderBottomLeftRadius: 6 },
  meta: { marginTop: 3, marginBottom: 8, marginHorizontal: 4 },
  sheet: { marginHorizontal: 16, marginBottom: 8, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  input: { flex: 1, maxHeight: 120, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, fontFamily: font.regular },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
