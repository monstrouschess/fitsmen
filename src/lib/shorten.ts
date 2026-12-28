// "Your days are very long": a shorter copy of the plan, at most 6 exercises a day. Moves that only appear on a few days stay
// where they are; moves that were on nearly every day are spread over the week instead. Nothing changes until the person approves it.
import { itemAmount, itemName } from './programmeItems';
import type { Item, Programme } from '../store';
export const LONG_DAY = 9, SHORT_DAY = 6;
export const isLong = (p: Programme | null) => !!p && p.days.some((d) => d && d.items.length >= LONG_DAY);

export function shortenPlan(p: Programme, max = SHORT_DAY): { programme: Programme; leftOut: string[] } {
  const train = p.days.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  const count = new Map<string, number>(); for (const i of train) for (const it of p.days[i]!.items) count.set(it.id, (count.get(it.id) ?? 0) + 1);
  const everyDay = (it: Item) => train.length >= 4 && count.get(it.id)! > train.length * 0.65;
  const keep = new Map(train.map((i) => [i, p.days[i]!.items.filter((it) => !everyDay(it)).slice(0, max)]));
  const spread = [...new Set(train.flatMap((i) => p.days[i]!.items.filter(everyDay).map((it) => it.id)))];
  for (let round = 0; round < 2; round++) for (const id of spread) {
    const on = train.filter((i) => keep.get(i)!.some((x) => x.id === id));
    // The emptiest day that had this move, not next to a day that already has it.
    const day = train.filter((i) => !on.includes(i) && keep.get(i)!.length < (round ? max - 1 : max) && p.days[i]!.items.some((x) => x.id === id) && !on.some((o) => Math.abs(o - i) === 1))
      .sort((a, b) => keep.get(a)!.length - keep.get(b)!.length || a - b)[0];
    if (day !== undefined) keep.get(day)!.push(p.days[day]!.items.find((x) => x.id === id)!);
  }
  const days = p.days.map((d, i) => (d ? { ...d, items: d.items.filter((it) => keep.get(i)!.includes(it)) } : null));
  const left = new Set(days.flatMap((d) => d?.items.map((x) => x.id) ?? [])); const names = new Map(train.flatMap((i) => p.days[i]!.items.map((it) => [it.id, itemName(it)] as const)));
  return { programme: { ...p, days }, leftOut: [...names].filter(([id]) => !left.has(id)).map(([, n]) => n) };
}
export const dayLines = (items: Item[]) => items.map((it) => `${itemName(it)}, ${itemAmount(it)}`);
