import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Card, Pill, PrimaryButton, Chip, Button } from '../components/ui';
import { colors, type } from '../theme';
import { Data, Programme, DayPlan } from '../store';
import { DAYS, generate, rankIntensity, restDays, toItem } from '../lib/plan';
import { exercises as lib } from '../data/exercises';
import { itemName } from '../lib/programmeItems';
import ImportPlan from './ImportPlan';
import { ActivityIndicator } from 'react-native';
import { useStore } from '../store';
import { supabase } from '../lib/supabase';
import { askCoach } from '../lib/coachApi';
import { aiProgramme, AiDraft } from '../lib/aiProgramme';

const label = (id: string, it: { sets: number; reps?: number; seconds?: number }) => `${it.sets} × ${it.reps ? `${it.reps} reps` : `${it.seconds}s`}`;

function Preview({ p }: { p: Programme }) {
  return <View>{DAYS.map((d, i) => { const day = p.days[i]; return (
    <Card key={d} style={{ marginBottom: 8, opacity: day ? 1 : 0.6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={type.title}>{d}</Text>{day ? <Pill label={day.title} /> : <Pill label="Rest day" />}</View>
      {day?.items.map((it) => <Text key={it.id} style={[type.caption, { marginTop: 4 }]}>{itemName(it)} · {label(it.id, it)}</Text>)}
    </Card>); })}</View>;
}

export default function ProgrammeBuilder({ data, onActivate, replacing = false }: { data: Data; onActivate: (p: Programme) => void; replacing?: boolean }) {
  const [mode, setMode] = useState<'choose' | 'draft' | 'manual' | 'ai'>('choose');
  const { session } = useStore();
  const [ai, setAi] = useState<AiDraft | null>(null);
  const [aiErr, setAiErr] = useState('');
  const aiReady = !!supabase && !!session;
  const runAi = async () => {
    setAiErr(''); setMode('ai');
    try { const r = await aiProgramme(data, askCoach); setAi(r); setDraft(r.programme); setMode('draft'); }
    catch (e: any) { setAiErr(e?.message ?? 'The coach could not build a plan right now.'); setMode('choose'); }
  };
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState<Programme | null>(null);
  const rest = restDays(data.days, data.restDays);
  const trainDays = DAYS.map((_, i) => i).filter((i) => !rest.includes(i));
  const [manual, setManual] = useState<(DayPlan | null)[]>(DAYS.map((_, i) => (rest.includes(i) ? null : { title: `${DAYS[i]} session`, items: [] })));
  const [sel, setSel] = useState(trainDays[0]);
  const avail = lib.filter((e) => !e.equip || data.equipment.includes(e.equip));
  const day = manual[sel]!;
  const upd = (items: DayPlan['items']) => setManual(manual.map((d, i) => (i === sel ? { ...day, items } : d)));
  const ready = trainDays.every((i) => (manual[i]?.items.length ?? 0) > 0);

  if (mode === 'choose') return (
    <View>
      <Pressable onPress={aiReady ? runAi : undefined} disabled={!aiReady} accessibilityRole="button" accessibilityLabel="Build my programme with the AI coach"><Card style={{ marginBottom: 10, borderColor: aiReady ? colors.purple : colors.border, opacity: aiReady ? 1 : 0.7 }}>
        <Pill label={aiReady ? 'AI coach' : 'Needs an account'} tone={aiReady ? 'purple' : 'warning'} />
        <Text style={[type.title, { marginTop: 8 }]}>Build it with the AI coach</Text>
        <Text style={type.caption}>{aiReady ? 'The coach reads your answers, including limitations, and drafts a week. You review it before it goes live.' : 'Log in to use the AI coach. The quick draft below works without an account.'}</Text>
      </Card></Pressable>
      {aiErr ? <Text style={[type.caption, { color: colors.danger, marginBottom: 10 }]}>{aiErr}</Text> : null}
      <Pressable onPress={() => { setAi(null); setDraft(generate(data)); setMode('draft'); }}><Card style={{ marginBottom: 10, borderColor: colors.purple }}>
        <Pill label="Instant · rule-based, not AI" tone="neutral" />
        <Text style={[type.title, { marginTop: 8 }]}>Quick draft from my answers</Text>
        <Text style={type.caption}>Builds a week from your days, equipment, duration, experience and rank. You review it before it goes live.</Text>
        {rankIntensity(data).pct > 0 && <Text style={[type.small, { marginTop: 6, color: colors.purple }]}>{rankIntensity(data).name} rank: {rankIntensity(data).pct}% more reps and longer holds.</Text>}
      </Card></Pressable>
      <Pressable onPress={() => setImporting(true)}><Card style={{ marginBottom: 10, borderColor: colors.purple }}>
        <Pill label="Your own plan" tone="neutral" />
        <Text style={[type.title, { marginTop: 8 }]}>Import my own plan</Text>
        <Text style={type.caption}>Paste text, upload a text file, or choose a screenshot. You review and fix everything before it is used, and it stays yours.</Text>
      </Card></Pressable>
      <ImportPlan visible={importing} replacing={replacing} onClose={() => setImporting(false)} onApprove={(p) => { setImporting(false); onActivate(p); }} />
      <Pressable onPress={() => setMode('manual')}><Card>
        <Text style={type.title}>Build my own</Text><Text style={type.caption}>Pick exercises, sets and reps for each training day.</Text>
      </Card></Pressable>
    </View>
  );
  if (mode === 'ai') return (
    <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
      <ActivityIndicator color={colors.purple} />
      <Text style={[type.title, { marginTop: 12 }]}>Your coach is building your week</Text>
      <Text style={[type.caption, { marginTop: 4, textAlign: 'center' }]}>This usually takes 5 to 20 seconds.</Text>
    </Card>
  );
  if (mode === 'draft' && draft) return (
    <View>
      {ai && <Card style={{ marginBottom: 10, borderColor: colors.purple }}><Pill label="AI draft, needs your approval" tone="purple" /><Text style={[type.title, { marginTop: 8 }]}>{ai.summary}</Text><Text style={[type.caption, { marginTop: 4 }]}>{ai.reason}</Text><Text style={[type.small, { marginTop: 8 }]}>AI can make mistakes. Skip or swap anything that does not feel right.</Text></Card>}
      {!ai && data.limitations.trim() ? <Card style={{ marginBottom: 10 }}><Text style={type.caption}>You mentioned limitations. This draft does not account for them, so swap or skip anything that does not feel right, and check with a professional if unsure.</Text></Card> : null}
      <Preview p={draft} />
      <PrimaryButton label={replacing ? 'Approve and replace my plan' : 'Approve and activate'} onPress={() => onActivate(draft)} />
      <View style={{ height: 10 }} /><Button size="sm" label="Back" onPress={() => setMode('choose')} />
    </View>
  );
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>{trainDays.map((i) => <Chip key={i} label={DAYS[i].slice(0, 3)} on={sel === i} onPress={() => setSel(i)} />)}</View>
      <Text style={[type.caption, { marginBottom: 8 }]}>{DAYS[sel]}: tap exercises to add or remove. Only exercises that fit your equipment are shown.</Text>
      {avail.map((e) => {
        const it = day.items.find((x) => x.id === e.id);
        const step = (k: 'sets' | 'reps' | 'seconds', d: number) => upd(day.items.map((x) => (x.id === e.id ? { ...x, [k]: Math.max(1, (x[k] ?? 1) + d) } : x)));
        return (
          <Card key={e.id} style={{ marginBottom: 8, borderColor: it ? colors.purple : colors.border }}>
            <Pressable onPress={() => upd(it ? day.items.filter((x) => x.id !== e.id) : [...day.items, toItem(e)])} accessibilityRole="button" accessibilityLabel={`${it ? 'Remove' : 'Add'} ${e.name}`}>
              <Text style={type.title}>{e.name}</Text>
            </Pressable>
            {it && (
              <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
                {([['sets', 1], [it.reps ? 'reps' : 'seconds', it.reps ? 1 : 5]] as ['sets' | 'reps' | 'seconds', number][]).map(([k, s]) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pressable onPress={() => step(k, -s)} accessibilityLabel={`Fewer ${k}`}><Text style={{ color: colors.purple, fontSize: 24 }}>−</Text></Pressable>
                    <Text style={type.body}>{it[k]} {k}</Text>
                    <Pressable onPress={() => step(k, s)} accessibilityLabel={`More ${k}`}><Text style={{ color: colors.purple, fontSize: 24 }}>+</Text></Pressable>
                  </View>))}
              </View>)}
          </Card>);
      })}
      {!ready && <Text style={[type.caption, { marginVertical: 8 }]}>Every training day needs at least one exercise before you can activate.</Text>}
      <PrimaryButton label={replacing ? 'Replace my plan with this' : 'Activate my programme'} onPress={ready ? () => onActivate({ source: 'manual', days: manual }) : undefined} />
      <View style={{ height: 10 }} /><Button size="sm" label="Back" onPress={() => setMode('choose')} />
    </View>
  );
}
