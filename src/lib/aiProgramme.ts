// "AI programme": the coach (Gemini on the server) drafts a week from the person's answers.
// The draft is only shown for review; nothing is saved until the person approves it (programmeGuard).
import { buildContext, hydrateDays, proposalIsApplicable, Proposal } from './coachLogic';
import type { Data, Programme } from '../store';

export const AI_PROGRAMME_ASK =
  'Build my first weekly training programme from my profile in APP DATA. Use only allowedExercises, fit my session length, equipment and experience, ' +
  'keep my limitations in mind, and match the intensity to my rank (profile.rank). Keep rest days exactly where restDayIndexes says. Explain your thinking in two short sentences, then give the proposal block.';

type Ask = (p: { messages: { role: 'user' | 'assistant'; content: string }[]; context: unknown; personality: number }) =>
  Promise<{ reply: string; proposal: Omit<Proposal, 'status'> | null; proposalInvalid: boolean }>;

export type AiDraft = { programme: Programme; summary: string; reason: string };

/** Throws an Error with a readable message when the coach gives no usable plan. */
export async function aiProgramme(d: Data, ask: Ask): Promise<AiDraft> {
  const r = await ask({ messages: [{ role: 'user', content: AI_PROGRAMME_ASK }], context: buildContext(d), personality: d.coach });
  const p = r.proposal ? { ...r.proposal, status: 'pending' as const } : null;
  if (!p || r.proposalInvalid || !proposalIsApplicable(p, d)) {
    throw new Error('The coach did not send a plan that fits your days and equipment. Try again, or use the quick draft.');
  }
  return { programme: { source: 'coach', days: hydrateDays(p.days, d) }, summary: p.summary, reason: p.reason };
}
