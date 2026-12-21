// The offline halal recipe library: about 2,900 recipes from the Wikibooks Cookbook (CC BY-SA 4.0), built by
// tools/recipes/build.mjs. Everything is halal (Hanafi): no pork, alcohol, gelatin or shellfish, and no switch to show them.
// Pure filtering logic here (tested with tsx); the data is read from the phone by the FITSMEN native module.
const nativeLib = (): { recipeIndex(): Promise<string>; recipe(id: number): Promise<string | null> } | null => {
  try { return require('expo').requireOptionalNativeModule('FitsmenFocusLock'); } catch { return null; }
};

export type LibMeta = {
  source: string; license: string; licenseUrl: string; sourceUrl: string; built: string; count: number;
  meals: string[]; cuisines: string[]; equipment: [string, string][]; foods: [string, string, string][]; groups: [string, string][];
};
/** [id, title, meals bitmask, cuisine (-1 none), minutes, estimated, difficulty, equipment bitmask, food items, optional items, meat] */
export type Row = [number, string, number, number, number, 0 | 1, number, number, number[], number[], 0 | 1];
export type Library = { meta: LibMeta; rows: Row[] };
export type FullRecipe = { u: string; s?: string; i: string[]; e?: string[]; p: string[]; h?: string[] };

export const MEAL_LABEL: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', dessert: 'Desserts', drink: 'Drinks', side: 'Sides and sauces' };
/** Equipment almost every kitchen has, ticked to start with. */
export const DEFAULT_EQUIPMENT = ['stove', 'oven', 'microwave'];

export type Filters = {
  q: string;
  meal: string | null;          // one of meta.meals
  cuisine: number | null;       // index into meta.cuisines
  have: string[];               // food item keys the user has (empty = not using "what I have")
  missingOk: number;            // how many needed foods may be missing (0 = only what I have)
  equipment: string[];          // equipment keys the user has (all = no limit)
  maxMinutes: number | null;
};
export const NO_FILTERS: Filters = { q: '', meal: null, cuisine: null, have: [], missingOk: 1, equipment: [], maxMinutes: null };

export type Match = { row: Row; missing: string[] };
/** Breakfast, lunch and dinner first, then snacks and desserts, then drinks, then sides and sauces. */
function mealOrder(meta: LibMeta, meals: number): number {
  const has = (m: string) => { const i = meta.meals.indexOf(m); return i >= 0 && (meals & (1 << i)) !== 0; };
  return has('breakfast') || has('lunch') || has('dinner') ? 0 : has('snack') || has('dessert') ? 1 : has('drink') ? 2 : 3;
}
/** Recipes that pass the filters. With "what I have": fewest missing foods first, then the ones using more of your food.
 *  Otherwise: proper meals first, then A to Z. */
export function filterRecipes(lib: Library, f: Filters): Match[] {
  const { meta } = lib;
  const mealBit = f.meal ? meta.meals.indexOf(f.meal) : -1;
  const haveSet = new Set(f.have);
  const usingHave = f.have.length > 0;
  let equipMask = 0; meta.equipment.forEach(([k], i) => { if (f.equipment.includes(k)) equipMask |= 1 << i; });
  const usingEquip = f.equipment.length > 0;
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out: Match[] = [];
  for (const row of lib.rows) {
    const [, title, meals, cuisine, minutes, , , equip, items] = row;
    if (mealBit >= 0 && !(meals & (1 << mealBit))) continue;
    if (f.cuisine !== null && cuisine !== f.cuisine) continue;
    if (f.maxMinutes !== null && minutes > f.maxMinutes) continue;
    if (usingEquip && (equip & ~equipMask) !== 0) continue;
    if (words.length) {
      const hay = (title + ' ' + items.map((i) => meta.foods[i]?.[1] ?? '').join(' ')).toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
    }
    const missing = usingHave ? items.map((i) => meta.foods[i]).filter((x) => x && !haveSet.has(x[0])).map((x) => x[1]) : [];
    if (usingHave && missing.length > f.missingOk) continue;
    if (usingHave && items.length === 0) continue;   // nothing to match on (spice mixes, drinks of water and sugar)
    out.push({ row, missing });
  }
  if (usingHave) return out.sort((a, b) => a.missing.length - b.missing.length || b.row[8].length - a.row[8].length || a.row[4] - b.row[4] || a.row[1].localeCompare(b.row[1]));
  return out.sort((a, b) => mealOrder(meta, a.row[2]) - mealOrder(meta, b.row[2]) || a.row[1].localeCompare(b.row[1]));
}

/** "25 min" or "about 25 min", "1 h 30 min". */
export function timeLabel(row: Row): string {
  const m = row[4]; const t = m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
  return row[5] ? `about ${t}` : t;
}
export function equipmentLabels(lib: Library, row: Row): string[] { return lib.meta.equipment.filter((_, i) => row[7] & (1 << i)).map(([, l]) => l); }
export function mealsOf(lib: Library, row: Row): string[] { return lib.meta.meals.filter((_, i) => row[2] & (1 << i)); }
export const sourceUrl = (r: FullRecipe) => `https://en.wikibooks.org/wiki/${r.u}`;
/** Food items grouped for the "What do you have?" picker: [[groupKey, label, [[key, label]...]]...] */
export function foodGroups(meta: LibMeta): [string, string, [string, string][]][] {
  return meta.groups.map(([g, label]) => [g, label, meta.foods.filter((f) => f[2] === g).map(([k, l]) => [k, l] as [string, string])]);
}

let cache: Promise<Library | null> | null = null;
/** Loads the library once. null when this build has no library (web preview, Expo Go). */
export function loadLibrary(): Promise<Library | null> {
  if (!cache) cache = (async () => { try { const s = await nativeLib()?.recipeIndex(); return s ? (JSON.parse(s) as Library) : null; } catch { return null; } })();
  return cache;
}
export async function loadRecipe(id: number): Promise<FullRecipe | null> {
  try { const s = await nativeLib()?.recipe(id); return s ? (JSON.parse(s) as FullRecipe) : null; } catch { return null; }
}
