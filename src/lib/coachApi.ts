import { supabase } from './supabase';
import { AiCallError, callAi } from './aiCall';
import type { Proposal } from './coachLogic';

export type CoachStatus = 'checking' | 'ready' | 'no_backend' | 'signed_out' | 'no_key' | 'unreachable';
export type CoachErrorKind = 'not_configured' | 'not_signed_in' | 'network' | 'rate_limit' | 'unavailable';
export class CoachError extends Error { constructor(public kind: CoachErrorKind, message: string) { super(message); } }

export async function coachStatus(signedIn: boolean): Promise<CoachStatus> {
  if (!supabase) return 'no_backend';
  if (!signedIn) return 'signed_out';
  try { return (await callAi({ action: 'status' }, { timeoutMs: 12_000 }))?.configured ? 'ready' : 'no_key'; }
  catch (e) { return e instanceof AiCallError && e.fail.code === 'not_signed_in' ? 'signed_out' : 'unreachable'; }
}

export async function askCoach(p: { messages: { role: 'user' | 'assistant'; content: string }[]; context: unknown; personality: number }):
  Promise<{ reply: string; proposal: Omit<Proposal, 'status'> | null; proposalInvalid: boolean }> {
  if (!supabase) throw new CoachError('not_configured', 'The coach needs Supabase set up first. See the README.');
  let data: any;
  try { data = await callAi(p as any); }
  catch (e) {
    const { code, message } = e instanceof AiCallError ? e.fail : { code: 'server', message: '' };
    if (code === 'rate_limit') throw new CoachError('rate_limit', message || 'Too many messages. Try again in a few minutes.');
    if (code === 'not_configured') throw new CoachError('not_configured', 'The coach has no AI key on the server yet.');
    if (code === 'not_signed_in') throw new CoachError('not_signed_in', 'Please log in again.');
    if (code === 'offline') throw new CoachError('network', 'No internet right now. Your message is saved here: tap Try again when you are back online.');
    if (code === 'bad_request') throw new CoachError('unavailable', 'That message could not be sent. Start a new chat and try again.');
    throw new CoachError('unavailable', 'The AI did not answer after a few tries. It is usually back within a minute.');
  }
  if (!data || typeof data.reply !== 'string') throw new CoachError('unavailable', 'The coach sent an unreadable reply.');
  return data;
}
