import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Screen, Button, PrimaryButton, IconButton, Group, Row, Avatar, Empty, Notice, Field, Chip, Segmented, Heading, SubHeader, Pill } from '../components/ui';
import { colors, font, radius, space, type } from '../theme';
import { useStore } from '../store';
import { supabase } from '../lib/supabase';
import { call, loadState, syncMine, readCache, writeCache, FriendsError, type FriendsState, type Friend, type Challenge } from '../lib/friendsApi';
import { DEFAULT_PRIVACY, KIND, challengeLine, errorText, inviteLink, parseInvite, statsPayload, suggestUsername, validateUsername, weekNumbers, type ChallengeKind, type Privacy } from '../lib/friendsLogic';
import { levelInfo, xpTotal } from '../lib/progress';
import { fmtValue } from '../lib/records';

type Tab = 'friends' | 'requests' | 'challenges';
type View_ = { v: 'main' } | { v: 'add' } | { v: 'privacy' } | { v: 'friend'; id: string } | { v: 'compare'; id: string } | { v: 'report'; id: string; name: string } | { v: 'newChallenge' };
const REPORT_CATEGORIES: [string, string][] = [['harassment', 'Bullying or harassment'], ['inappropriate_name', 'Inappropriate name or avatar'], ['spam', 'Spam'], ['other', 'Something else']];
const BLOCKED_NAMES = 'fitsmen:friends:blocked-names';

