// Private journal: pure logic. Entries are personal notes, never shown to the AI coach and never shared with friends.
export type Mood = 1 | 2 | 3 | 4 | 5;
export type EntryKind = 'reflection' | 'gratitude' | 'note';
export type Entry = { id: string; date: string; kind: EntryKind; prompt?: string; text: string; mood?: Mood; createdAt: number; updatedAt: number };
export const MOODS: { v: Mood; emoji: string; label: string }[] = [{ v: 1, emoji: '😞', label: 'Very low' }, { v: 2, emoji: '🙁', label: 'Low' }, { v: 3, emoji: '😐', label: 'Okay' }, { v: 4, emoji: '🙂', label: 'Good' }, { v: 5, emoji: '😊', label: 'Great' }];
export const KIND_LABEL: Record<EntryKind, string> = { reflection: 'Reflection', gratitude: 'Gratitude', note: 'Note' };
export const PROMPTS = ['What went well today?', 'What did you learn?', 'What would you like to improve?', 'What are you grateful for?', 'What is one thing you are proud of?', 'What gave you energy today?', 'What would make tomorrow feel good?'];
export const GRATITUDE_PROMPT = 'What are you grateful for today?';
export const MAX_TEXT = 5000;
export type JErr = 'empty' | 'too_long' | 'bad_date' | 'bad_mood' | 'bad_kind' | 'not_found';
export type JOut = { ok: true; entries: Entry[]; id: string } | { ok: false; error: JErr };
const dateOk = (d: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const [y, m, day] = d.split('-').map(Number); const dt = new Date(y, m - 1, day, 12); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === day; };
export type JDraft = { id?: string; date: string; kind: EntryKind; prompt?: string; text: string; mood?: Mood };

/** Create or edit. An entry needs some text or a mood (mood is always optional). Editing keeps the id and creation time. */
export function saveEntry(list: Entry[], d: JDraft, now: number, idGen: () => string = () => Math.random().toString(36).slice(2, 10) + now.toString(36)): JOut {
  const text = (d.text ?? '').trim();
  if (!dateOk(d.date)) return { ok: false, error: 'bad_date' };
  if (!['reflection', 'gratitude', 'note'].includes(d.kind)) return { ok: false, error: 'bad_kind' };
  if (d.mood !== undefined && ![1, 2, 3, 4, 5].includes(d.mood)) return { ok: false, error: 'bad_mood' };
  if (!text && d.mood === undefined) return { ok: false, error: 'empty' };
  if (text.length > MAX_TEXT) return { ok: false, error: 'too_long' };
  const prompt = d.prompt?.slice(0, 120);
  if (d.id) {
    const cur = list.find((e) => e.id === d.id); if (!cur) return { ok: false, error: 'not_found' };
    return { ok: true, id: cur.id, entries: list.map((e) => (e.id === cur.id ? { ...e, date: d.date, kind: d.kind, prompt, text, mood: d.mood, updatedAt: now } : e)) };
  }
  const id = idGen();
  return { ok: true, id, entries: [...list, { id, date: d.date, kind: d.kind, prompt, text, mood: d.mood, createdAt: now, updatedAt: now }] };
}
export const deleteEntry = (list: Entry[], id: string): JOut => (list.some((e) => e.id === id) ? { ok: true, id, entries: list.filter((e) => e.id !== id) } : { ok: false, error: 'not_found' });
export const entriesOn = (list: Entry[], date: string) => list.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt);
export const datesWithEntries = (list: Entry[]) => new Set(list.map((e) => e.date));
/** Plain, case-insensitive search through text and prompts, newest first. Optionally narrowed by type. Nothing is sent anywhere. */
export function searchEntries(list: Entry[], query: string, kind?: EntryKind | 'all'): Entry[] {
  const q = query.trim().toLowerCase();
  return list.filter((e) => (!kind || kind === 'all' || e.kind === kind) && (!q || e.text.toLowerCase().includes(q) || (e.prompt ?? '').toLowerCase().includes(q)))
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}
export const promptFor = (i: number) => PROMPTS[((i % PROMPTS.length) + PROMPTS.length) % PROMPTS.length];
export const moodLabel = (m?: Mood) => MOODS.find((x) => x.v === m)?.label;
