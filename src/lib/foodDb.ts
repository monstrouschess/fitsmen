// Scan anything: the offline Australia + New Zealand list first (works with no internet), then Open Food Facts online,
// and if a product is in neither, the ingredients can be photographed and read on the phone (see readIngredients).
// Loaded lazily so this file also runs in tests (no native module there).
const foodLine = (code: string): string | null => { try { return require('./focusLock').foodLine(code); } catch { return null; } };
import { lookupBarcode, FoodError, barcodeVariants, validBarcode, type Food } from './food';
import { fillFrom, needsMore } from './packFood';
import { CODE_STATUS, reasonById, halalCheck, type HalalResult } from './halal';

/** Turns one offline line into a Food. Exported for tests. */
export function parseLine(line: string): Food | null {
  const f = line.split('\t'); if (f.length < 12) return null;
  const n = (s: string) => (s === '' ? undefined : Number(s));
  const [code, name, brand, quantity, serving, kcal, protein, carbs, fat, st, ids, hasIng] = f;
  const per100g = { energyKcal: n(kcal), protein: n(protein), carbs: n(carbs), fat: n(fat) };
  (Object.keys(per100g) as (keyof typeof per100g)[]).forEach((k) => per100g[k] === undefined && delete per100g[k]);
  const sg = n(serving);
  const perServing = sg && per100g.energyKcal !== undefined ? { energyKcal: Math.round((per100g.energyKcal * sg) / 100), ...(per100g.protein !== undefined ? { protein: Math.round((per100g.protein * sg) / 10) / 10 } : {}) } : null;
  const halal: HalalResult = { status: CODE_STATUS[st] ?? 'unknown', reasons: (ids ? ids.split(',').map(Number).map(reasonById).filter(Boolean) : []) as HalalResult['reasons'], madhhab: 'hanafi' };
  const listed = Object.keys(per100g).length;
  return {
    code, name: name.replace(/^\d{6,}\s+(?=\S)/, '') || 'Unnamed product', brand: brand || undefined, quantity: quantity || undefined, servingSize: sg ? `${sg} g` : undefined,
    per100g, perServing, halal, allergens: [], traces: [], ingredients: undefined,
    notes: [hasIng === '1' ? 'From the offline list on your phone. Ingredients were checked when the list was made.' : 'From the offline list on your phone. It has no ingredients list, so photograph the ingredients to check halal.'],
    completeness: listed >= 4 ? 'listed' : listed ? 'partial' : 'none',
  };
}
/** Products found online are kept on the phone (the newest 400), so the next scan works with no internet. */
const SEEN = 'fitsmen:seen-products', SEEN_MAX = 400;
const storage = (): any => { try { return require('@react-native-async-storage/async-storage').default; } catch { return null; } };
export function addSeen(list: Food[], f: Food): Food[] { return [f, ...list.filter((x) => x.code !== f.code)].slice(0, SEEN_MAX); }
const readSeen = async (): Promise<Food[]> => { try { return JSON.parse((await storage()?.getItem(SEEN)) ?? '[]'); } catch { return []; } };
const remember = async (f: Food) => { try { await storage()?.setItem(SEEN, JSON.stringify(addSeen(await readSeen(), f))); } catch { /* storage full: nothing lost */ } };
export type Found = { food: Food; from: 'offline' | 'online' };

/** Offline first; online only if it is not on the phone, or has no ingredients there (then the wait is at most 3 s). Throws FoodError('not_found') when nobody knows it. */
export async function findFood(code: string, online = lookupBarcode, read = foodLine): Promise<Found> {
  const tries = barcodeVariants(code);
  const line = tries.map(read).find(Boolean) ?? null;
  const off = line ? parseLine(line) : null;
  if (off && off.halal.status !== 'unknown') return { food: off, from: 'offline' };
  const seen = (await readSeen()).find((f) => tries.includes(f.code)); let last: unknown = null;
  for (const c of tries.filter(validBarcode)) {
    try { const on = await online(c, undefined, off || seen ? 3000 : 12000); void remember(on); return { food: on, from: 'online' }; }
    catch (e) { last = e; if (!(e instanceof FoodError && e.kind === 'not_found')) break; }   // offline or slow: do not try again
  }
  if (seen) return { food: seen, from: 'offline' };
  if (off) return { food: off, from: 'offline' };
  throw last instanceof FoodError ? last : new FoodError('not_found');
}

/** The numbers the phone's copy lacks (kcal or sugars): from products seen before, else online. The same food comes back if there is nothing more. */
export async function fillNutrition(f: Food, online = lookupBarcode): Promise<Food> {
  if (!needsMore(f)) return f;
  const seen = (await readSeen()).find((x) => barcodeVariants(f.code).includes(x.code));
  if (seen) return fillFrom(f, seen);
  if (!validBarcode(f.code)) return f;
  try { const on = await online(f.code, undefined, 6000); void remember(on); return fillFrom(f, on); } catch { return f; }
}

/** Reads the ingredients from a photo on the phone (ML Kit, no internet) and checks them. */
export async function readIngredients(uri: string): Promise<{ text: string; halal: HalalResult } | null> {
  let ocr: any; try { ocr = require('@react-native-ml-kit/text-recognition').default; } catch { return null; }
  if (!ocr?.recognize) return null;
  const r = await ocr.recognize(uri);
  const text = String(r?.text ?? '').replace(/\s+/g, ' ').trim();
  // Halal logos printed on the pack show up as words; the checker treats "halal" in the labels as certified.
  const labels = /\b(halal certified|certified halal|afic|iccv|fianz|halal australia)\b/i.test(text) ? ['en:halal'] : [];
  return { text, halal: halalCheck(labels, text) };
}
