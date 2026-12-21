// Ranks, tiers and leaderboards. Pure logic (tested with tsx).
// Ranks only ever go up: XP is never removed, so resting or a quiet week never costs anyone a rank.
import { levelInfo, rankFor, rankNumber, LADDER, MAX_RANK } from './progress';

export type Tier = { tier: string; fromRank: number; colors: [string, string]; ink: string; icon: string; onTier: string };
/** Ranks are grouped into colour tiers. `colors` paint badges and bars on dark cards; `ink` is the readable text shade on dark. */
export const TIERS: Tier[] = [
  { tier: 'Iron', fromRank: 0, colors: ['#6B7280', '#9AA1AC'], ink: '#9AA1AC', icon: 'shield-outline', onTier: '#0B0B0F' },
  { tier: 'Bronze', fromRank: 3, colors: ['#9A5A2B', '#D08A4E'], ink: '#D08A4E', icon: 'shield-half', onTier: '#FFFFFF' },
  { tier: 'Silver', fromRank: 6, colors: ['#7D8899', '#B9C3D1'], ink: '#B9C3D1', icon: 'shield', onTier: '#0B0B0F' },
  { tier: 'Gold', fromRank: 9, colors: ['#C98A12', '#F2B93B'], ink: '#F2B93B', icon: 'medal', onTier: '#0B0B0F' },
  { tier: 'Platinum', fromRank: 12, colors: ['#159C86', '#3CCFB4'], ink: '#3CCFB4', icon: 'diamond-outline', onTier: '#0B0B0F' },
  { tier: 'Diamond', fromRank: 15, colors: ['#2F6FE0', '#5B9BFF'], ink: '#5B9BFF', icon: 'diamond', onTier: '#FFFFFF' },
  { tier: 'Legend', fromRank: 18, colors: ['#7C3AED', '#C084FC'], ink: '#C9A8FF', icon: 'flame', onTier: '#FFFFFF' },
  { tier: 'GOAT', fromRank: 20, colors: ['#F59E0B', '#EC4899'], ink: '#FFC857', icon: 'trophy', onTier: '#FFFFFF' },
];
export const tierForRank = (rank: number): Tier => [...TIERS].reverse().find((t) => rank >= t.fromRank) ?? TIERS[0];
export const tierFor = (level: number): Tier => tierForRank(rankNumber(level));

/** XP needed in total to reach a level (level 1 = 0 XP). */
export function xpForLevel(level: number): number { let xp = 0; for (let l = 1; l < level; l++) xp += 100 + 50 * (l - 1); return xp; }

/** Where someone stands: level, rank (0 to 20), tier, progress to the next level, the next rank and the next tier. */
export function standing(xp: number) {
  const lv = levelInfo(xp); const rankNo = rankNumber(lv.level); const tier = tierForRank(rankNo);
  const nextTier = TIERS.find((t) => t.fromRank > rankNo) ?? null;
  return {
    ...lv, rank: rankFor(lv.level), rankNo, tier,
    nextRank: rankNo < MAX_RANK ? { rank: LADDER[rankNo + 1], rankNo: rankNo + 1, level: lv.level + 1, xpToGo: Math.max(0, xpForLevel(lv.level + 1) - xp) } : null,
    nextTier: nextTier ? { tier: nextTier.tier, rankNo: nextTier.fromRank, xpToGo: Math.max(0, xpForLevel(nextTier.fromRank + 1) - xp) } : null,
  };
}

export type Board = { id: string; username: string; avatar: string; value: number; level: number | null; you: boolean };
export type Placed = Board & { place: number };
/** Highest first; equal values share a place (1, 2, 2, 4). Everyone listed chose to share. */
export function placeBoard(entries: Board[]): Placed[] {
  const sorted = [...entries].sort((a, b) => b.value - a.value || a.username.localeCompare(b.username));
  let place = 0, prev = NaN;
  return sorted.map((e, i) => { if (e.value !== prev) { place = i + 1; prev = e.value; } return { ...e, place }; });
}
/** A forward-looking line for the viewer. Never "last", never a loss: only the next step up. */
export function boardLine(board: Placed[], unit: string): string {
  const me = board.find((e) => e.you);
  if (!me) return 'Join to see where you stand. Only friends who also joined can see you.';
  if (board.length === 1) return 'You are the first one here. Invite friends to join the leaderboard.';
  if (me.place === 1) return board.filter((e) => e.place === 1).length > 1 ? 'Sharing the top spot. Nice.' : 'Top of the board this week. Nice work.';
  const above = board.filter((e) => e.place < me.place).sort((a, b) => a.value - b.value)[0];
  const gap = above.value - me.value + 1;
  return `${gap} ${unit} to move up to #${above.place}. Every session counts.`;
}

/* ---------------- Rank mascots, mottos and perks ---------------- */
/** One animal per rank (emoji, so every phone can show it). */
export const RANK_ART = ['🐕', '🐈', '🐇', '🦊', '🐺', '🐺', '🐗', '🐆', '🐂', '🦏', '🐻', '🦍', '🐅', '🦁', '🦣', '🦑', '🦅', '🔥', '🐉', '⚡', '🐐'];
export const RANK_MOTTO = [
  'Every legend starts somewhere.', 'Quick on your feet.', 'Fast and keeps going.', 'Smart training beats hard training.',
  'Learning from the pack.', 'Strong alone, stronger together.', 'Tough and stubborn, in a good way.', 'Quiet, steady, powerful.',
  'Charging forward.', 'Thick skin, steady pace.', 'Real strength now.', 'Serious power.', 'Focused and fierce.',
  'Leading by example.', 'Built over a long time.', 'Unstoppable.', 'Half lion, half eagle.', 'Rises every time.',
  'Rare air.', 'Strength of a giant.', 'Greatest of all time.',
];
/** Avatar borders (index = the saved border number, 0 to 9). Tier borders unlock when you reach the tier. */
export const BORDERS: { name: string; color: string; level: number }[] = [
  { name: 'Plain', color: '#3A3A44', level: 1 }, { name: 'Violet', color: '#7C5CFF', level: 1 },
  { name: 'Lilac glow', color: '#C4B5FD', level: 5 }, { name: 'Ember', color: '#F59E0B', level: 10 },
  ...['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Legend'].map((name) => { const t = TIERS.find((x) => x.tier === name)!; return { name, color: t.colors[1], level: t.fromRank + 1 }; }),
];
/** What reaching a rank gives you. Everything is cosmetic: no rank ever changes how the app treats you. */
export function rankPerks(rankNo: number): string[] {
  const out: string[] = [];
  const tier = TIERS.find((t) => t.fromRank === rankNo);
  if (tier && rankNo > 0) out.push(`${tier.tier} tier: new badge colours`);
  const border = BORDERS.find((b, i) => i >= 2 && b.level === rankNo + 1);
  if (border) out.push(`${border.name} avatar border`);
  if (rankNo === MAX_RANK) out.push('The GOAT title. Top rank.');
  return out;
}
/** How XP is earned (the same numbers the app uses). */
export const XP_WAYS: [string, string, string][] = [
  ['barbell-outline', 'Finish a workout', '+50 XP'], ['layers-outline', 'Each set you finish', '+5 XP'],
  ['trophy-outline', 'A personal record', '+25 XP'], ['flash-outline', 'Win a duel', '+30 XP'],
  ['checkmark-done-outline', 'Tick a habit', '+5 XP'], ['list-outline', 'Finish a routine', '+10 XP (up to 30 XP a day from habits and routines)'],
];
