import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Proposal } from './coachLogic';

export type CoachStatus = 'checking' | 'ready' | 'no_backend' | 'signed_out' | 'no_key' | 'unreachable';
export type CoachErrorKind = 'not_configured' | 'not_signed_in' | 'network' | 'rate_limit' | 'unavailable';
export class CoachError extends Error { constructor(public kind: CoachErrorKind, message: string) { super(message); } }

export async function coachStatus(signedIn: boolean): Promise<CoachStatus> {
  if (!supabase) return 'no_backend';
  if (!signedIn) return 'signed_out';
  const { data, error } = await supabase.functions.invoke('coach', { body: { action: 'status' } });
  if (error) return 'unreachable';
  return data?.configured ? 'ready' : 'no_key';
}

export async function askCoach(p: { messages: { role: 'user' | 'assistant'; content: string }[]; context: unknown; personality: number }):
  Promise<{ reply: string; proposal: Omit<Proposal, 'status'> | null; proposalInvalid: boolean }> {
  if (!supabase) throw new CoachError('not_configured', 'The coach needs Supabase set up first. See the README.');
  const { data, error } = await supabase.functions.invoke('coach', { body: p });
  if (error) {
    let code = '', msg = '';
    if (error instanceof FunctionsHttpError) { try { const j = await error.context.json(); code = j.error; msg = j.message; } catch {} }
    if (code === 'rate_limit') throw new CoachError('rate_limit', msg || 'Too many messages. Try again in a few minutes.');
    if (code === 'not_configured') throw new CoachError('not_configured', 'The coach has no AI key on the server yet.');
    if (code === 'not_signed_in') throw new CoachError('not_signed_in', 'Please log in again.');
    if (code === 'provider_error' || code === 'network') throw new CoachError('unavailable', msg || 'The AI service is unavailable right now.');
    throw new CoachError('network', 'Could not reach the coach. Check your connection and try again.');
  }
  if (!data || typeof data.reply !== 'string') throw new CoachError('unavailable', 'The coach sent an unreadable reply.');
  return data;
}
