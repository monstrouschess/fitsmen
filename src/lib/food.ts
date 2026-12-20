// Food lookup with Open Food Facts (free, no key, data edited by volunteers). Pure parsing + a small client with an
// injectable fetch so tests never touch the network. Numbers are shown only when the product actually lists them.
export type Nutrients = {
  energyKcal?: number; energyKj?: number; protein?: number; carbs?: number; sugars?: number; fat?: number; saturatedFat?: number; fibre?: number; salt?: number;
};
export type HalalStatus = 'certified' | 'not_halal' | 'check' | 'no_flags' | 'unknown';
export type Halal = { status: HalalStatus; reasons: string[] };
export type Food = {
  halal: Halal;
  code: string; name: string; brand?: string; quantity?: string; servingSize?: string;
  per100g: Nutrients; perServing: Nutrients | null;
  ingredients?: string; allergens: string[]; traces: string[];
  /** Plain-language notes about what is missing or estimated. */
  notes: string[];
  completeness: 'listed' | 'partial' | 'none';
  imageUrl?: string;
};

export const OFF_FIELDS = ['code', 'product_name', 'product_name_en', 'generic_name', 'brands', 'quantity', 'serving_size', 'nutriments', 'allergens_tags', 'traces_tags', 'ingredients_text', 'ingredients_text_en', 'image_front_small_url', 'labels_tags'].join(',');
export const NUTRIENT_ROWS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: 'energyKcal', label: 'Energy', unit: 'kcal' }, { key: 'protein', label: 'Protein', unit: 'g' }, { key: 'carbs', label: 'Carbohydrate', unit: 'g' },
  { key: 'sugars', label: 'of which sugars', unit: 'g' }, { key: 'fat', label: 'Fat', unit: 'g' }, { key: 'saturatedFat', label: 'of which saturates', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' }, { key: 'salt', label: 'Salt', unit: 'g' },
];
const CORE: (keyof Nutrients)[] = ['energyKcal', 'protein', 'carbs', 'fat'];

/** A finite, non-negative number from OFF (which sometimes sends strings or junk), else undefined. */
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 10) / 10 : undefined;
};
const tidy = (s: unknown, max = 200) => (typeof s === 'string' && s.trim() ? s.trim().replace(/\s+/g, ' ').slice(0, max) : undefined);
const tagName = (t: string) => { const v = t.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim(); return v ? v[0].toUpperCase() + v.slice(1) : ''; };

function nutrients(n: any, suffix: '_100g' | '_serving'): { values: Nutrients; kcalEstimated: boolean } {
  const g = (k: string) => num(n?.[k + suffix]);
  const v: Nutrients = { energyKcal: g('energy-kcal'), energyKj: g('energy-kj') ?? g('energy'), protein: g('proteins'), carbs: g('carbohydrates'), sugars: g('sugars'), fat: g('fat'), saturatedFat: g('saturated-fat'), fibre: g('fiber'), salt: g('salt') };
  let kcalEstimated = false;
  if (v.energyKcal === undefined && v.energyKj !== undefined) { v.energyKcal = Math.round(v.energyKj / 4.184); kcalEstimated = true; }
  for (const k of Object.keys(v) as (keyof Nutrients)[]) if (v[k] === undefined) delete v[k];
  return { values: v, kcalEstimated };
}

