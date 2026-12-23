import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RecordsBoard from './RecordsBoard';
import { Screen, Button, PrimaryButton, IconButton, Group, Row, Avatar, Empty, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill, RankBadge, GameCard, useHardwareBack } from '../components/ui';
import { colors, font, game, radius, space, type } from '../theme';
import { useStore } from '../store';
import { supabase } from '../lib/supabase';
import { call, loadState, syncMine, readCache, writeCache, FriendsError, nudge, readNotifications, setNudges, mondayOf, localDay, type FriendsState, type Friend, type Challenge } from '../lib/friendsApi';
import { weekMarks, canNudge, NOTIF_ICON, type DayMark } from '../lib/friendsLogic';
import { DEFAULT_PRIVACY, KIND, challengeLine, errorText, inviteLink, parseInvite, statsPayload, suggestUsername, validateUsername, weekNumbers, weekXp, duelBonuses, feedLines, seasonOf, prevSeason, seasonName, seasonDaysLeft, seasonBoard, seasonAward, type ChallengeKind, type Privacy, bossFor, raidState, raidLine, CHEERS, cheerCounts, type CheerRow as CheerRowT } from '../lib/friendsLogic';
import { placeBoard, boardLine, tierFor, type Board, type Placed } from '../lib/ranks';
import { useInvite } from '../lib/inviteLink';
import { ChatList, ChatView, CountBadge } from './Chat';
import { useUnreadChats, useWantedChat, wantChat } from '../lib/chatWatch';
import { levelInfo, rankNumber, xpTotal } from '../lib/progress';
import { fmtValue } from '../lib/records';

type Tab = 'records' | 'board' | 'friends' | 'requests' | 'challenges' | 'feed';
type View_ = { v: 'main' } | { v: 'add' } | { v: 'privacy' } | { v: 'notifications' } | { v: 'chats' } | { v: 'chat'; id: string; from: 'chats' | 'friend' | 'main' } | { v: 'friend'; id: string } | { v: 'compare'; id: string } | { v: 'report'; id: string; name: string } | { v: 'newChallenge' };
const REPORT_CATEGORIES: [string, string][] = [['harassment', 'Bullying or harassment'], ['inappropriate_name', 'Inappropriate name or avatar'], ['spam', 'Spam'], ['other', 'Something else']];
const BLOCKED_NAMES = 'fitsmen:friends:blocked-names';

