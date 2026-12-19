// What leaves the phone, and what the user can take out or erase. Pure logic.
import type { Data } from '../store';
import type { Entry } from './journal';
export const LOCAL_PREFIX = 'fitsmen:';
/** The profile blob sent to the user's own cloud row. The journal stays on the phone unless the user switched journal sync on.
 *  With sync off, whatever journal another device already synced is left in the cloud as it was (never wiped). */
export function cloudPayload(d: Data, keepCloudJournal?: Entry[]): Data { return d.journalSync ? d : { ...d, journal: keepCloudJournal ?? [] }; }
/** A complete copy of the user's own data as readable JSON. Contains no passwords, tokens or keys (none are stored in this data). */
export function buildExport(d: Data, info: { email?: string | null; exportedAt: number }): string {
  return JSON.stringify({ app: 'FITSMEN', format: 1, exportedAt: new Date(info.exportedAt).toISOString(), account: info.email ?? null, note: 'Your FITSMEN data. Keep this file private: it can include your journal.', data: d }, null, 2);
}
export const isLocalKey = (k: string) => k.startsWith(LOCAL_PREFIX);