/** Turns one Open Food Facts product object into a Food. Returns null when there is nothing usable. */
export function parseProduct(p: any, code?: string): Food | null {
  if (!p || typeof p !== 'object') return null;
  const name = tidy(p.product_name_en, 120) ?? tidy(p.product_name, 120) ?? tidy(p.generic_name, 120);
  const barcode = String(p.code ?? code ?? '').replace(/\D/g, '');
  if (!name && !barcode) return null;
  const h = nutrients(p.nutriments, '_100g');
  const s = nutrients(p.nutriments, '_serving');
  const notes: string[] = [];
  const listed = CORE.filter((k) => h.values[k] !== undefined);
  const completeness: Food['completeness'] = listed.length === CORE.length ? 'listed' : listed.length || Object.keys(h.values).length ? 'partial' : 'none';
  if (completeness === 'none') notes.push('This product has no nutrition information in Open Food Facts yet. Check the packaging.');
  else if (completeness === 'partial') notes.push(`Not listed for this product: ${CORE.filter((k) => h.values[k] === undefined).map((k) => NUTRIENT_ROWS.find((r) => r.key === k)!.label.toLowerCase()).join(', ')}.`);
  if (h.kcalEstimated) notes.push('Energy in kcal is worked out from the kJ value on the label.');
  const servingSize = tidy(p.serving_size, 40);
  const perServing = servingSize && Object.keys(s.values).length ? s.values : null;
  if (perServing && s.kcalEstimated) notes.push('Per-serving kcal is worked out from kJ.');
  const ingredients = tidy(p.ingredients_text_en, 2000) ?? tidy(p.ingredients_text, 2000);
  if (!ingredients) notes.push('No ingredients list in the database.');
  const allergens = Array.isArray(p.allergens_tags) ? [...new Set(p.allergens_tags.map(String).map(tagName).filter(Boolean))] as string[] : [];
  const traces = Array.isArray(p.traces_tags) ? [...new Set(p.traces_tags.map(String).map(tagName).filter(Boolean))] as string[] : [];
  return {
    halal: halalCheck(p.labels_tags, ingredients),
    code: barcode, name: name ?? 'Unnamed product', brand: tidy(p.brands, 80)?.split(',')[0].trim(), quantity: tidy(p.quantity, 40), servingSize,
    per100g: h.values, perServing, ingredients, allergens, traces, notes, completeness,
    imageUrl: typeof p.image_front_small_url === 'string' && /^https:\/\//.test(p.image_front_small_url) ? p.image_front_small_url : undefined,
  };
}

/* ---------- halal guide (from the label and ingredients only; not a ruling or a certificate) ---------- */
const NOT_HALAL: [RegExp, string][] = [
  [/\b(pork|pig|pigs|swine|bacon|ham|hams|lard|pancetta|prosciutto|chorizo|salami|pepperoni)\b/i, 'pork or pork products'],
  [/\b(pork|porcine|pig)\s+(gelatine?|fat|rind|skin)\b/i, 'pork gelatine or fat'],
  [/\b(wine|beer|rum|brandy|whisk(e)?y|vodka|gin|liqueur|cider|sake|ethanol|alcohol)\b/i, 'alcohol'],
];
const CHECK: [RegExp, string][] = [
  [/\bgelatine?\b|\be ?441\b/i, 'gelatine (source not stated)'],
  [/\be ?47[12][a-f]?\b|mono-? ?and di-?glycerides/i, 'E471/E472 emulsifiers (can be animal-derived)'],
  [/\brennet\b/i, 'rennet (can be animal-derived)'],
  [/\b(carmine|cochineal|e ?120)\b/i, 'carmine (E120)'],
  [/\b(l-?cysteine|e ?920)\b/i, 'L-cysteine (E920)'],
  [/\b(animal fat|animal shortening|tallow|suet)\b/i, 'animal fat'],
  [/\b(chicken|beef|lamb|mutton|turkey|veal|duck|goat|meat|poultry)\b/i, 'meat or poultry (needs halal slaughter, which only certification shows)'],
];
export const HALAL_NOTE = 'A guide from the label and ingredients list, not a religious ruling or a certificate. Recipes change and lists can be incomplete. If it matters to you, look for a trusted halal certification on the pack.';
export const HALAL_LABEL: Record<HalalStatus, string> = {
  certified: 'Labelled halal', not_halal: 'Contains non-halal ingredients', check: 'Check this product', no_flags: 'No flagged ingredients', unknown: 'Not enough information',
};
export function halalCheck(labels: unknown, ingredients: string | undefined): Halal {
  const tags = Array.isArray(labels) ? labels.map(String) : [];
  if (tags.some((t) => /(^|:)halal\b/i.test(t))) return { status: 'certified', reasons: ['The product data lists a halal label.'] };
  if (!ingredients) return { status: 'unknown', reasons: ['There is no ingredients list in the database.'] };
  // Vinegar made from wine or beer, "sugar alcohols" and "alcohol-free" are not alcohol as an ingredient.
  const text = ingredients.replace(/\b(wine|beer|cider|malt|spirit)\s+vinegar\b/gi, 'vinegar').replace(/\bsugar alcohols?\b/gi, 'polyols').replace(/\balcohol[- ]free\b/gi, '');
  const bad = [...new Set(NOT_HALAL.filter(([re]) => re.test(text)).map(([, why]) => why))];
  if (bad.length) return { status: 'not_halal', reasons: bad.map((b) => `Ingredients mention ${b}.`) };
  const check = [...new Set(CHECK.filter(([re]) => re.test(text)).map(([, why]) => why))];
  if (check.length) return { status: 'check', reasons: check.map((c) => `Ingredients include ${c}.`) };
  return { status: 'no_flags', reasons: ['Nothing in the ingredients list is flagged, but the product is not labelled halal.'] };
}

