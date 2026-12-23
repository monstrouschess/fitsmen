// Server side of Friends. Runs in a Supabase Edge Function (Deno). Verifies the caller's JWT, validates input,
// then calls the fs_* database functions as service_role with the VERIFIED caller id (never one from the body).
export type Env = Record<string, string | undefined>;
export type Deps = {
  /** Returns the user id for a valid access token, or null. */
  userFromToken: (token: string) => Promise<string | null>;
  /** Calls a database function with named arguments as service_role. */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
};

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : undefined);
const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
const id = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : undefined);
const BAD = Symbol('bad');
const need = <T>(v: T | undefined): T => { if (v === undefined) throw BAD; return v; };

type Action = { fn: string; args: (b: any) => Record<string, unknown> };
export const ACTIONS: Record<string, Action> = {
  setProfile: { fn: 'fs_upsert_profile', args: (b) => ({ p_username: need(str(b.username, 40)), p_avatar: need(str(b.avatar, 24)), p_border: need(int(b.border, 0, 9)),
    p_share_level: need(bool(b.shareLevel)), p_share_xp: need(bool(b.shareXp)), p_share_workouts: need(bool(b.shareWorkouts)), p_share_records: need(bool(b.shareRecords)) }) },
  sendRequest: { fn: 'fs_send_request', args: (b) => {
    const username = str(b.username, 40), invite = str(b.invite, 20);
    if (!username && !invite) throw BAD;
    return { p_username: username ?? null, p_invite: invite ?? null };
  } },
  respond: { fn: 'fs_respond', args: (b) => ({ p_request: need(id(b.requestId)), p_accept: need(bool(b.accept)) }) },
  remove: { fn: 'fs_remove', args: (b) => ({ p_other: need(id(b.userId)) }) },
  block: { fn: 'fs_block', args: (b) => ({ p_other: need(id(b.userId)) }) },
  unblock: { fn: 'fs_unblock', args: (b) => ({ p_other: need(id(b.userId)) }) },
  report: { fn: 'fs_report', args: (b) => ({ p_other: need(id(b.userId)), p_category: need(str(b.category, 30)), p_details: str(b.details ?? '', 500) ?? (() => { throw BAD; })() }) },
  publishStats: { fn: 'fs_publish_stats', args: (b) => {
    const records = b.records === null || b.records === undefined ? null : Array.isArray(b.records) && b.records.length <= 20 ? b.records : (() => { throw BAD; })();
    const weekXp = b.weekXp === undefined || b.weekXp === null ? null : need(int(b.weekXp, 0, 100_000));
    return { p_level: need(int(b.level, 1, 1000)), p_rank: need(str(b.rank, 40)), p_xp: need(int(b.xp, 0, 10_000_000)), p_workouts: need(int(b.workouts, 0, 21)), p_records: records, p_week_xp: weekXp };
  } },
  createChallenge: { fn: 'fs_challenge_create', args: (b) => {
    if (!Array.isArray(b.friendIds) || b.friendIds.length < 1 || b.friendIds.length > 9) throw BAD;
    return { p_kind: need(str(b.kind, 20)), p_friends: b.friendIds.map((x: unknown) => need(id(x))) };
  } },
  leaveChallenge: { fn: 'fs_challenge_leave', args: (b) => ({ p_challenge: need(id(b.challengeId)) }) },
  challengeProgress: { fn: 'fs_challenge_progress', args: (b) => ({ p_challenge: need(id(b.challengeId)), p_value: need(int(b.value, 0, 400)) }) },
  // Records are camera-counted only. Plank is seconds (up to an hour); the others are reps (up to 500).
  setRecord: { fn: 'fs_set_record', args: (b) => {
    if (!['pushup', 'squat', 'situp', 'plank'].includes(b.exercise) || b.source !== 'camera') throw BAD;
    return { p_exercise: b.exercise, p_value: need(int(b.value, 1, b.exercise === 'plank' ? 3600 : 500)), p_source: 'camera' };
  } },
  // 1v1 duel: the opponent has 24 hours to beat the caller's own best on one exercise.
  createDuel: { fn: 'fs_duel_create', args: (b) => {
    if (!['pushup', 'squat', 'situp', 'plank'].includes(b.exercise)) throw BAD;
    return { p_opponent: need(id(b.opponentId)), p_exercise: b.exercise };
  } },
  // A finished workout for the friends feed; the server writes the wording and checks the Workouts privacy switch.
  postWorkout: { fn: 'fs_post_workout', args: (b) => ({ p_name: need(str(b.name, 60)) }) },
  standings: { fn: 'fs_challenge_standings', args: (b) => ({ p_challenge: need(id(b.challengeId)) }) },
  // Days this phone finished a workout (YYYY-MM-DD, up to 14), for the friends' week view.
  logDays: { fn: 'fs_log_days', args: (b) => {
    if (!Array.isArray(b.days) || b.days.length > 14 || !b.days.every((d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))) throw BAD;
    return { p_days: b.days };
  } },
  // A friendly nudge for today (once a day per friend; refused if they already trained or turned nudges off).
  nudge: { fn: 'fs_nudge', args: (b) => {
    if (typeof b.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day)) throw BAD;
    return { p_friend: need(id(b.friendId)), p_day: b.day };
  } },
  setNudges: { fn: 'fs_set_nudges', args: (b) => ({ p_allow: need(bool(b.allow)) }) },
  readNotifications: { fn: 'fs_notifications_read', args: () => ({}) },
  // Private chat between two friends: plain text, up to 500 characters. clientId makes a retry safe.
  sendMessage: { fn: 'fs_message_send', args: (b) => {
    const text = need(str(b.text, 500)).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
    if (!text) throw BAD;
    return { p_friend: need(id(b.friendId)), p_body: text, p_client: need(id(b.clientId)) };
  } },
  readMessages: { fn: 'fs_messages_read', args: (b) => ({ p_friend: need(id(b.friendId)), p_upto: need(int(b.upTo, 1, Number.MAX_SAFE_INTEGER)) }) },
  deleteMessage: { fn: 'fs_message_delete', args: (b) => ({ p_message: need(int(b.messageId, 1, Number.MAX_SAFE_INTEGER)) }) },
  reportMessage: { fn: 'fs_message_report', args: (b) => ({ p_message: need(int(b.messageId, 1, Number.MAX_SAFE_INTEGER)), p_category: need(str(b.category, 30)) }) },
  // Cheer a friend's feed post (or take the cheer back). Only friends; never your own post.
  cheer: { fn: 'fs_cheer', args: (b) => {
    if (!['fire', 'strong', 'clap'].includes(b.kind)) throw BAD;
    return { p_activity: need(int(b.activityId, 1, Number.MAX_SAFE_INTEGER)), p_kind: b.kind };
  } },
};

export async function handle(req: Request, env: Env, deps: Deps | null): Promise<Response> {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!deps || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json(500, { error: 'not_configured' });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_signed_in' });
  let caller: string | null = null;
  try { caller = await deps.userFromToken(token); } catch { caller = null; }
  if (!caller || !UUID.test(caller)) return json(401, { error: 'not_signed_in' });

  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: 'bad_input' }); }
  if (!body || typeof body !== 'object' || typeof body.action !== 'string') return json(400, { error: 'bad_input' });
  if (body.action === 'status') return json(200, { ok: true });
  const action = ACTIONS[body.action];
  if (!action) return json(400, { error: 'unknown_action' });

  let args: Record<string, unknown>;
  try { args = action.args(body); } catch { return json(400, { error: 'bad_input' }); }
  try {
    const result = await deps.rpc(action.fn, { p_caller: caller, ...args });   // caller id comes only from the verified token
    return json(200, result ?? { error: 'server_error' });
  } catch {
    return json(500, { error: 'server_error' });
  }
}
