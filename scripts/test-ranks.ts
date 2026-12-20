// Ranks 0-20 (Dog to GOAT), tiers, standing and leaderboard ordering.
import { LADDER, MAX_RANK, rankFor, rankNumber, levelInfo } from '../src/lib/progress';
import { TIERS, tierFor, standing, xpForLevel, placeBoard, boardLine } from '../src/lib/ranks';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };

ok('21 ranks numbered 0 to 20, from Dog to GOAT, all different', LADDER.length === 21 && MAX_RANK === 20 && LADDER[0] === 'Dog' && LADDER[20] === 'GOAT' && new Set(LADDER).size === 21);
ok('rank number follows level and stays at GOAT after rank 20', rankNumber(1) === 0 && rankNumber(5) === 4 && rankNumber(21) === 20 && rankNumber(500) === 20 && rankNumber(0) === 0 && rankFor(21) === 'GOAT');
ok('every rank belongs to a tier, tiers climb in order, GOAT has its own tier', LADDER.every((_, r) => !!tierFor(r + 1)) && TIERS.every((t, i) => i === 0 || t.fromRank > TIERS[i - 1].fromRank) && tierFor(21).tier === 'GOAT' && tierFor(20).tier === 'Legend' && tierFor(1).tier === 'Iron');
ok('XP thresholds line up with levels', [1, 2, 5, 21].every((l) => levelInfo(xpForLevel(l)).level === l && levelInfo(Math.max(0, xpForLevel(l) - 1)).level === Math.max(1, l - 1)));
const s0 = standing(0), s5 = standing(xpForLevel(5) + 10), top = standing(xpForLevel(21) + 5000);
ok('standing: next rank is one step up, with the XP still needed', s0.rank === 'Dog' && s0.nextRank!.rank === 'Alley Cat' && s0.nextRank!.xpToGo === 100 && s5.rankNo === 4 && s5.nextRank!.xpToGo === xpForLevel(6) - (xpForLevel(5) + 10));
ok('standing: next tier is named; at GOAT there is nothing above', s0.nextTier!.tier === 'Bronze' && top.rank === 'GOAT' && top.nextRank === null && top.nextTier === null);
ok('reaching GOAT takes real, steady training (thousands of XP)', xpForLevel(21) >= 10000);

const b = placeBoard([
  { id: 'a', username: 'amy', avatar: 'x', value: 300, level: 5, you: false }, { id: 'b', username: 'bo', avatar: 'x', value: 300, level: 4, you: false },
  { id: 'c', username: 'cy', avatar: 'x', value: 120, level: 3, you: true }, { id: 'd', username: 'di', avatar: 'x', value: 0, level: 1, you: false },
]);
ok('ties share a place (1, 1, 3, 4)', b.map((e) => e.place).join() === '1,1,3,4');
ok('the viewer line points to the next step up', boardLine(b, 'XP') === '181 XP to move up to #1. Every session counts.');
const meLast = placeBoard([{ id: 'a', username: 'a', avatar: 'x', value: 50, level: 2, you: false }, { id: 'm', username: 'm', avatar: 'x', value: 0, level: 1, you: true }]);
ok('even at the bottom the copy never says last or loss', !/last|lose|losing|behind|worst/i.test(boardLine(meLast, 'XP')) && /to move up/.test(boardLine(meLast, 'XP')));
ok('top spot and joining lines', /Top of the board/.test(boardLine(placeBoard([{ id: 'm', username: 'm', avatar: 'x', value: 9, level: 1, you: true }, { id: 'a', username: 'a', avatar: 'x', value: 1, level: 1, you: false }]), 'XP')) && /Join to see/.test(boardLine(b.filter((e) => !e.you), 'XP')));
console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