/** The Friends tab: leaderboard, friends, requests and challenges. */
export default function FriendsScreen() {
  const { data, session, set } = useStore();
  const [invite, clearInvite] = useInvite();
  const uid = session?.user.id ?? null;
  const [state, setState] = useState<FriendsState | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tab, setTab] = useState<Tab>('records');
  const [view, setView] = useState<View_>({ v: 'main' });
  const [busy, setBusy] = useState(false);
  const [blockedNames, setBlockedNames] = useState<Record<string, string>>({});
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const refresh = useCallback(async (publish = false) => {
    if (!supabase || !uid) return;
    setLoading(true); setErr(null);
    try {
      let s = await loadState(uid);
      if (publish && s.me) { await syncMine(data, s).catch(() => undefined); s = await loadState(uid); }
      if (!alive.current) return;
      setState(s); writeCache(uid, s);
      // Duel wins pay bonus XP once.
      const due = duelBonuses(s.duels ?? [], uid, Date.now(), data.bonusXp);
      if (Object.keys(due).length) set({ bonusXp: { ...(data.bonusXp ?? {}), ...due } });
      // The previous season: a badge for the top 3 among friends, kept forever.
      const ended = prevSeason(seasonOf(Date.now()));
      const place = seasonAward(seasonBoard(s.weeks ?? [], ended, s.friends.filter((f) => f.shareXp).map((f) => f.id), uid));
      if (place && !data.seasonBadges?.[ended]) set({ seasonBadges: { ...(data.seasonBadges ?? {}), [ended]: place } });
    } catch (e) {
      if (alive.current) setErr(e instanceof FriendsError ? e.kind : 'server');
    } finally { if (alive.current) setLoading(false); }
  }, [uid, data]);

  useEffect(() => {
    if (!uid) return;
    readCache(uid).then((c) => { if (c && alive.current) setState((cur) => cur ?? c); });
    AsyncStorage.getItem(BLOCKED_NAMES).then((r) => r && alive.current && setBlockedNames(JSON.parse(r))).catch(() => {});
  }, [uid]);
  // Fresh numbers every time the tab is opened.
  useFocusEffect(useCallback(() => { if (uid) refresh(true); }, [uid]));
  // A tapped message notification opens that chat (once the friends list is here).
  const wanted = useWantedChat();
  useEffect(() => { if (wanted && state?.me) { setNote(''); setView(state.friends.some((f) => f.id === wanted) ? { v: 'chat', id: wanted, from: 'chats' } : { v: 'chats' }); wantChat(null); } }, [wanted, state]);
  useEffect(() => { if (invite) { setView({ v: 'add' }); setNote(''); } }, [invite]);

  /** Runs one server action with a busy lock; shows its error inline; reloads on success. */
  const act = async (fn: () => Promise<unknown>, done?: string, after?: () => void) => {
    if (busy) return;
    setBusy(true); setNote('');
    try { await fn(); if (done) setNote(done); after?.(); await refresh(); }
    catch (e) { setNote(errorText(e instanceof FriendsError ? e.kind : 'server')); }
    finally { if (alive.current) setBusy(false); }
  };

  const back = () => { setNote(''); setView({ v: 'main' }); if (invite) clearInvite(); };
  // Android Back inside a sub-view goes up one level instead of leaving the tab.
  // An open chat handles Back itself.
  useHardwareBack(() => (view.v === 'compare' || view.v === 'report' ? setView({ v: 'friend', id: view.id }) : back()), view.v !== 'main' && view.v !== 'chat');
  const friend = (id: string) => state?.friends.find((f) => f.id === id) ?? null;
  const unread = (state?.notifications ?? []).filter((n) => !n.read).length;
  const me = state?.me ?? null;
  const chats = useUnreadChats();
  const newChats = (state?.friends ?? []).reduce((n, f) => n + (chats[f.id] ?? 0), 0);

  // ---------------- gates: no backend, local mode ----------------
  let body: React.ReactNode;
  if (!supabase) body = <Gate icon="cloud-offline-outline" title="Friends is not connected yet" text="Friends needs this app to be connected to its server (Supabase), which has not been set up. Everything else works without it." />;
  else if (!uid) body = <Gate icon="people-outline" title="Friends needs an account" text="You are using FITSMEN in local mode, so everything stays on this phone. To add friends and join weekly challenges, create an account: Profile, then Leave local mode. Your data on this phone is kept." />;
  else if (!state && loading) body = <View style={s.center}><ActivityIndicator color={colors.purple} /><Text style={[type.caption, { marginTop: 10 }]}>Loading friends…</Text></View>;
  else if (!state && err) body = <View style={s.page}><Notice text={errorText(err)}><Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={() => refresh(true)} style={{ marginTop: 6 }} /></Notice></View>;
  else if (state && !me) body = <Setup data={data} busy={busy} note={note} onSave={(username, privacy) => act(() => call('setProfile', { username, avatar: avatarFor(data.avatar), border: data.border, ...privacy }).then(() => call('publishStats', statsPayload(data, Date.now()))))} />;
  else if (state && me) {
    if (view.v === 'add') body = <AddFriend me={me} invite={invite ?? null} busy={busy} note={note} onBack={back}
      onSend={(text) => { const code = parseInvite(text); return act(() => call('sendRequest', code ? { invite: code } : { username: text.trim().toLowerCase() }), 'Request sent. They will see it in their requests.'); }} />;
    else if (view.v === 'notifications') body = <NotificationsView state={state} onBack={back} />;
    else if (view.v === 'chats') body = <ChatList me={me.id} friends={state.friends} onBack={back} onAdd={() => setView({ v: 'add' })} onOpen={(id) => setView({ v: 'chat', id, from: 'chats' })} />;
    else if (view.v === 'chat' && friend(view.id)) { const from = view.from, id = view.id;
      body = <ChatView key={id} me={me.id} f={friend(id)!} onProfile={() => { setNote(''); setView({ v: 'friend', id }); }} onBack={() => (from === 'main' ? back() : setView(from === 'friend' ? { v: 'friend', id } : { v: 'chats' }))} />; }
    else if (view.v === 'privacy') body = <PrivacyView me={me} busy={busy} note={note} onBack={back} blocked={state.blocked} names={blockedNames}
      onSave={(p) => act(() => call('setProfile', { username: me.username, avatar: me.avatar, border: me.border, ...p }).then(() => call('publishStats', statsPayload(data, Date.now()))), 'Saved. Friends now see only what you chose.')}
      onUnblock={(id) => act(() => call('unblock', { userId: id }), 'Unblocked. They are not your friend again unless one of you sends a new request.')} />;
    else if (view.v === 'friend' && friend(view.id)) {
      const f = friend(view.id)!;
      body = <FriendView f={f} busy={busy} note={note} onBack={back} unread={chats[f.id] ?? 0} onChat={() => setView({ v: 'chat', id: f.id, from: 'friend' })} onCompare={() => setView({ v: 'compare', id: f.id })} onReport={() => setView({ v: 'report', id: f.id, name: f.username })}
        onRemove={() => act(() => call('remove', { userId: f.id }), `${f.username} is no longer on your friends list.`, back)}
        onBlock={() => act(async () => { await call('block', { userId: f.id }); const n = { ...blockedNames, [f.id]: f.username }; setBlockedNames(n); await AsyncStorage.setItem(BLOCKED_NAMES, JSON.stringify(n)); }, `${f.username} is blocked. They cannot see you or contact you.`, back)} />;
    }
    else if (view.v === 'compare' && friend(view.id)) body = <Compare f={friend(view.id)!} onBack={() => setView({ v: 'friend', id: view.id })} />;
    else if (view.v === 'report') body = <ReportView name={view.name} busy={busy} note={note} onBack={() => setView(friend(view.id) ? { v: 'friend', id: view.id } : { v: 'main' })}
      onSend={(category, details) => act(() => call('report', { userId: view.id, category, details }), 'Thanks. The report is saved for whoever runs this FITSMEN server to review. You can also block them.')} />;
    else if (view.v === 'newChallenge') body = <NewChallenge friends={state.friends} busy={busy} note={note} onBack={back}
      onStart={(kind, ids) => act(async () => {
        // Squad raids need the 0008 server update; until it is in, say so plainly instead of "did not look right".
        const r = await call<{ id: string }>('createChallenge', { kind, friendIds: ids }).catch((e) => { if (kind === 'raid' && e instanceof FriendsError && e.kind === 'bad_input') throw new FriendsError('raid_not_ready'); throw e; }); await call('challengeProgress', { challengeId: r.id, value: valueFor(kind, data) }); }, 'Challenge started. It runs until Sunday.', () => { setTab('challenges'); back(); })} />;
    else body = (
      <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => refresh(true)} tintColor={colors.purple} colors={[colors.purple]} />}>
        <View style={{ marginBottom: space.md }}><Segmented options={[['records', 'Records'], ['board', 'Ranks'], ['challenges', 'Weekly'], ['feed', 'Feed'], ['friends', state.incoming.length ? 'Friends •' : 'Friends']]} value={tab} onChange={(t) => { setTab(t); setNote(''); }} /></View>
        {err ? <View style={{ marginBottom: space.md }}><Notice text={`${errorText(err)} Showing what was loaded ${ago(state.loadedAt)}.`}><Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={() => refresh(true)} style={{ marginTop: 6 }} /></Notice></View> : null}
        {note ? <View style={{ marginBottom: space.md }}><Notice text={note} tone="accent" /></View> : null}

        {tab === 'records' && <RecordsBoard state={state} data={data} busy={busy} onAdd={() => setView({ v: 'add' })}
          onDuel={async (opponentId, exercise) => { if (busy) return false; setBusy(true); setNote(''); try { await call('createDuel', { opponentId, exercise }); await refresh(); return true; } catch (e) { setNote(errorText(e instanceof FriendsError ? e.kind : 'server')); return false; } finally { if (alive.current) setBusy(false); } }}
          onSave={async (exercise, value, source: 'camera') => {
            if (busy) return null; setBusy(true); setNote('');
            try { const r = await call<{ improved: boolean; best: number; previous?: number | null; duelsWon?: number }>('setRecord', { exercise, value, source }); await refresh(); return r; }
            catch (e) { setNote(errorText(e instanceof FriendsError ? e.kind : 'server')); return null; }
            finally { if (alive.current) setBusy(false); }
          }} />}
        {tab === 'board' && <Leaderboard state={state} data={data} busy={busy} onOpen={(id) => setView({ v: 'friend', id })} onAdd={() => setView({ v: 'add' })}
          onJoin={() => act(() => call('setProfile', { username: me.username, avatar: me.avatar, border: me.border, shareLevel: me.shareLevel, shareXp: true, shareWorkouts: me.shareWorkouts, shareRecords: me.shareRecords }).then(() => call('publishStats', statsPayload(data, Date.now()))), 'You joined the leaderboard. Friends who joined can see your weekly XP.')} />}

        {tab === 'feed' && <Feed state={state} me={me} onAdd={() => setView({ v: 'add' })} />}

        {tab === 'friends' && (state.incoming.length > 0 || state.outgoing.length > 0) && (<View style={{ marginBottom: space.lg }}>
          {state.incoming.length > 0 && <><Heading title="Asking to be your friend" /><Group>{state.incoming.map((r) => (
            <View key={r.id} style={s.reqRow}>
              <Avatar value={r.user?.avatar ?? 'person'} name={r.user?.username} size={40} />
              <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>{r.user?.username ?? 'Someone'}</Text>
              <Button label="Accept" size="sm" variant="primary" disabled={busy} onPress={() => act(() => call('respond', { requestId: r.id, accept: true }), `You and ${r.user?.username ?? 'they'} are now friends.`)} />
              <Button label="Decline" size="sm" disabled={busy} onPress={() => act(() => call('respond', { requestId: r.id, accept: false }), 'Declined. They are not told why.')} />
            </View>))}</Group></>}
          {state.outgoing.length > 0 && <><Heading title="Waiting for an answer" style={{ marginTop: state.incoming.length ? space.lg : 0 }} /><Group>{state.outgoing.map((r) => (
            <Row key={r.id} title={r.user?.username ?? 'Pending request'} subtitle="Sent" right={<Button label="Cancel" size="sm" variant="ghost" disabled={busy} onPress={() => act(() => call('remove', { userId: r.userId }), 'Request cancelled.')} />} />))}</Group></>}
        </View>)}
        {tab === 'friends' && (state.friends.length === 0 ? (
          <Empty icon="people-outline" title="No friends yet" body="Add friends by username or send them your invite code. Friends only see what you choose to share.">
            <Button label="Add a friend" icon="person-add-outline" onPress={() => setView({ v: 'add' })} />
          </Empty>
        ) : (
          <Group>{state.friends.map((f) => (
            <Pressable key={f.id} onPress={() => setView({ v: 'friend', id: f.id })} accessibilityRole="button" accessibilityLabel={`${f.username}, ${f.level ? `level ${f.level}` : 'level not shared'}`} style={({ pressed }) => [s.friendRow, pressed && { backgroundColor: colors.surfaceHigher }]}>
              <Avatar value={f.avatar} name={f.username} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={type.body} numberOfLines={1}>{f.username}</Text>
                <Text style={type.caption} numberOfLines={1}>{f.level ? `${tierFor(f.level).tier}, ${f.rank}` : 'Rank not shared'}</Text>
              </View>
              {f.level ? <RankBadge level={f.level} size={38} /> : null}
              <View>
                <IconButton icon="chatbubble-outline" size={40} label={`Message ${f.username}${chats[f.id] ? `, ${chats[f.id]} new` : ''}`} onPress={() => setView({ v: 'chat', id: f.id, from: 'main' })} />
                <View style={{ position: 'absolute', top: -4, right: -4 }} pointerEvents="none"><CountBadge n={chats[f.id] ?? 0} /></View>
              </View>
            </Pressable>))}
          </Group>
        ))}


        {tab === 'challenges' && (<>
          <WeekCard state={state} data={data} busy={busy} onNudge={(f) => act(() => nudge(f.id, localDay(new Date())), `Nudged ${f.username}. They'll get a notification.`)} />
          {state.challenges.length === 0 ? (
            <Empty icon="flag-outline" title="No challenges this week" body="Friendly weekly challenges count what you do together. Nobody is ranked, and rest days are always fine.">
              <Button label="Start a challenge" icon="add" disabled={state.friends.length === 0} onPress={() => setView({ v: 'newChallenge' })} />
              {state.friends.length === 0 && <Text style={[type.small, { marginTop: 8 }]}>Add a friend first.</Text>}
            </Empty>
          ) : (<>
            {state.challenges.map((c) => <ChallengeCard key={c.id} c={c} busy={busy} onLeave={() => act(() => call('leaveChallenge', { challengeId: c.id }), 'You left the challenge.')} />)}
            <Button label="Start another challenge" icon="add" disabled={state.friends.length === 0} onPress={() => setView({ v: 'newChallenge' })} style={{ marginTop: space.md }} />
          </>)}
          <Text style={[type.small, { marginTop: space.md }]}>Your numbers are sent when you open Friends. They come from workouts and habits saved on this phone.</Text>
        </>)}
      </ScrollView>
    );
  }

  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      {view.v === 'main' && <View style={s.header}>
        <Text style={[type.display, { flex: 1 }]}>Friends</Text>
        {me && <View>
          <IconButton icon="chatbubbles-outline" label={`Chats${newChats ? `, ${newChats} new` : ''}`} onPress={() => setView({ v: 'chats' })} />
          {newChats > 0 && <View style={s.badge} pointerEvents="none"><Text style={s.badgeText}>{newChats > 9 ? '9+' : newChats}</Text></View>}
        </View>}
        {me && <View>
          <IconButton icon="notifications-outline" label={`Notifications${unread ? `, ${unread} new` : ''}`} onPress={() => { setView({ v: 'notifications' }); if (unread) readNotifications().then(() => refresh()); }} />
          {unread > 0 && <View style={s.badge} pointerEvents="none"><Text style={s.badgeText}>{unread > 9 ? '9+' : unread}</Text></View>}
        </View>}
        {me && <IconButton icon="shield-checkmark-outline" label="What friends can see" onPress={() => setView({ v: 'privacy' })} />}
        {me && <IconButton icon="person-add" label="Add a friend" tone="accent" onPress={() => setView({ v: 'add' })} />}
      </View>}
      {body}
    </SafeAreaView></Screen>
  );
}

