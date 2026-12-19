// Multi-device sync without silent data loss. Pure logic plus a sync loop with injected I/O (tested with fake devices).
//
// The old sync uploaded the whole profile on every change (last write wins) and only downloaded on a phone that had
// never been set up, so a second phone could overwrite newer data. Now:
//   * every section of the data has its own "last changed" time on each device;
//   * before uploading, the app downloads the cloud copy and MERGES (never replaces);
//   * the upload only succeeds if nobody else wrote in between (compare-and-swap on updated_at), otherwise it retries;
//   * a failed request never changes or deletes what is on the phone.
import type { Data, WorkoutRecord } from '../store';
import type { Entry } from './journal';
import type { Daily } from './daily';
import { cloudPayload } from './privacy';

export const SECTIONS = ['profile', 'programme', 'workouts', 'achievements', 'daily', 'journal', 'meals'] as const;
export type Section = (typeof SECTIONS)[number];
export type SyncMeta = { v: 1; sections: Partial<Record<Section, number>>; journalDeleted: Record<string, number>; mealsDeleted: Record<string, number> };
export const emptyMeta = (): SyncMeta => ({ v: 1, sections: {}, journalDeleted: {}, mealsDeleted: {} });

/** Keys that belong to this phone only and are never taken from another device. */
const DEVICE_ONLY = new Set(['localOnly', 'syncMeta']);
const OWNED: Record<Exclude<Section, 'profile'>, string[]> = {
  programme: ['programme', 'programmeBackup'], workouts: ['workouts'], achievements: ['achievements'], daily: ['daily'], journal: ['journal'], meals: ['meals'],
};
const keyToSection = new Map<string, Section>(Object.entries(OWNED).flatMap(([s, ks]) => ks.map((k) => [k, s as Section] as [string, Section])));
export const sectionOf = (k: string): Section | null => (DEVICE_ONLY.has(k) ? null : keyToSection.get(k) ?? 'profile');

/** Marks the sections that changed between two versions of the data, and records journal / meal deletions. */
export function stamp(meta: SyncMeta, prev: Data, next: Data, now: number): SyncMeta {
  const sections = { ...meta.sections };
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  for (const k of keys) {
    const s = sectionOf(k); if (!s) continue;
    const a = (prev as any)[k], b = (next as any)[k];
    if (a !== b && JSON.stringify(a) !== JSON.stringify(b)) sections[s] = now;
  }
  const gone = (a: { id: string }[] | undefined, b: { id: string }[] | undefined) => { const keep = new Set((b ?? []).map((x) => x.id)); return (a ?? []).filter((x) => !keep.has(x.id)).map((x) => x.id); };
  const jd = { ...meta.journalDeleted }; for (const id of gone(prev.journal, next.journal)) jd[id] = now;
  const md = { ...meta.mealsDeleted }; for (const id of gone((prev as any).meals, (next as any).meals)) md[id] = now;
  return { v: 1, sections, journalDeleted: jd, mealsDeleted: md };
}

const byId = <T extends { id: string }>(list: T[] | undefined) => new Map((list ?? []).map((x) => [x.id, x]));
const maxMap = (a: Record<string, number>, b: Record<string, number>) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = Math.max(o[k] ?? 0, v); return o; };

function mergeEntries<T extends { id: string; updatedAt?: number }>(a: T[] | undefined, b: T[] | undefined, deleted: Record<string, number>): T[] {
  const out = byId(a);
  for (const [id, e] of byId(b)) { const cur = out.get(id); if (!cur || (e.updatedAt ?? 0) > (cur.updatedAt ?? 0)) out.set(id, e); }
  return [...out.values()].filter((e) => !(deleted[e.id] !== undefined && deleted[e.id] >= (e.updatedAt ?? 0)));
}

function mergeDaily(base: Daily, other: Daily): Daily {
  // `base` is the side whose habits changed most recently. Anything that exists only on the other side is kept,
  // deletions win, and the XP ledger is a union (XP is counted once and never removed).
  const fromOther = new Set<string>();
  const habits = byId(base.habits);
  for (const [id, h] of byId(other.habits)) {
    const cur = habits.get(id);
    if (!cur) { habits.set(id, h); fromOther.add(id); } else if (h.deletedAt && !cur.deletedAt) habits.set(id, { ...cur, deletedAt: h.deletedAt });
  }
  const routines = byId(base.routines);
  for (const [id, r] of byId(other.routines)) {
    const cur = routines.get(id);
    if (!cur) { routines.set(id, r); fromOther.add(id); } else if (r.deletedAt && !cur.deletedAt) routines.set(id, { ...cur, deletedAt: r.deletedAt });
  }
  const pick = <V,>(b: Record<string, V>, o: Record<string, V>) => { const out = { ...b }; for (const [k, v] of Object.entries(o)) if (fromOther.has(k.split('|')[2]) && !(k in out)) out[k] = v; return out; };
  return { habits: [...habits.values()], routines: [...routines.values()], done: pick(base.done, other.done), skipped: pick(base.skipped, other.skipped), steps: pick(base.steps, other.steps), xp: { ...other.xp, ...base.xp } };
}

/**
 * Merges the cloud copy into the phone's copy. Never drops a saved workout, an earned achievement, a habit or a
 * journal entry that only one side has. The active programme on this phone is never replaced by a merge
 * (programme ownership): a programme only comes from the cloud when this phone has none.
 */
