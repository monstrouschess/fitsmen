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
  allergies?: string[];         // keys from ALLERGIES to leave out
  diet?: Diet;                  // 'any' | 'vegetarian' | 'vegan'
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
    if ((f.allergies?.length || (f.diet && f.diet !== 'any')) && !fitsNeeds(lib, row, f.allergies ?? [], f.diet ?? 'any')) continue;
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

/* ---------------- Quick picks (the Recipes home page) ---------------- */
/** Well-known, quick, everyday dishes (about 40 minutes or less), by meal. Picked by hand from the library by title. */
export const QUICK_PICKS: Record<'breakfast' | 'lunch' | 'dinner', string[]> = {
  breakfast: ['French Toast', 'Basic Scrambled Eggs', 'Cheese Omelette', 'Oat Porridge', 'Banana Pancakes', 'Indian Omelet', 'Peanut Butter Banana Oatmeal',
    'Upma (Indian Semolina Porridge)', 'Spinach Mushroom Omelet', 'Strawberry And Banana Smoothie', 'Shakshuka (2)', 'Peanut Butter Banana Smoothie'],
  lunch: ['Chicken Fried Rice', 'Simple Chicken Salad', 'Tuna Salad', 'Grilled Cheese Sandwich (2)', 'Turkey Wrap', 'Chicken Quesadilla',
    'Pasta with Corn and Tuna', 'Fried Rice (Vegetarian)', 'Vegetable Soup', 'Khichdi (South Asian Rice and Lentils)', 'Tuna Fried Rice', 'Red Lentil Soup'],
  dinner: ['Chicken Fajitas', 'Chicken Biryani', 'Beef Stir-Fry', 'Indian Moong Dal', 'Chickpea Curry (Masaledaar Chole)', 'Potato and Cauliflower Curry (Aloo Gobi)',
    'Pasta with Budget Bolognese Sauce', 'Baked Chicken Breasts', 'Grilled Salmon with Lemon Butter Sauce', 'Tadka Dhal (Spiced Lentil Curry) (2)', 'Hamburger', 'Tomato Pasta'],
};
export const QUICK_TITLE = { breakfast: 'Quick breakfasts', lunch: 'Quick lunches', dinner: 'Quick dinners' } as const;
/** The quick picks that are in this library, in the order above. */
export function quickPicks(lib: Library, meal: keyof typeof QUICK_PICKS): Row[] {
  const byTitle = new Map(lib.rows.map((r) => [r[1], r] as const));
  return QUICK_PICKS[meal].map((t) => byTitle.get(t)).filter((r): r is Row => !!r);
}

/** Cuisine names as people say them ("Indian" first). */
export const cuisineLabel = (c: string) => (c === 'South Asian' ? 'Indian' : c);

/* ---------------- Allergies and diets ---------------- */
// Worked out from each recipe's main ingredients. Sauces and spices are not tracked, so the recipe page also checks the
// full ingredient list and says what it finds. Always read the ingredients if an allergy is serious.
export const ALLERGIES: [key: string, label: string, foods: string[]][] = [
  ['nuts', 'Tree nuts', ['nuts']], ['peanut', 'Peanuts', ['peanut']], ['dairy', 'Milk / dairy', ['milk', 'butter', 'cheese', 'yogurt', 'cream']],
  ['egg', 'Eggs', ['egg']], ['gluten', 'Gluten / wheat', ['flour', 'bread', 'pasta', 'couscous', 'semolina', 'tortilla', 'oats']],
  ['fish', 'Fish', ['fish', 'salmon', 'tuna']], ['sesame', 'Sesame', ['seeds']], ['soy', 'Soy', ['tofu']],
];
export const DIETS = [['any', 'Anything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']] as const;
export type Diet = (typeof DIETS)[number][0];
const ANIMAL = ['chicken', 'beef', 'mince', 'lamb', 'turkey', 'fish', 'salmon', 'tuna'];
const ANIMAL_PRODUCT = ['egg', 'milk', 'butter', 'cheese', 'yogurt', 'cream'];
/** Does this recipe fit the allergies and diet? Uses the main (not optional) ingredients. */
export function fitsNeeds(lib: Library, row: Row, allergies: string[], diet: Diet): boolean {
  const keys = new Set(row[8].map((i) => lib.meta.foods[i]?.[0]));
  for (const a of allergies) { const al = ALLERGIES.find((x) => x[0] === a); if (al && al[2].some((f) => keys.has(f))) return false; }
  if (diet !== 'any' && (row[10] === 1 || ANIMAL.some((f) => keys.has(f)))) return false;
  if (diet === 'vegan' && ANIMAL_PRODUCT.some((f) => keys.has(f))) return false;
  return true;
}
/** Words in the full ingredient list that matter for allergies (shown on the recipe page). */
const ALLERGEN_WORDS: [string, RegExp][] = [
  ['Tree nuts', /\b(almonds?|cashews?|walnuts?|pecans?|hazelnuts?|pistachios?|pine nuts?|macadamias?|nuts)\b/i], ['Peanuts', /\b(peanuts?|groundnuts?|peanut butter)\b/i],
  ['Milk', /\b(milk|butter|cheese|cream|yogh?urt|ghee|paneer|buttermilk|curd)\b(?<!(coconut|almond|soy|oat|peanut) (milk|butter|cream))/i], ['Eggs', /\beggs?\b/i],
  ['Gluten', /\b(flour|bread|pasta|spaghetti|noodles?|couscous|semolina|wheat|barley|rye|tortillas?|breadcrumbs?|soy sauce|pita|naan|rava|sooji)\b/i],
  ['Fish', /\b(fish|salmon|tuna|cod|anchov(y|ies)|sardines?|fish sauce)\b/i], ['Sesame', /\b(sesame|tahini)\b/i], ['Soy', /\b(soy|soya|tofu|tempeh|edamame)\b/i],
];
export function allergensIn(lines: string[]): string[] {
  const text = lines.filter((l) => !l.startsWith('# ')).join(' \n ');
  return ALLERGEN_WORDS.filter(([, re]) => re.test(text)).map(([n]) => n);
}

/* ---------------- Cook mode ---------------- */
/** The first time in a step ("simmer for 10–15 minutes" -> 15 minutes in seconds), for its timer button. null if none. */
export function stepTimer(step: string): { seconds: number; label: string } | null {
  const m = step.match(/(\d+(?:\.\d+)?)\s*(?:(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*)?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/i);
  if (!m) return null;
  const n = Number(m[2] ?? m[1]); const u = m[3].toLowerCase();
  const seconds = Math.round(u.startsWith('h') ? n * 3600 : u.startsWith('s') ? n : n * 60);
  if (seconds < 10 || seconds > 4 * 3600) return null;
  return { seconds, label: u.startsWith('h') ? `${n} h` : u.startsWith('s') ? `${n} s` : `${n} min` };
}