/* ---------------- leaderboard ---------------- */
const MEDAL = ['#F2B93B', '#B9C3D1', '#D08A4E'];
function Leaderboard({ state, data, busy, onOpen, onJoin, onAdd }: { state: FriendsState; data: any; busy: boolean; onOpen: (id: string) => void; onJoin: () => void; onAdd: () => void }) {
  const [mode, setMode] = useState<'week' | 'season' | 'level'>('week');
  const me = state.me!;
  const myLevel = levelInfo(xpTotal(data)).level;
  const weekRows: Board[] = [
    ...state.friends.filter((f) => f.stats?.thisWeek && f.stats.weekXp != null).map((f) => ({ id: f.id, username: f.username, avatar: f.avatar, value: f.stats!.weekXp!, level: f.level, you: false })),
    ...(me.shareXp ? [{ id: me.id, username: me.username, avatar: me.avatar, value: weekXp(data, Date.now()), level: me.shareLevel ? myLevel : null, you: true }] : []),
  ];
  const levelRows: Board[] = [
    ...state.friends.filter((f) => f.level != null).map((f) => ({ id: f.id, username: f.username, avatar: f.avatar, value: f.level!, level: f.level, you: false })),
    ...(me.shareLevel ? [{ id: me.id, username: me.username, avatar: me.avatar, value: myLevel, level: myLevel, you: true }] : []),
  ];
  const now = Date.now(), season = seasonOf(now);
  const curWeek = (() => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  // Your own current week comes from this phone (always up to date); everything else from the server.
  const seasonWeeks = [...(state.weeks ?? []).filter((w) => !(w.userId === me.id && w.weekStart === curWeek)), ...(me.shareXp ? [{ userId: me.id, weekStart: curWeek, weekXp: weekXp(data, now) }] : [])];
  const byId = new Map(state.friends.map((f) => [f.id, f] as const));
  const seasonRows: Board[] = seasonBoard(seasonWeeks, season, state.friends.filter((f) => f.shareXp).map((f) => f.id), me.shareXp ? me.id : '').flatMap((r) => {
    const p = r.you ? { username: me.username, avatar: me.avatar, level: me.shareLevel ? myLevel : null } : byId.get(r.userId);
    return p ? [{ id: r.userId, username: p.username, avatar: p.avatar, value: r.xp, level: p.level ?? null, you: r.you }] : [];
  });
  const board = placeBoard(mode === 'week' ? weekRows : mode === 'season' ? seasonRows : levelRows);
  const xpMode = mode !== 'level';
  const unit = xpMode ? 'XP' : 'levels';
  const podium = board.slice(0, 3);
  const rest = board.slice(3);
  const joined = xpMode ? me.shareXp : me.shareLevel;
  return (
    <View>
      <GameCard style={{ paddingBottom: 18 }}>
        <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.35)', 'rgba(236,72,153,0.10)', 'transparent']} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ fontFamily: font.display, fontSize: 22, color: game.text, letterSpacing: -0.5 }}>Leaderboard</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: game.dim, marginTop: 2 }}>{mode === 'week' ? 'XP earned this week. Resets every Monday.' : mode === 'season' ? `${seasonName(season)} season, ${seasonDaysLeft(now)} day${seasonDaysLeft(now) === 1 ? '' : 's'} left. Top 3 earn a badge.` : 'Highest level reached.'}</Text>
          </View>
        </View>
        <View style={s.modeRow}>
          {(['week', 'season', 'level'] as const).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} style={[s.modeBtn, mode === m && s.modeOn]}>
              <Text style={{ fontFamily: font.semibold, fontSize: 13, color: mode === m ? game.bg : game.dim }}>{m === 'week' ? 'This week' : m === 'season' ? 'Season' : 'All time'}</Text>
            </Pressable>))}
        </View>
        {board.length === 0 ? (
          <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim, marginTop: 16 }}>Nobody has joined yet. When friends share their {xpMode ? 'XP' : 'level'}, they show up here.</Text>
        ) : (
          <View style={s.podium}>
            {[1, 0, 2].map((i) => { const e = podium[i]; if (!e) return <View key={i} style={{ flex: 1 }} />;
              const h = e.place === 1 ? 92 : e.place === 2 ? 68 : 52;
              return (
                <Pressable key={e.id} style={{ flex: 1, alignItems: 'center' }} onPress={e.you ? undefined : () => onOpen(e.id)} accessibilityRole={e.you ? undefined : 'button'} accessibilityLabel={`Place ${e.place}, ${e.username}, ${e.value} ${unit}`}>
                  <View style={{ borderRadius: 30, borderWidth: 2, borderColor: MEDAL[e.place - 1] ?? game.line, padding: 2 }}><Avatar value={e.avatar} name={e.username} size={e.place === 1 ? 56 : 46} /></View>
                  <Text style={{ fontFamily: font.semibold, fontSize: 13, color: game.text, marginTop: 6 }} numberOfLines={1}>{e.you ? 'You' : e.username}</Text>
                  <Text style={{ fontFamily: font.display, fontSize: 16, color: MEDAL[e.place - 1] ?? game.text, fontVariant: ['tabular-nums'] }}>{e.value.toLocaleString()}{xpMode ? ' XP' : ''}</Text>
                  <LinearGradient colors={[(MEDAL[e.place - 1] ?? '#666') + 'CC', (MEDAL[e.place - 1] ?? '#666') + '33']} style={[s.step, { height: h }]}>
                    <Text style={{ fontFamily: font.display, fontSize: 22, color: game.bg }}>{e.place}</Text>
                  </LinearGradient>
                </Pressable>);
            })}
          </View>
        )}
        {rest.length > 0 && <View style={{ marginTop: 10 }}>{rest.map((e: Placed) => (
          <Pressable key={e.id} onPress={e.you ? undefined : () => onOpen(e.id)} style={[s.boardRow, e.you && s.boardYou]} accessibilityLabel={`Place ${e.place}, ${e.username}, ${e.value} ${unit}`}>
            <Text style={{ width: 28, fontFamily: font.display, fontSize: 15, color: game.dim, fontVariant: ['tabular-nums'] }}>{e.place}</Text>
            <Avatar value={e.avatar} name={e.username} size={32} />
            <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 15, color: game.text }} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            {e.level ? <RankBadge level={e.level} size={30} /> : null}
            <Text style={{ fontFamily: font.display, fontSize: 15, color: game.text, minWidth: 64, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{e.value.toLocaleString()}{xpMode ? ' XP' : ''}</Text>
          </Pressable>))}</View>}
        <Text style={{ fontFamily: font.medium, fontSize: 13, color: game.dim, marginTop: 14 }}>{boardLine(board, xpMode ? 'XP' : 'levels')}</Text>
      </GameCard>
      {!joined && <View style={{ marginTop: space.md }}>
        <Notice text={mode === 'week' ? 'You are not on the weekly leaderboard. Joining shares your weekly and total XP with friends who also joined. You can leave any time in Privacy.' : 'Your level is hidden from friends, so you are not on this board. You can share it in Privacy.'} tone="accent" icon="trophy-outline">
          {mode === 'week' && <Button label="Join the leaderboard" size="sm" variant="primary" onPress={busy ? undefined : onJoin} style={{ marginTop: 10 }} />}
        </Notice>
      </View>}
      <Text style={[type.small, { marginTop: space.md }]}>Only friends who chose to share appear. XP is never taken away, so rest days and quiet weeks never move anyone down a rank.</Text>
      {state.friends.length === 0 && <Button label="Add friends to compete" icon="person-add-outline" onPress={onAdd} style={{ marginTop: space.md }} />}
    </View>
  );
}