/** GTIN check digit (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function validBarcode(raw: string): boolean {
  const d = raw.replace(/\s/g, '');
  if (!/^\d{8}$|^\d{12,14}$/.test(d)) return false;
  const digits = d.split('').map(Number); const check = digits.pop()!;
  const sum = digits.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export type FoodErrorKind = 'offline' | 'timeout' | 'not_found' | 'bad_barcode' | 'server' | 'empty_query';
export const FOOD_ERROR: Record<FoodErrorKind, string> = {
  offline: 'You seem to be offline. Food lookup needs an internet connection.',
  timeout: 'Open Food Facts is taking too long. Try again in a moment.',
  not_found: 'This product is not in Open Food Facts yet. You can still write it in a meal note.',
  bad_barcode: 'That does not look like a valid barcode. Check the digits.',
  server: 'Open Food Facts could not be reached right now. Try again later.',
  empty_query: 'Type at least 2 letters to search.',
};
export class FoodError extends Error { constructor(public kind: FoodErrorKind) { super(FOOD_ERROR[kind]); } }

type Fetch = (url: string, init?: any) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;
const BASE = 'https://world.openfoodfacts.org';
// Open Food Facts asks apps to identify themselves. No personal data is sent.
const HEADERS = { 'User-Agent': 'FITSMEN/0.1 (Android; free personal fitness app)' };

async function getJson(fetcher: Fetch, url: string, timeoutMs: number) {
  let res: Awaited<ReturnType<Fetch>>;
  try {
    res = await Promise.race([fetcher(url, { headers: HEADERS }), new Promise<never>((_, rej) => setTimeout(() => rej(new FoodError('timeout')), timeoutMs))]);
  } catch (e) { throw e instanceof FoodError ? e : new FoodError('offline'); }
  if (res.status === 404) throw new FoodError('not_found');
  if (!res.ok) throw new FoodError('server');
  try { return await res.json(); } catch { throw new FoodError('server'); }
}

export async function lookupBarcode(code: string, fetcher: Fetch = fetch as any, timeoutMs = 12000): Promise<Food> {
  const c = code.replace(/\s/g, '');
  if (!validBarcode(c)) throw new FoodError('bad_barcode');
  const j = await getJson(fetcher, `${BASE}/api/v2/product/${c}.json?fields=${OFF_FIELDS}`, timeoutMs);
  if (j?.status !== 1 || !j.product) throw new FoodError('not_found');
  const f = parseProduct(j.product, c);
  if (!f) throw new FoodError('not_found');
  return f;
}

export async function searchFoods(query: string, fetcher: Fetch = fetch as any, timeoutMs = 12000): Promise<Food[]> {
  const q = query.trim();
  if (q.length < 2) throw new FoodError('empty_query');
  const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q.slice(0, 80))}&search_simple=1&action=process&json=1&page_size=20&fields=${OFF_FIELDS}`;
  const j = await getJson(fetcher, url, timeoutMs);
  const list = Array.isArray(j?.products) ? j.products : [];
  return list.map((p: any) => parseProduct(p)).filter((f: Food | null): f is Food => !!f && f.name !== 'Unnamed product');
}

export const fmtNutrient = (v: number | undefined, unit: string) => (v === undefined ? 'Not listed' : `${v % 1 === 0 ? v : v.toFixed(1)} ${unit}`);