export function merge(local: Data, lm: SyncMeta, remote: Data | null, rmIn: SyncMeta | null, remoteFallbackTs = 0): { data: Data; meta: SyncMeta; changed: boolean } {
  if (!remote) return { data: local, meta: lm, changed: false };
  const rm = rmIn ?? emptyMeta();
  const lt = (s: Section) => lm.sections[s] ?? 0;
  const rt = (s: Section) => rm.sections[s] ?? (rmIn ? 0 : remoteFallbackTs);
  const remoteNewer = (s: Section) => rt(s) > lt(s);
  const out: any = { ...local };
  const freshPhone = !local.onboarded && remote.onboarded;

  // profile: newer side wins as a whole (a fresh phone always takes the cloud profile)
  if (freshPhone || remoteNewer('profile')) for (const k of Object.keys(remote)) if (sectionOf(k) === 'profile') out[k] = (remote as any)[k];
  if (freshPhone) out.onboarded = true;

  // programme: only fill an empty phone
  if (!local.programme && remote.programme) { out.programme = remote.programme; out.programmeBackup = local.programmeBackup ?? remote.programmeBackup ?? null; }

  // workouts: union by id (saved workouts never change after saving)
  const w = byId<WorkoutRecord>(local.workouts); for (const [id, r] of byId<WorkoutRecord>(remote.workouts)) if (!w.has(id)) w.set(id, r);
  out.workouts = [...w.values()].sort((a, b) => a.startedAt - b.startedAt);

  // achievements: union, keeping the earliest unlock date
  const ach: Record<string, string> = { ...(remote.achievements ?? {}) };
  for (const [k, v] of Object.entries(local.achievements ?? {})) ach[k] = ach[k] && ach[k] < v ? ach[k] : v;
  out.achievements = ach;

  if (local.daily && remote.daily) out.daily = remoteNewer('daily') ? mergeDaily(remote.daily, local.daily) : mergeDaily(local.daily, remote.daily);
  else out.daily = local.daily ?? remote.daily;

  const journalDeleted = maxMap(lm.journalDeleted, rm.journalDeleted ?? {});
  // A phone with journal sync switched off neither takes nor gives journal entries.
  if (local.journalSync !== false) out.journal = mergeEntries<Entry>(local.journal, remote.journal, journalDeleted);
  const mealsDeleted = maxMap(lm.mealsDeleted ?? {}, rm.mealsDeleted ?? {});
  out.meals = mergeEntries((local as any).meals, (remote as any).meals, mealsDeleted);

  const sections: SyncMeta['sections'] = { ...lm.sections };
  for (const s of SECTIONS) sections[s] = Math.max(lt(s), s === 'programme' && local.programme ? lt(s) : rt(s));
  const meta: SyncMeta = { v: 1, sections, journalDeleted, mealsDeleted };
  const strip = (d: any) => { const { syncMeta, ...rest } = d; return JSON.stringify(rest); };
  return { data: out as Data, meta, changed: strip(out) !== strip(local) };
}

/* ------------------------------------------------------------------ sync loop */
export type Row = { data: any; updated_at: string } | null;
export type SyncIO = {
  read: () => Promise<Row>;
  /** Writes only if the row's updated_at is still `expected`; returns false on a conflict. */
  update: (data: unknown, expected: string, next: string) => Promise<boolean>;
  /** Creates the row; returns false if it already exists (another device was first). */
  insert: (data: unknown, next: string) => Promise<boolean>;
};
export type SyncResult = { ok: true; data: Data; meta: SyncMeta; pulledChanges: boolean; at: number } | { ok: false; reason: 'offline' | 'conflict' | 'error'; message: string };

/** Download, merge, upload. Up to 3 attempts on conflicts. On any failure the phone's data is left exactly as it was. */
export async function syncOnce(io: SyncIO, local: Data, meta: SyncMeta, now: () => number = Date.now): Promise<SyncResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let row: Row;
    try { row = await io.read(); } catch (e: any) { return { ok: false, reason: /fetch|network|timeout/i.test(String(e?.message)) ? 'offline' : 'error', message: String(e?.message ?? e) }; }
    const remote = row?.data ?? null;
    const m = merge(local, meta, remote, remote?.syncMeta ?? null, row ? Date.parse(row.updated_at) || 0 : 0);
    const payload = { ...cloudPayload(m.data, remote?.journal), syncMeta: m.meta };
    const stampAt = new Date(Math.max(now(), row ? (Date.parse(row.updated_at) || 0) + 1 : 0)).toISOString();
    let written: boolean;
    try { written = row ? await io.update(payload, row.updated_at, stampAt) : await io.insert(payload, stampAt); }
    catch (e: any) { return { ok: false, reason: /fetch|network|timeout/i.test(String(e?.message)) ? 'offline' : 'error', message: String(e?.message ?? e) }; }
    if (written) return { ok: true, data: m.data, meta: m.meta, pulledChanges: m.changed, at: Date.parse(stampAt) };
    // someone else wrote in between: read again and re-merge
  }
  return { ok: false, reason: 'conflict', message: 'Another device kept changing the data. Will try again.' };
}

export function syncStatus(r: SyncResult | null, enabled: boolean, signedIn: boolean, configured: boolean): string {
  if (!configured) return 'Cloud sync off: Supabase is not configured';
  if (!signedIn) return 'Not signed in. Your data stays on this phone.';
  if (!enabled) return 'Cloud sync is off. Your data stays on this phone.';
  if (!r) return 'Not synced yet';
  if (r.ok) return `Synced ${new Date(r.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  return r.reason === 'offline' ? 'Not synced: you are offline. Your data is safe on this phone and will sync later.' : `Not synced yet. Your data is safe on this phone. (${r.message.slice(0, 80)})`;
}