/* ---------------- pieces ---------------- */
const avatarFor = (v: string) => (/^[a-z-]{1,24}$/.test(v) ? v : 'flash');
const valueFor = (kind: ChallengeKind, data: any) => { const n = weekNumbers(data, Date.now()); return Math.min(kind === 'workouts' ? 21 : kind === 'sets' ? 400 : 210, kind === 'workouts' ? n.workouts : kind === 'sets' ? n.sets : n.habitCheckins); };
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

function Gate({ icon, title, text }: { icon: any; title: string; text: string }) {
  return <View style={s.page}><Empty icon={icon} title={title} body={text} /></View>;
}

function Setup({ data, busy, note, onSave }: { data: any; busy: boolean; note: string; onSave: (username: string, p: Privacy) => void }) {
  const [u, setU] = useState(suggestUsername(data.username || 'friend'));
  const [p, setP] = useState<Privacy>(DEFAULT_PRIVACY);
  const problem = validateUsername(u);
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Text style={[type.title, { fontSize: 20 }]}>Choose a friends username</Text>
      <Text style={[type.caption, { marginTop: 4, marginBottom: space.md }]}>Friends find you by this name. It can be different from the name in your profile.</Text>
      <Field label="Username" value={u} onChangeText={(t) => setU(t.toLowerCase())} autoCapitalize="none" autoCorrect={false} maxLength={20} error={u.length ? problem ?? undefined : undefined} />
      <PrivacySwitches p={p} setP={setP} />
      {note ? <View style={{ marginTop: space.md }}><Notice text={note} /></View> : null}
      <View style={{ marginTop: space.lg }}><PrimaryButton label={busy ? 'Saving…' : 'Save and continue'} onPress={!problem && !busy ? () => onSave(u.trim().toLowerCase(), p) : undefined} /></View>
    </ScrollView>
  );
}