export default function FriendsHub({ visible, onClose, invite }: { visible: boolean; onClose: () => void; invite?: string | null }) {
  const { data, session } = useStore();
  const uid = session?.user.id ?? null;
  const [state, setState] = useState<FriendsState | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tab, setTab] = useState<Tab>('friends');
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
    } catch (e) {
      if (alive.current) setErr(e instanceof FriendsError ? e.kind : 'server');
    } finally { if (alive.current) setLoading(false); }
  }, [uid, data]);

  useEffect(() => {
    if (!visible || !uid) return;
    setView(invite ? { v: 'add' } : { v: 'main' }); setNote('');
    readCache(uid).then((c) => { if (c && alive.current) setState(c); });
    AsyncStorage.getItem(BLOCKED_NAMES).then((r) => r && alive.current && setBlockedNames(JSON.parse(r))).catch(() => {});
    refresh(true);
  }, [visible, uid]);

  /** Runs one server action with a busy lock; shows its error inline; reloads on success. */
  const act = async (fn: () => Promise<unknown>, done?: string, after?: () => void) => {
    if (busy) return;
    setBusy(true); setNote('');
    try { await fn(); if (done) setNote(done); after?.(); await refresh(); }
    catch (e) { setNote(errorText(e instanceof FriendsError ? e.kind : 'server')); }
    finally { if (alive.current) setBusy(false); }
  };

  const back = () => { setNote(''); setView({ v: 'main' }); };
  const onRequestClose = () => (view.v === 'main' ? onClose() : view.v === 'compare' || view.v === 'report' ? setView({ v: 'friend', id: view.id }) : back());
  const friend = (id: string) => state?.friends.find((f) => f.id === id) ?? null;
  const me = state?.me ?? null;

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
    else if (view.v === 'privacy') body = <PrivacyView me={me} busy={busy} note={note} onBack={back} blocked={state.blocked} names={blockedNames}
      onSave={(p) => act(() => call('setProfile', { username: me.username, avatar: me.avatar, border: me.border, ...p }).then(() => call('publishStats', statsPayload(data, Date.now()))), 'Saved. Friends now see only what you chose.')}
      onUnblock={(id) => act(() => call('unblock', { userId: id }), 'Unblocked. They are not your friend again unless one of you sends a new request.')} />;
    else if (view.v === 'friend' && friend(view.id)) {
      const f = friend(view.id)!;
      body = <FriendView f={f} busy={busy} note={note} onBack={back} onCompare={() => setView({ v: 'compare', id: f.id })} onReport={() => setView({ v: 'report', id: f.id, name: f.username })}
        onRemove={() => act(() => call('remove', { userId: f.id }), `${f.username} is no longer on your friends list.`, back)}
        onBlock={() => act(async () => { await call('block', { userId: f.id }); const n = { ...blockedNames, [f.id]: f.username }; setBlockedNames(n); await AsyncStorage.setItem(BLOCKED_NAMES, JSON.stringify(n)); }, `${f.username} is blocked. They cannot see you or contact you.`, back)} />;
    }
    else if (view.v === 'compare' && friend(view.id)) body = <Compare f={friend(view.id)!} onBack={() => setView({ v: 'friend', id: view.id })} />;
    else if (view.v === 'report') body = <ReportView name={view.name} busy={busy} note={note} onBack={() => setView(friend(view.id) ? { v: 'friend', id: view.id } : { v: 'main' })}
      onSend={(category, details) => act(() => call('report', { userId: view.id, category, details }), 'Thanks. The report is saved for whoever runs this FITSMEN server to review. You can also block them.')} />;
    else if (view.v === 'newChallenge') body = <NewChallenge friends={state.friends} busy={busy} note={note} onBack={back}
      onStart={(kind, ids) => act(async () => { const r = await call<{ id: string }>('createChallenge', { kind, friendIds: ids }); await call('challengeProgress', { challengeId: r.id, value: valueFor(kind, data) }); }, 'Challenge started. It runs until Sunday.', () => { setTab('challenges'); back(); })} />;
    else body = (
      <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => refresh(true)} tintColor={colors.purple} colors={[colors.purple]} />}>
        <View style={{ marginBottom: space.md }}><Segmented options={[['friends', `Friends (${state.friends.length})`], ['requests', `Requests${state.incoming.length ? ` (${state.incoming.length})` : ''}`], ['challenges', 'Challenges']]} value={tab} onChange={(t) => { setTab(t); setNote(''); }} /></View>
        {err ? <View style={{ marginBottom: space.md }}><Notice text={`${errorText(err)} Showing what was loaded ${ago(state.loadedAt)}.`}><Button label="Try again" size="sm" variant="ghost" icon="refresh" onPress={() => refresh(true)} style={{ marginTop: 6 }} /></Notice></View> : null}
        {note ? <View style={{ marginBottom: space.md }}><Notice text={note} tone="accent" /></View> : null}

        {tab === 'friends' && (state.friends.length === 0 ? (
          <Empty icon="people-outline" title="No friends yet" body="Add friends by username or send them your invite code. Friends only see what you choose to share.">
            <Button label="Add a friend" icon="person-add-outline" onPress={() => setView({ v: 'add' })} />
          </Empty>
        ) : (
          <Group>{state.friends.map((f) => (
            <Row key={f.id} title={f.username} subtitle={f.level ? `Level ${f.level}${f.rank ? `, ${f.rank}` : ''}` : 'Level not shared'} onPress={() => setView({ v: 'friend', id: f.id })}
              right={<View style={{ marginRight: 2 }}><Avatar value={f.avatar} name={f.username} size={36} /></View>} />))}
          </Group>
        ))}

        {tab === 'requests' && (<>
          {state.incoming.length === 0 && state.outgoing.length === 0 && <Empty icon="mail-outline" title="No requests" body="Friend requests you send or receive show up here." />}
          {state.incoming.length > 0 && <><Heading title="Asking to be your friend" /><Group>{state.incoming.map((r) => (
            <View key={r.id} style={s.reqRow}>
              <Avatar value={r.user?.avatar ?? 'person'} name={r.user?.username} size={40} />
              <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>{r.user?.username ?? 'Someone'}</Text>
              <Button label="Accept" size="sm" variant="primary" disabled={busy} onPress={() => act(() => call('respond', { requestId: r.id, accept: true }), `You and ${r.user?.username ?? 'they'} are now friends.`)} />
              <Button label="Decline" size="sm" disabled={busy} onPress={() => act(() => call('respond', { requestId: r.id, accept: false }), 'Declined. They are not told why.')} />
            </View>))}</Group></>}
          {state.outgoing.length > 0 && <><Heading title="Waiting for an answer" style={{ marginTop: space.lg }} /><Group>{state.outgoing.map((r) => (
            <Row key={r.id} title={r.user?.username ?? 'Pending request'} subtitle="Sent" right={<Button label="Cancel" size="sm" variant="ghost" disabled={busy} onPress={() => act(() => call('remove', { userId: r.userId }), 'Request cancelled.')} />} />))}</Group></>}
        </>)}

        {tab === 'challenges' && (<>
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
    <Modal visible={visible} animationType="slide" onRequestClose={onRequestClose}>
      <Screen><SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {view.v === 'main' && <View style={s.header}>
          <Text style={[type.display, { flex: 1 }]}>Friends</Text>
          {me && <IconButton icon="shield-checkmark-outline" label="What friends can see" onPress={() => setView({ v: 'privacy' })} />}
          {me && <IconButton icon="person-add-outline" label="Add a friend" onPress={() => setView({ v: 'add' })} />}
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>}
        {body}
      </SafeAreaView></Screen>
    </Modal>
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
      {row('shareXp', 'Total XP', 'Off by default')}
      {row('shareWorkouts', 'Workouts this week', 'Off by default')}
      {row('shareRecords', 'Personal records', 'Your best recorded sets. Off by default')}
    </Group>
    <Text style={[type.small, { marginTop: 8 }]}>Friends never see your journal, habits, profile details or individual workouts. People who are not your friends see nothing.</Text>
  </>);
}

