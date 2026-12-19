import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Card, Chip, Pill, PrimaryButton, Button } from '../components/ui';
import { colors, space, type } from '../theme';
import { useStore } from '../store';
import { NAMES, PREVIEW, clean, pickVoices } from '../lib/voice';
import { listVoices, speak, speechAvailable, stopSpeaking } from '../lib/speak';
import { buildExport } from '../lib/privacy';
import { deleteAccount, deleteCloudRow, shareFile, wipeLocal, writeExportFile } from '../lib/dataControl';
import { supabase } from '../lib/supabase';

export function VoicePanel() {
  const { data, set } = useStore(); const v = clean(data.voice);
  const [voices, setVoices] = useState<{ identifier: string; name: string; language: string }[]>([]); const [speaking, setSpeaking] = useState(false);
  useEffect(() => { listVoices().then((a) => setVoices(pickVoices(a, 'en'))); return () => stopSpeaking(); }, []);
  const upd = (p: Partial<typeof v>) => set({ voice: clean({ ...v, ...p }) });
  if (!speechAvailable()) return <Card><Text style={type.body}>Speech is not available in this build. The development build includes it.</Text></Card>;
  return (
    <View>
      <Text style={type.caption}>Your coach can read replies and short workout lines aloud using your phone's own text-to-speech. It is free, can work offline, and uses your phone's media volume and settings. Nothing is recorded or sent anywhere.</Text>
      <Card style={{ marginTop: space.md }}>
        <Text style={type.title}>Coach voice</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Chip label="On" on={v.enabled} onPress={() => upd({ enabled: true })} /><Chip label="Off" on={!v.enabled} onPress={() => { stopSpeaking(); upd({ enabled: false }); }} /></View>
        <Text style={[type.caption, { marginTop: 8 }]}>When it is on, each coach reply has a speaker button. It never speaks on its own unless you choose that below.</Text>
      </Card>
      {v.enabled && (<View>
        <Card style={{ marginTop: 10 }}>
          <Text style={type.title}>Speak automatically</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <Chip label="New coach replies" on={v.autoSpeak} onPress={() => upd({ autoSpeak: !v.autoSpeak })} />
            <Chip label="Workout lines" on={v.workoutLines} onPress={() => upd({ workoutLines: !v.workoutLines })} />
          </View>
          <Text style={[type.caption, { marginTop: 8 }]}>Workout lines are short encouragements between sets and at the end.</Text>
        </Card>
        <Card style={{ marginTop: 10 }}>
          <Text style={type.title}>Voice</Text>
          <Text style={[type.caption, { marginTop: 4 }]}>Your coach style ({NAMES[data.coach]}) changes the pitch and pace of whichever voice you pick.</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <Chip label="Phone default" on={!v.voiceId} onPress={() => upd({ voiceId: undefined })} />
            {voices.map((x) => <Chip key={x.identifier} label={x.name.length > 22 ? x.name.slice(0, 22) + '…' : x.name} on={v.voiceId === x.identifier} onPress={() => upd({ voiceId: x.identifier })} />)}
          </View>
          {voices.length === 0 && <Text style={[type.caption, { marginTop: 8 }]}>No extra voices were found. In your phone's settings you can install more under Text-to-speech.</Text>}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}><Button size="sm" label="Volume down" onPress={() => upd({ volume: v.volume - 0.2 })} /><Button size="sm" label="Volume up" onPress={() => upd({ volume: v.volume + 0.2 })} /><Pill label={`${Math.round(v.volume * 100)}%`} /></View>
        </Card>
        <View style={{ marginTop: space.md, gap: 10 }}>
          <PrimaryButton label={speaking ? 'Playing…' : `Preview the ${NAMES[data.coach]} voice`} onPress={() => { setSpeaking(true); if (!speak(PREVIEW[data.coach], { ...v, enabled: true }, data.coach, () => setSpeaking(false))) setSpeaking(false); }} />
          <View style={{ alignItems: 'flex-start' }}><Button size="sm" label="Stop speaking" onPress={() => { stopSpeaking(); setSpeaking(false); }} /></View>
        </View>
      </View>)}
    </View>
  );
}

export function DataPanel() {
  const { data, set, session, resetAll, signOut, cloud } = useStore();
  const [msg, setMsg] = useState(''); const [step, setStep] = useState<'' | 'local' | 'cloud' | 'account'>(''); const [busy, setBusy] = useState(false);
  const signed = !!session && !!supabase;
  const finish = (m: string) => { setMsg(m); setStep(''); setBusy(false); };
  const doExport = async () => {
    setBusy(true); const f = await writeExportFile(buildExport(data, { email: session?.user.email, exportedAt: Date.now() }));
    if (!f.ok) return finish(f.message); const r = await shareFile(f.uri); finish(r.ok ? 'Your export is ready. Keep the file private: it can include your journal.' : r.message);
  };
  // Signing out as well stops sync from immediately downloading the cloud copy back onto the phone.
  const wipe = async () => { setBusy(true); const r = await wipeLocal(); if (!r.ok) return finish(r.message); resetAll(); if (signed) await signOut(); finish(signed ? 'All FITSMEN data on this phone was deleted and you were logged out. Your cloud copy was not touched: log in again to restore it, or delete it below first.' : 'All FITSMEN data on this phone was deleted.'); };
  return (
    <View>
      <Card>
        <Text style={type.title}>Where your data is</Text>
        <Text style={[type.caption, { marginTop: 6 }]}>{signed ? `Signed in as ${session!.user.email}. ` : 'No account: everything stays on this phone only. '}{cloud}</Text>
        {signed && <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><Chip label="Cloud sync on" on={data.cloudSync} onPress={() => set({ cloudSync: true })} /><Chip label="Cloud sync off" on={!data.cloudSync} onPress={() => set({ cloudSync: false })} /></View>}
        <Text style={[type.caption, { marginTop: 8 }]}>If cloud sync fails, your data is kept on this phone and nothing is deleted. The status above only says "synced" after the cloud confirmed it.</Text>
      </Card>
      <Card style={{ marginTop: 10 }}>
        <Text style={type.title}>Export my data</Text>
        <Text style={[type.caption, { marginVertical: 6 }]}>A complete copy of your profile, workouts, habits and journal as a file you can keep or share. It contains no passwords.</Text>
        <Button size="sm" label={busy ? 'Working…' : 'Export'} onPress={busy ? undefined : doExport} />
      </Card>
      <Card style={{ marginTop: 10, borderColor: colors.warning + '66' }}>
        <Text style={type.title}>Delete my data</Text>
        {step === 'local' ? (<View style={{ marginTop: 8 }}><Text style={type.caption}>This erases everything on this phone: profile, workouts, habits, journal, chats and reminders. It cannot be undone. Export first if you might want it.</Text><View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Yes, delete it" onPress={wipe} /><Button size="sm" label="Cancel" onPress={() => setStep('')} /></View></View>)
          : <View style={{ marginTop: 8, alignItems: 'flex-start' }}><Button size="sm" variant="danger" label="Delete data on this phone" onPress={() => setStep('local')} /></View>}
        {signed && (step === 'cloud' ? (<View style={{ marginTop: 12 }}><Text style={type.caption}>This deletes your saved copy in the cloud and turns cloud sync off. Data on this phone stays.</Text><View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Yes, delete cloud copy" onPress={async () => { setBusy(true); const r = await deleteCloudRow(session!.user.id); if (r.ok) { set({ cloudSync: false }); finish('Your cloud copy was deleted and sync is off.'); } else finish(r.message); }} /><Button size="sm" label="Cancel" onPress={() => setStep('')} /></View></View>)
          : <View style={{ marginTop: 12, alignItems: 'flex-start' }}><Button size="sm" variant="danger" label="Delete my cloud copy" onPress={() => setStep('cloud')} /></View>)}
        {signed && (step === 'account' ? (<View style={{ marginTop: 12 }}><Text style={type.caption}>This permanently deletes your account and your cloud data, and logs you out. Data on this phone stays unless you delete it too.</Text><View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button size="sm" variant="danger" label="Yes, delete my account" onPress={async () => { setBusy(true); const r = await deleteAccount(); if (r.ok) { await signOut(); finish('Your account was deleted.'); } else finish(r.message); }} /><Button size="sm" label="Cancel" onPress={() => setStep('')} /></View></View>)
          : <View style={{ marginTop: 12, alignItems: 'flex-start' }}><Button size="sm" variant="danger" label="Delete my account" onPress={() => setStep('account')} /></View>)}
      </Card>
      {msg ? <Text style={[type.caption, { color: colors.text, marginTop: 12 }]} accessibilityLiveRegion="polite">{msg}</Text> : null}
      <Text style={[type.caption, { marginTop: 12 }]}>FITSMEN is free. There are no ads, no subscriptions and no tracking. The AI coach only receives what it needs to answer you (never your journal).</Text>
    </View>
  );
}