function PrivacySwitches({ p, setP }: { p: Privacy; setP: (p: Privacy) => void }) {
  const row = (k: keyof Privacy, title: string, sub: string) => (
    <View style={s.switchRow}>
      <View style={{ flex: 1 }}><Text style={type.body}>{title}</Text><Text style={type.caption}>{sub}</Text></View>
      <Switch value={p[k]} onValueChange={(v) => setP({ ...p, [k]: v })} trackColor={{ true: colors.purpleFill, false: colors.surfaceHigher }} thumbColor={colors.text} accessibilityLabel={title} />
    </View>
  );
  return (<>
    <Heading title="What friends can see" style={{ marginTop: space.md }} />
    <Group>
      <Row icon="person-circle-outline" title="Username and avatar" subtitle="Always visible to friends" />
      {row('shareLevel', 'Level and rank', 'On by default')}
      {row('shareXp', 'XP and leaderboard', 'Total and weekly XP. Off by default')}
      {row('shareWorkouts', 'Workouts this week', 'Off by default')}
      {row('shareRecords', 'Personal records', 'Your best recorded sets. Off by default')}
    </Group>
    <Text style={[type.small, { marginTop: 8 }]}>Friends never see your journal, habits, profile details or individual workouts. People who are not your friends see nothing.</Text>
  </>);
}

function NudgeSwitch({ me }: { me: any }) {
  const [on, setOn] = useState(me.allowNudges !== false);
  return (
    <View style={[s.switchRow, { marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border }]}>
      <View style={{ flex: 1 }}><Text style={type.body}>Let friends nudge me</Text><Text style={type.caption}>A friend can send one "time for today's workout" a day.</Text></View>
      <Switch value={on} onValueChange={(v) => { setOn(v); setNudges(v).catch(() => setOn(!v)); }} trackColor={{ true: colors.ink, false: colors.surfaceHigher }} thumbColor="#FFFFFF" accessibilityLabel="Let friends nudge me" />
    </View>
  );
}

function PrivacyView({ me, busy, note, onBack, onSave, blocked, names, onUnblock }: { me: any; busy: boolean; note: string; onBack: () => void; onSave: (p: Privacy) => void; blocked: string[]; names: Record<string, string>; onUnblock: (id: string) => void }) {
  const [p, setP] = useState<Privacy>({ shareLevel: me.shareLevel, shareXp: me.shareXp, shareWorkouts: me.shareWorkouts, shareRecords: me.shareRecords });
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" title="Privacy" />
      <NudgeSwitch me={me} />
      <PrivacySwitches p={p} setP={setP} />
      {note ? <View style={{ marginTop: space.md }}><Notice text={note} tone="accent" /></View> : null}
      <View style={{ marginTop: space.lg }}><PrimaryButton label={busy ? 'Saving…' : 'Save'} onPress={busy ? undefined : () => onSave(p)} /></View>
      <Heading title="Blocked" style={{ marginTop: space.xl }} />
      {blocked.length === 0 ? <Text style={type.caption}>You have not blocked anyone.</Text> : (
        <Group>{blocked.map((id) => <Row key={id} title={names[id] ?? 'Blocked person'} right={<Button label="Unblock" size="sm" variant="ghost" disabled={busy} onPress={() => onUnblock(id)} />} />)}</Group>
      )}
    </ScrollView>
  );
}

function AddFriend({ me, invite, busy, note, onBack, onSend }: { me: any; invite: string | null; busy: boolean; note: string; onBack: () => void; onSend: (t: string) => void }) {
  const [text, setText] = useState(invite ?? '');
  const code = parseInvite(text);
  const valid = !!code || validateUsername(text) === null;
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onBack} backLabel="Friends" title="Add a friend" />
      <Field label="Their username or invite code" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} maxLength={60} placeholder="e.g. sam_lifts or AB12CD34"
        hint={code ? 'Invite code recognised.' : undefined} />
      {note ? <View style={{ marginBottom: space.md }}><Notice text={note} tone={/sent/i.test(note) ? 'success' : 'warning'} /></View> : null}
      <PrimaryButton label={busy ? 'Sending…' : 'Send friend request'} icon="person-add-outline" onPress={valid && !busy ? () => onSend(text) : undefined} />
      <Heading title="Your invite code" style={{ marginTop: space.xl }} />
      <View style={s.codeBox}>
        <Text style={s.code} selectable accessibilityLabel={`Your invite code ${me.inviteCode?.split('').join(' ')}`}>{me.inviteCode}</Text>
        <Text style={[type.caption, { marginTop: 4 }]}>Your username: {me.username}</Text>
      </View>
      <View style={{ marginTop: space.md }}>
        <Button label="Share invite" icon="share-social-outline" onPress={() => Share.share({ message: `Add me on FITSMEN: my username is ${me.username}, invite code ${me.inviteCode}. ${inviteLink(me.inviteCode)}` }).catch(() => undefined)} />
      </View>
      <Text style={[type.small, { marginTop: 8 }]}>Anyone with your code can send you a request. Nothing is shared until you accept.</Text>
    </ScrollView>
  );
}

function FriendView({ f, busy, note, unread, onChat, onBack, onCompare, onRemove, onBlock, onReport }: { f: Friend; busy: boolean; note: string; unread: number; onChat: () => void; onBack: () => void; onCompare: () => void; onRemove: () => void; onBlock: () => void; onReport: () => void }) {
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null);
  const st = f.stats;
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar value={f.avatar} name={f.username} size={72} ring={colors.purple} />
        <View style={{ flex: 1 }}>
          <Text style={type.display} numberOfLines={1}>{f.username}</Text>
          {f.level ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}><Pill label={`Rank ${rankNumber(f.level)}`} /><Text style={[type.label, { color: colors.purpleBright }]}>{f.rank}</Text></View> : <Text style={type.caption}>Level not shared</Text>}
        </View>
      </View>
      <View style={{ marginTop: space.lg }}><PrimaryButton label={unread ? `Message (${unread} new)` : 'Message'} icon="chatbubble-outline" onPress={onChat} /></View>
      <Group style={{ marginTop: space.lg }}>
        <Row icon="flash-outline" title="Total XP" value={st?.xp != null ? String(st.xp) : 'Not shared'} />
        <Row icon="barbell-outline" title="Workouts this week" value={st?.workouts != null ? String(st.workouts) : 'Not shared'} />
      </Group>
      <Heading title="Personal records" style={{ marginTop: space.lg }} />
      {st?.records?.length ? <Group>{st.records.map((r) => <Row key={r.name} title={r.name} value={fmtValue(r.value, r.unit)} />)}</Group> : <Text style={type.caption}>Not shared.</Text>}
      {note ? <View style={{ marginTop: space.md }}><Notice text={note} /></View> : null}
      <View style={{ marginTop: space.lg, gap: 10 }}>
        <Button label="Compare with me" icon="git-compare-outline" onPress={onCompare} />
        {confirm === null && <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button label="Remove friend" size="sm" onPress={() => setConfirm('remove')} />
          <Button label="Block" size="sm" variant="danger" onPress={() => setConfirm('block')} />
          <Button label="Report" size="sm" variant="ghost" onPress={onReport} />
        </View>}
        {confirm && <View style={s.confirm}>
          <Text style={type.title}>{confirm === 'remove' ? `Remove ${f.username}?` : `Block ${f.username}?`}</Text>
          <Text style={[type.caption, { marginVertical: 8 }]}>{confirm === 'remove' ? 'They will no longer see what you share. They are not told. You can add each other again later.' : 'You will both disappear for each other, including in challenges. They cannot find you or send requests. They are not told. You can unblock in Privacy.'}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label={confirm === 'remove' ? 'Remove' : 'Block'} size="sm" variant="danger" disabled={busy} onPress={confirm === 'remove' ? onRemove : onBlock} />
            <Button label="Cancel" size="sm" onPress={() => setConfirm(null)} />
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

function Compare({ f, onBack }: { f: Friend; onBack: () => void }) {
  const { data } = useStore();
  const now = Date.now(); const xp = xpTotal(data); const lv = levelInfo(xp).level; const mine = statsPayload(data, now);
  const st = f.stats;
  const theirRecords = new Map((st?.records ?? []).map((r) => [r.name, r]));
  const names = [...new Set([...mine.records.map((r) => r.name), ...theirRecords.keys()])].slice(0, 12);
  const line = (label: string, a: string, b: string) => (
    <View style={s.cmpRow} key={label}>
      <Text style={[type.caption, { flex: 1.2 }]}>{label}</Text>
      <Text style={[s.cmpVal]}>{a}</Text>
      <Text style={[s.cmpVal, b === 'Not shared' && { color: colors.textFaint, fontFamily: font.regular, fontSize: 13 }]}>{b}</Text>
    </View>
  );
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel={f.username} title="Compare" />
      <Text style={[type.caption, { marginBottom: space.md }]}>Everyone trains at their own pace. This is just for fun.</Text>
      <View style={s.cmpHead}><Text style={{ flex: 1.2 }} /><Text style={[type.label, s.cmpName]}>You</Text><Text style={[type.label, s.cmpName]} numberOfLines={1}>{f.username}</Text></View>
      <View style={s.cmpBox}>
        {line('Rank', String(rankNumber(lv)), f.level ? String(rankNumber(f.level)) : 'Not shared')}
        {line('Total XP', String(xp), st?.xp != null ? String(st.xp) : 'Not shared')}
        {line('Workouts this week', String(mine.workouts), st?.workouts != null ? String(st.workouts) : 'Not shared')}
        {names.map((n) => { const a = mine.records.find((r) => r.name === n); const b = theirRecords.get(n); return line(n, a ? fmtValue(a.value, a.unit) : '–', b ? fmtValue(b.value, b.unit) : st?.records ? '–' : 'Not shared'); })}
      </View>
      <Text style={[type.small, { marginTop: 10 }]}>Your numbers come from this phone. Theirs are what they chose to share this week.</Text>
    </ScrollView>
  );
}

