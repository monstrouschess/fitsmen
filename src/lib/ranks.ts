// Ranks, tiers and leaderboards. Pure logic (tested with tsx).
// Ranks only ever go up: XP is never removed, so resting or a quiet week never costs anyone a rank.
import { levelInfo, rankFor } from './progress';

export type Tier = { rank: string; tier: string; from: number; colors: [string, string]; ink: string; icon: string; onTier: string };
/** One tier per rank. `colors` paint badges and bars on dark cards; `ink` is the readable text shade on dark. */
export const TIERS: Tier[] = [
  { rank: 'Couch Gremlin', tier: 'Iron', from: 1, colors: ['#6B7280', '#9AA1AC'], ink: '#9AA1AC', icon: 'shield-outline', onTier: '#0B0B0F' },
  { rank: 'Gym Rookie', tier: 'Bronze', from: 3, colors: ['#9A5A2B', '#D08A4E'], ink: '#D08A4E', icon: 'shield-half', onTier: '#FFFFFF' },
  { rank: 'Rep Goblin', tier: 'Silver', from: 5, colors: ['#7D8899', '#B9C3D1'], ink: '#B9C3D1', icon: 'shield', onTier: '#0B0B0F' },
  { rank: 'Iron Enjoyer', tier: 'Gold', from: 8, colors: ['#C98A12', '#F2B93B'], ink: '#F2B93B', icon: 'medal', onTier: '#0B0B0F' },
  { rank: 'Gym Menace', tier: 'Platinum', from: 12, colors: ['#159C86', '#3CCFB4'], ink: '#3CCFB4', icon: 'diamond-outline', onTier: '#0B0B0F' },
  { rank: 'Certified Unit', tier: 'Diamond', from: 16, colors: ['#2F6FE0', '#5B9BFF'], ink: '#5B9BFF', icon: 'diamond', onTier: '#FFFFFF' },
  { rank: 'Final Boss', tier: 'Legend', from: 20, colors: ['#7C3AED', '#EC4899'], ink: '#B58CFF', icon: 'flame', onTier: '#FFFFFF' },
];
export const tierFor = (level: number): Tier => [...TIERS].reverse().find((t) => level >= t.from) ?? TIERS[0];

/** XP needed in total to reach a level (level 1 = 0 XP). */
export function xpForLevel(level: number): number { let xp = 0; for (let l = 1; l < level; l++) xp += 100 + 50 * (l - 1); return xp; }

/** Where someone stands: level, rank, tier, progress to the next level and to the next rank. */
export function standing(xp: number) {
  const lv = levelInfo(xp); const tier = tierFor(lv.level);
  const next = TIERS.find((t) => t.from > lv.level) ?? null;
  return {
    ...lv, rank: rankFor(lv.level), tier,
    nextRank: next ? { rank: next.rank, tier: next.tier, level: next.from, xpToGo: Math.max(0, xpForLevel(next.from) - xp) } : null,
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
