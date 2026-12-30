// A scanned product to something you ate: pack and serving sizes, and what is in the amount you had. Pure, tested in scripts/test-packet.ts.
// Only what the product lists is used; nothing is guessed. For drinks, "per 100 g" values are per 100 ml.
import type { Food, Nutrients } from './food';
import { MAX_NAME, type MealFood } from './meals';

export type Size = { amount: number; unit: 'g' | 'ml'; count: number };
const NUM = '(\\d+(?:[.,]\\d+)?)', SIZE = new RegExp(`${NUM}\\s*(kg|g|gr|grams?|ml|cl|l|litres?|liters?)\\b`, 'i');
/** "160 g", "1.8kg", "1 pot (125g)", "6 x 100 g" (count 6, 100 g each). null when no weight or volume is given. */
export function parseSize(text: string | undefined): Size | null {
  const t = (text ?? '').toLowerCase(); const m = t.match(SIZE); if (!m) return null;
  const u = m[2], n = Number(m[1].replace(',', '.'));
  const [mul, unit]: [number, 'g' | 'ml'] = u === 'kg' ? [1000, 'g'] : u[0] === 'g' ? [1, 'g'] : u === 'ml' ? [1, 'ml'] : u === 'cl' ? [10, 'ml'] : [1000, 'ml'];
  const amount = Math.round(n * mul * 10) / 10; if (!(amount > 0 && amount <= 20000)) return null;
  const before = t.slice(0, m.index).match(/(\d{1,3})\s*[x×*]\s*$/); const after = t.slice(m.index! + m[0].length).match(/^\s*[x×*]\s*(\d{1,3})\b/);
  return { amount, unit, count: Math.max(1, Number((before ?? after)?.[1] ?? 1)) };
}

export type Choice = { id: 'serving' | 'pack' | 'one' | 'amount'; label: string; each: number; unit: 'g' | 'ml' };
/** The ways to say how much you had. The first one is the best guess: a small pack is usually eaten whole. */
export function choicesFor(f: Pick<Food, 'quantity' | 'servingSize'>): Choice[] {
  const pack = parseSize(f.quantity), serve = parseSize(f.servingSize); const unit = pack?.unit ?? serve?.unit ?? 'g';
  const out: Choice[] = [];
  const P: Choice | null = pack ? (pack.count > 1 ? { id: 'one', label: `One from the pack (${pack.amount} ${pack.unit})`, each: pack.amount, unit: pack.unit } : { id: 'pack', label: `Whole pack (${pack.amount} ${pack.unit})`, each: pack.amount, unit: pack.unit }) : null;
  const S: Choice | null = serve && serve.amount !== P?.each ? { id: 'serving', label: `Serving (${serve.amount} ${serve.unit})`, each: serve.amount, unit: serve.unit } : null;
  if (P && P.each <= 250) out.push(P); if (S) out.push(S); if (P && P.each > 250) out.push(P);
  return [...out, { id: 'amount', label: unit === 'ml' ? 'Millilitres' : 'Grams', each: 1, unit }];
}
/** "1 pack (160 g)", "2 servings (60 g)", "85 g". */
export function eatenText(c: Choice, n: number): string {
  const total = `${Math.round(c.each * n * 10) / 10} ${c.unit}`; if (c.id === 'amount') return total;
  const one = n <= 1, word = c.id === 'serving' ? (one ? 'serving' : 'servings') : (one ? 'pack' : 'packs');
  return `${n} ${word} (${total})`;
}

const MAX_100: Partial<Record<keyof Nutrients, number>> = { energyKcal: 900, protein: 100, carbs: 100, sugars: 100, fat: 100, saturatedFat: 100, fibre: 100, salt: 100 };
/** What is in 100 g. Impossible numbers (typing mistakes in the database) are left out; a serving is converted when only that is listed. */
export function per100(f: Pick<Food, 'per100g' | 'perServing' | 'servingSize'>): Nutrients {
  const g = parseSize(f.servingSize)?.amount; const out: Nutrients = {};
  for (const k of Object.keys(MAX_100) as (keyof Nutrients)[]) {
    const s = f.perServing?.[k]; const v = f.per100g[k] ?? (s !== undefined && g ? (s / g) * 100 : undefined);
    if (v !== undefined && v >= 0 && v <= MAX_100[k]!) out[k] = v;
  }
  return out;
}
export function nutrientsIn(f: Pick<Food, 'per100g' | 'perServing' | 'servingSize'>, grams: number): Nutrients {
  const p = per100(f); const out: Nutrients = {};
  for (const k of Object.keys(p) as (keyof Nutrients)[]) { const v = (p[k]! * grams) / 100; out[k] = k === 'energyKcal' ? Math.round(v) : Math.round(v * 10) / 10; }
  return out;
}
/** The line that goes into today's meal. */
export function packedFood(name: string, code: string | undefined, amount: string, n: Nutrients): MealFood {
  const pick = { kcal: n.energyKcal, protein: n.protein, carbs: n.carbs, fat: n.fat, sugars: n.sugars };
  return { name: name.trim().slice(0, MAX_NAME), ...(code ? { code } : {}), ...(amount ? { amount } : {}), ...Object.fromEntries(Object.entries(pick).filter(([, v]) => v !== undefined)), source: 'barcode' };
}
/** Adds numbers that the phone's copy lacks (sugars, or kcal) from a second copy; numbers it already has are kept. */
export const fillFrom = (f: Food, more: Food): Food => ({ ...f, per100g: { ...per100(more), ...per100(f) }, servingSize: f.servingSize ?? more.servingSize, quantity: f.quantity ?? more.quantity });
export const needsMore = (f: Food): boolean => !!f.code && (per100(f).energyKcal === undefined || per100(f).sugars === undefined);