function ReportView({ name, busy, note, onBack, onSend }: { name: string; busy: boolean; note: string; onBack: () => void; onSend: (c: string, d: string) => void }) {
  const [cat, setCat] = useState<string | null>(null); const [details, setDetails] = useState('');
  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <SubHeader onBack={onBack} backLabel={name} title={`Report ${name}`} />
      <Text style={[type.caption, { marginBottom: space.md }]}>If you feel unsafe, block them and talk to someone you trust.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.md }}>{REPORT_CATEGORIES.map(([k, l]) => <Chip key={k} label={l} on={cat === k} onPress={() => setCat(k)} />)}</View>
      <Field label="What happened (optional)" value={details} onChangeText={setDetails} multiline maxLength={500} />
      {note ? <View style={{ marginBottom: space.md }}><Notice text={note} tone={/Thanks/.test(note) ? 'success' : 'warning'} /></View> : null}
      <PrimaryButton label={busy ? 'Sending…' : 'Send report'} onPress={cat && !busy ? () => onSend(cat, details.trim()) : undefined} />
    </ScrollView>
  );
}

function NewChallenge({ friends, busy, note, onBack, onStart }: { friends: Friend[]; busy: boolean; note: string; onBack: () => void; onStart: (k: ChallengeKind, ids: string[]) => void }) {
  const [kind, setKind] = useState<ChallengeKind>('workouts'); const [ids, setIds] = useState<string[]>([]);
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < 9 ? [...ids, id] : ids);
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" title="New challenge" />
      <Text style={[type.caption, { marginBottom: space.md }]}>Runs until Sunday. It adds up what everyone does together. Nobody is ranked. In a squad raid, every set anyone finishes is a hit on the boss.</Text>
      <Group>{(Object.keys(KIND) as ChallengeKind[]).map((k) => (
        <Row key={k} icon={KIND[k].icon as any} title={KIND[k].title} onPress={() => setKind(k)}
          right={<Ionicons name={kind === k ? 'radio-button-on' : 'radio-button-off'} size={22} color={kind === k ? colors.purpleBright : colors.textFaint} />} />))}
      </Group>
      <Heading title="Who's in" style={{ marginTop: space.lg }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{friends.map((f) => <Chip key={f.id} label={f.username} on={ids.includes(f.id)} onPress={() => toggle(f.id)} />)}</View>
      {note ? <View style={{ marginTop: space.md }}><Notice text={note} /></View> : null}
      <View style={{ marginTop: space.lg }}><PrimaryButton label={busy ? 'Starting…' : 'Start challenge'} icon="flag-outline" onPress={ids.length && !busy ? () => onStart(kind, ids) : undefined} /></View>
    </ScrollView>
  );
}

export function ChallengeCard({ c, busy, onLeave, compact }: { c: Challenge; busy?: boolean; onLeave?: () => void; compact?: boolean }) {
  if (c.kind === 'raid') return <RaidCard c={c} busy={busy} onLeave={onLeave} compact={compact} />;
  const mine = c.entries.find((e) => e.you)?.value ?? 0;
  const top = Math.max(1, ...c.entries.map((e) => e.value));
  return (
    <View style={[s.chCard, compact && { marginBottom: 0 }]}>
      <LinearGradient pointerEvents="none" colors={['rgba(91,61,245,0.32)', 'transparent']} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={s.chIcon}><Ionicons name={KIND[c.kind].icon as any} size={18} color="#C9B8FF" /></View>
        <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 16, color: game.text }} numberOfLines={2}>{KIND[c.kind].title}</Text>
        {!c.active ? <Pill label="Finished" tone="neutral" /> : <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: game.dim }}>Ends Sunday</Text>}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 12 }}>
        <Text style={s.chTotal}>{c.total}</Text><Text style={{ fontFamily: font.medium, fontSize: 14, color: game.dim }}>{KIND[c.kind].unit} together</Text>
      </View>
      <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim, marginTop: 4 }}>{challengeLine(c.kind, c.total, mine, c.active, c.entries.length)}</Text>
      {!compact && <View style={{ marginTop: 14, gap: 10 }}>
        {c.entries.map((e) => (
          <View key={e.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar value={e.avatar} name={e.username} size={28} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.medium, fontSize: 14, color: game.text }} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: game.track, marginTop: 5, overflow: 'hidden' }}>
                {e.value > 0 && <LinearGradient colors={['#5B3DF5', '#B58CFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 4, width: `${(e.value / top) * 100}%` }} />}
              </View>
            </View>
            <Text style={{ fontFamily: font.display, fontSize: 15, color: game.text, minWidth: 24, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{e.value}</Text>
          </View>))}
      </View>}
      {onLeave && c.active && <Pressable onPress={busy ? undefined : onLeave} accessibilityRole="button" style={{ marginTop: 14, alignSelf: 'flex-start' }}><Text style={{ fontFamily: font.semibold, fontSize: 14, color: '#C9B8FF' }}>Leave challenge</Text></Pressable>}
    </View>
  );
}