function PrivacyView({ me, busy, note, onBack, onSave, blocked, names, onUnblock }: { me: any; busy: boolean; note: string; onBack: () => void; onSave: (p: Privacy) => void; blocked: string[]; names: Record<string, string>; onUnblock: (id: string) => void }) {
  const [p, setP] = useState<Privacy>({ shareLevel: me.shareLevel, shareXp: me.shareXp, shareWorkouts: me.shareWorkouts, shareRecords: me.shareRecords });
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" title="Privacy" />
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

function FriendView({ f, busy, note, onBack, onCompare, onRemove, onBlock, onReport }: { f: Friend; busy: boolean; note: string; onBack: () => void; onCompare: () => void; onRemove: () => void; onBlock: () => void; onReport: () => void }) {
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null);
  const st = f.stats;
  return (
    <ScrollView contentContainerStyle={s.page}>
      <SubHeader onBack={onBack} backLabel="Friends" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar value={f.avatar} name={f.username} size={72} ring={colors.purple} />
        <View style={{ flex: 1 }}>
          <Text style={type.display} numberOfLines={1}>{f.username}</Text>
          {f.level ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}><Pill label={`Level ${f.level}`} /><Text style={[type.label, { color: colors.purpleBright }]}>{f.rank}</Text></View> : <Text style={type.caption}>Level not shared</Text>}
        </View>
      </View>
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
        {line('Level', String(lv), f.level ? String(f.level) : 'Not shared')}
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
      <Text style={[type.caption, { marginBottom: space.md }]}>Runs until Sunday. It adds up what everyone does together. Nobody is ranked.</Text>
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
  const mine = c.entries.find((e) => e.you)?.value ?? 0;
  return (
    <View style={[s.chCard, compact && { marginBottom: 0 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={s.chIcon}><Ionicons name={KIND[c.kind].icon as any} size={18} color={colors.purpleBright} /></View>
        <Text style={[type.title, { flex: 1 }]} numberOfLines={2}>{KIND[c.kind].title}</Text>
        {!c.active && <Pill label="Finished" tone="neutral" />}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 12 }}>
        <Text style={s.chTotal}>{c.total}</Text><Text style={type.caption}>{KIND[c.kind].unit} together</Text>
      </View>
      <Text style={[type.caption, { marginTop: 4 }]}>{challengeLine(c.kind, c.total, mine, c.active, c.entries.length)}</Text>
      {!compact && <View style={{ marginTop: 12, gap: 8 }}>
        {c.entries.map((e) => (
          <View key={e.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar value={e.avatar} name={e.username} size={28} />
            <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>{e.you ? `${e.username} (you)` : e.username}</Text>
            <Text style={type.label}>{e.value}</Text>
          </View>))}
      </View>}
      {onLeave && c.active && <Button label="Leave challenge" size="sm" variant="ghost" disabled={busy} onPress={onLeave} style={{ marginTop: 8 }} />}
    </View>
  );
}

const s = StyleSheet.create({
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
  chCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.md },
  chIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' },
  chTotal: { fontFamily: font.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
});