/** Co-op squad raid: the squad's sets this week are hits on one boss. HP bar, who helped (alphabetical), and the win. */
function RaidCard({ c, busy, onLeave, compact }: { c: Challenge; busy?: boolean; onLeave?: () => void; compact?: boolean }) {
  const boss = bossFor(c.id);
  const r = raidState(c.total, c.entries.length, c.hp, c.defeatedAt);
  const mine = c.entries.find((e) => e.you)?.value ?? 0;
  const shake = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => { if (r.down) return; Animated.loop(Animated.sequence([Animated.timing(shake, { toValue: 1, duration: 1400, useNativeDriver: true }), Animated.timing(shake, { toValue: 0, duration: 1400, useNativeDriver: true })])).start(); }, [r.down]);
  return (
    <View style={[s.chCard, compact && { marginBottom: 0 }]}>
      <LinearGradient pointerEvents="none" colors={r.down ? ['rgba(22,163,122,0.45)', 'transparent'] : ['rgba(236,72,153,0.35)', 'rgba(91,61,245,0.2)', 'transparent']} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={s.chIcon}><Ionicons name="flame" size={18} color="#FFB4D6" /></View>
        <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 16, color: game.text }}>Squad raid</Text>
        {r.down ? <Pill label="Boss down" tone="success" /> : !c.active ? <Pill label="Finished" tone="neutral" /> : <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: game.dim }}>Ends Sunday</Text>}
      </View>
      <View style={{ alignItems: 'center', marginTop: 14 }}>
        <Animated.Text style={{ fontSize: 64, opacity: r.down ? 0.35 : 1, transform: [{ translateY: shake.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }, { rotate: r.down ? '90deg' : '0deg' }] }} allowFontScaling={false}>{boss.art}</Animated.Text>
        <Text style={{ fontFamily: font.display, fontSize: 22, color: game.text, marginTop: 4 }}>{boss.name}</Text>
        <View style={{ alignSelf: 'stretch', height: 14, borderRadius: 7, backgroundColor: game.track, marginTop: 10, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: r.max, now: r.left }}>
          {r.left > 0 && <LinearGradient colors={['#EC4899', '#F43F5E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 14, width: `${(r.left / r.max) * 100}%` }} />}
        </View>
        <Text style={{ fontFamily: font.semibold, fontSize: 13, color: game.dim, marginTop: 6, fontVariant: ['tabular-nums'] }}>{r.down ? 'Defeated' : `${r.left} / ${r.max} HP`}</Text>
      </View>
      <Text style={{ fontFamily: font.regular, fontSize: 14, color: game.dim, marginTop: 10, textAlign: 'center' }}>{raidLine(c.total, c.entries.length, mine, c.active, c.hp, c.defeatedAt)}</Text>
      {!compact && <View style={{ marginTop: 14, gap: 8 }}>
        <Text style={{ fontFamily: font.semibold, fontSize: 13, color: game.dim }}>The squad</Text>
        {c.entries.map((e) => (
          <View key={e.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar value={e.avatar} name={e.username} size={28} />
            <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 14, color: game.text }} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            <Text style={{ fontFamily: font.display, fontSize: 15, color: e.value ? '#FFB4D6' : game.dim, fontVariant: ['tabular-nums'] }}>{e.value ? `${e.value} hits` : 'resting'}</Text>
          </View>))}
      </View>}
      {onLeave && c.active && <Pressable onPress={busy ? undefined : onLeave} accessibilityRole="button" style={{ marginTop: 14, alignSelf: 'flex-start' }}><Text style={{ fontFamily: font.semibold, fontSize: 14, color: '#C9B8FF' }}>Leave the squad</Text></Pressable>}
    </View>
  );
}

/** What you and your friends have been doing: finished workouts (only if shared), new records and duel wins. */
function Feed({ state, me, onAdd }: { state: FriendsState; me: NonNullable<FriendsState['me']>; onAdd: () => void }) {
  const lines = feedLines(state.feed ?? [], me, state.friends, Date.now());
  // Cheers change on screen straight away; the server is told in the background (and the change is undone if it says no).
  const [local, setLocal] = React.useState<CheerRowT[]>(state.cheers ?? []);
  React.useEffect(() => { setLocal(state.cheers ?? []); }, [state.cheers]);
  const counts = cheerCounts(local, me.id);
  const cheer = (id: number, kind: string) => {
    const on = counts.get(id)?.mine.has(kind);
    const next = on ? local.filter((r) => !(r.activity_id === id && r.user_id === me.id && r.kind === kind)) : [...local, { activity_id: id, user_id: me.id, kind }];
    setLocal(next);
    call('cheer', { activityId: id, kind }).catch(() => setLocal(local));
  };
  if (!lines.length) return (
    <Empty icon="pulse-outline" title="Nothing here yet" body={state.friends.length ? 'Finished workouts, new records and duel wins from you and your friends show up here.' : 'Add friends to see their workouts, records and duel wins here.'}>
      {state.friends.length === 0 && <Button label="Add a friend" icon="person-add-outline" onPress={onAdd} />}
    </Empty>
  );
  return (<>
    <Group>{lines.map((l) => (
      <View key={l.id} style={s.feedRow}>
        <Avatar value={l.avatar} name={l.who} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={type.body} numberOfLines={2}><Text style={{ fontFamily: font.semibold }}>{l.who}</Text> {l.text}</Text>
          <Text style={type.small}>{l.when}</Text>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            {CHEERS.map(([kind, emoji, label]) => {
              const n = counts.get(l.id)?.counts[kind] ?? 0; const mineOn = counts.get(l.id)?.mine.has(kind);
              if (l.you && !n) return null;   // your own post: only show cheers you got
              return (
                <Pressable key={kind} disabled={l.you} onPress={() => cheer(l.id, kind)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${label}, ${n}`}
                  style={[s.cheer, mineOn && s.cheerOn]}>
                  <Text style={{ fontSize: 14 }} allowFontScaling={false}>{emoji}</Text>
                  {n > 0 && <Text style={{ fontFamily: font.semibold, fontSize: 12.5, color: mineOn ? colors.purple : colors.textDim }}>{n}</Text>}
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[s.feedIcon, { backgroundColor: l.icon === 'trophy' ? colors.tint : l.icon === 'flash' || l.icon === 'flame' ? colors.successSoft : colors.surfaceHigher }]}>
          <Ionicons name={l.icon} size={16} color={l.icon === 'trophy' ? colors.purple : l.icon === 'flash' ? colors.success : colors.textDim} />
        </View>
      </View>))}
    </Group>
    <Text style={[type.small, { marginTop: space.sm }]}>Tap 🔥 💪 👏 to cheer a friend. Workouts show here only for people who share them (Privacy). Records, duel wins and raid wins are always shared with friends.</Text>
  </>);
}

const s = StyleSheet.create({
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.semibold, fontSize: 11, color: '#FFFFFF' },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  day: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: 10, borderRadius: 999, backgroundColor: 'rgba(255,200,87,0.18)' },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.md, paddingVertical: 12 },
  cheer: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 9, borderRadius: 999, backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border },
  cheerOn: { backgroundColor: colors.tint, borderColor: colors.purple },
  feedIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  page: { paddingHorizontal: 20, paddingTop: space.sm, paddingBottom: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: space.md, paddingBottom: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 60 },
  codeBox: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  code: { fontFamily: font.display, fontSize: 32, letterSpacing: 3, color: colors.text, fontVariant: ['tabular-nums'] },
  confirm: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(180,35,24,0.3)' },
  cmpHead: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 6 },
  cmpName: { flex: 1, textAlign: 'right', color: colors.textDim },
  cmpBox: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 4 },
  cmpRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderStrong },
  cmpVal: { flex: 1, textAlign: 'right', fontFamily: font.displayMedium, fontSize: 18, color: colors.text },
  chCard: { backgroundColor: game.bg, borderRadius: radius.lg, padding: space.md, marginBottom: space.md, overflow: 'hidden' },
  chIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 64, paddingVertical: 10 },
  modeRow: { flexDirection: 'row', gap: 6, marginTop: 14, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 999, padding: 4, alignSelf: 'flex-start' },
  modeBtn: { paddingHorizontal: 14, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: '#FFFFFF' },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 18 },
  step: { width: '100%', marginTop: 8, borderTopLeftRadius: 10, borderTopRightRadius: 10, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 6 },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(255,255,255,0.03)', marginBottom: 8 },
  boardYou: { backgroundColor: 'rgba(139,108,255,0.14)', borderColor: '#8B6CFF' },
  chTotal: { fontFamily: font.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.5, color: game.text, fontVariant: ['tabular-nums'] },
});

/* ---------------- This week: who trained which day, and nudges ---------------- */
const DAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
function DayDot({ m, letter }: { m: DayMark; letter: string }) {
  const bg = m === 'done' ? '#3DDC84' : m === 'missed' ? 'rgba(255,255,255,0.08)' : 'transparent';
  return (
    <View style={[s.day, { backgroundColor: bg, borderWidth: m === 'today' || m === 'future' ? 1.5 : 0, borderColor: m === 'today' ? '#FFC857' : 'rgba(255,255,255,0.2)' }]}
      accessibilityLabel={`${letter}: ${m === 'done' ? 'trained' : m === 'missed' ? 'no workout' : m === 'today' ? 'today, not yet' : 'to come'}`}>
      {m === 'done' ? <Ionicons name="checkmark" size={15} color="#0E0E14" /> : m === 'missed' ? <Ionicons name="close" size={13} color="rgba(255,255,255,0.35)" /> : <Text style={{ fontFamily: font.semibold, fontSize: 11, color: m === 'today' ? '#FFC857' : 'rgba(255,255,255,0.45)' }}>{letter}</Text>}
    </View>
  );
}
function WeekCard({ state, data, busy, onNudge }: { state: FriendsState; data: any; busy: boolean; onNudge: (f: Friend) => void }) {
  const now = new Date(), monday = mondayOf(now), today = localDay(now);
  const dayList = state.days ?? [];
  const myDays = [...new Set([...dayList.filter((d) => d.userId === state.me!.id).map((d) => d.day), ...data.workouts.filter((w: any) => w.status === 'completed').map((w: any) => w.date)])];
  const people: { f: Friend | null; name: string; avatar: string; days: string[] | null }[] = [
    { f: null, name: 'You', avatar: state.me!.avatar, days: myDays },
    ...state.friends.map((f) => ({ f, name: f.username, avatar: f.avatar, days: f.shareWorkouts ? dayList.filter((d) => d.userId === f.id).map((d) => d.day) : null })),
  ];
  const todayIdx = (now.getDay() + 6) % 7;
  return (
    <GameCard style={{ marginBottom: space.md }}>
      <Text style={{ fontFamily: font.display, fontSize: 18, color: game.text }}>This week</Text>
      <Text style={{ fontFamily: font.regular, fontSize: 13, color: game.dim, marginTop: 2 }}>Who trained which day. Nudge a friend who hasn't trained yet today.</Text>
      <View style={[s.weekRow, { paddingBottom: 0 }]}>
        <View style={{ width: 96 }} />
        {DAY_LETTER.map((l, i) => <Text key={i} style={{ width: 26, textAlign: 'center', fontFamily: font.semibold, fontSize: 11, color: i === todayIdx ? '#FFC857' : game.dim }}>{l}</Text>)}
      </View>
      {people.map((p) => {
        const marks = p.days ? weekMarks(p.days, monday, today) : null;
        const nudged = !!p.f && (state.nudgesSent ?? []).some((n) => n.to === p.f!.id && n.day === today);
        const can = !!p.f && canNudge(marks?.[todayIdx], nudged, p.f.allowNudges !== false);
        return (
          <View key={p.f?.id ?? 'me'} style={s.weekRow}>
            <View style={{ width: 96, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Avatar value={p.avatar} name={p.name} size={26} />
              <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 13.5, color: game.text }} numberOfLines={1}>{p.name}</Text>
            </View>
            {marks ? marks.map((m, i) => <DayDot key={i} m={m} letter={DAY_LETTER[i]} />) : <Text style={{ flex: 1, fontFamily: font.regular, fontSize: 12.5, color: game.dim }}>Doesn't share workouts</Text>}
            {p.f && (nudged ? <Text style={{ fontFamily: font.medium, fontSize: 12, color: game.dim, marginLeft: 'auto' }}>Nudged</Text>
              : can ? <Pressable onPress={busy ? undefined : () => onNudge(p.f!)} style={[s.nudge, { marginLeft: 'auto' }]} accessibilityRole="button" accessibilityLabel={`Nudge ${p.name}`}>
                  <Ionicons name="hand-left" size={14} color="#FFC857" /><Text style={{ fontFamily: font.semibold, fontSize: 12.5, color: '#FFC857' }}>Nudge</Text>
                </Pressable> : null)}
          </View>
        );
      })}
      {!state.me!.shareWorkouts && <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: game.dim, marginTop: 6 }}>Your friends can't see your days yet. Turn on "Workouts" in What friends can see (the shield, top right).</Text>}
    </GameCard>
  );
}

/* ---------------- Notifications ---------------- */
function NotificationsView({ state, onBack }: { state: FriendsState; onBack: () => void }) {
  const list = state.notifications ?? [];
  const ago = (at: string) => { const m = Math.round((Date.now() - Date.parse(at)) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" title="Notifications" />
      {list.length === 0 ? <Empty icon="notifications-outline" title="Nothing yet" body="Friend requests, accepted requests, nudges, cheers, duels and raids show up here." />
        : <Group>{list.map((n) => (
          <View key={n.id} style={[s.feedRow, !n.read && { backgroundColor: colors.tint }]}>
            <View style={[s.feedIcon, { backgroundColor: colors.surfaceHigher }]}><Ionicons name={(NOTIF_ICON[n.kind] ?? 'notifications') as any} size={16} color={colors.purple} /></View>
            <View style={{ flex: 1 }}><Text style={type.body}>{n.body}</Text><Text style={type.small}>{ago(n.at)}</Text></View>
          </View>))}</Group>}
    </ScrollView>
  );
}
