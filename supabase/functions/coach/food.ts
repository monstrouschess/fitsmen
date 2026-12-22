// Plate photos and recipe ideas through the same server-side AI key as the coach. The AI describes what it sees, groups
// foods roughly, rates the plate healthy or less healthy (one structured field, shown green or red), suggests additions
// and recipes. It never says whether to eat, gives no calorie numbers and no weight comments, and free text carries no
// good/bad labels. Output is validated here before it reaches the app.
export const FOOD_RULES = `You help people in FITSMEN, a free fitness app used by teenagers and adults, understand their food in a neutral, educational way.
Strict rules:
- Never say whether someone should or should not eat something. Never tell anyone to skip, avoid, limit or reduce food.
- The only numbers are the per-food "kcal" and "protein_g" estimate fields (the app adds them up for the person's own daily range). Never write calorie, kcal or gram numbers in why, notes, ideas or recipes. No portion targets, no weight or body comments.
- Never call foods good, bad, healthy, unhealthy, clean, junk, cheat, guilty or sinful in notes, ideas or recipes. Describe them plainly.
- The only rating is the "verdict" field: "healthy" when the plate is fairly balanced (a protein source, some veg or fruit, and not mostly fried food, sweets or sugary drinks), otherwise "less_healthy". It rates the meal, never the person, and is never a reason to skip a meal.
- "why" is one short, kind sentence about the food that explains the verdict, with no numbers.
- Ideas are gentle additions that round out a meal (for example "some fruit on the side"), never removals.
- If the photo does not show food, say so and return no foods.
- If halal is requested, recipes must use no pork, no pork products and no alcohol, and use halal meat if meat is used.
- Keep recipes simple, affordable and safe for a teenager to cook (no raw meat tasting, no deep-frying).
- Reply with ONE JSON object only, no other text.`;

export const PLATE_FORMAT = `JSON shape:
{"verdict":"healthy|less_healthy","why":"one short sentence",
 "foods":[{"name":"short name","portion":"plain words like 'a handful' or 'one bowl'","kcal":350,"protein_g":20}],
 "groups":{"protein":"none|a little|some|plenty","carbs":"none|a little|some|plenty","veg_fruit":"none|a little|some|plenty","fats":"none|a little|some|plenty"},
 "notes":["one or two neutral observations about what is on the plate"],
 "ideas":["one or two easy additions that could round it out"],
 "recipes":[{"title":"...","minutes":20,"ingredients":["..."],"steps":["..."]}],
 "confidence":"low|medium|high"}
kcal and protein_g are your best estimate for the portion in the photo (whole numbers). Give 1 or 2 recipes inspired by the plate.`;

export const RECIPE_FORMAT = `JSON shape: {"recipes":[{"title":"...","minutes":20,"ingredients":["..."],"steps":["..."]}]} with exactly 3 recipes.`;

const BANNED = /\b(calories?|kcal|deficit|lose weight|weight[- ]loss|fat[- ]burning|burn (it )?off|skip|avoid|cut (out|down|back)|limit|reduce|restrict|guilt|guilty|cheat|junk|unhealthy|healthy|clean eating|bad food|good food|sinful|naughty|detox|diet)\b/i;
const LEVELS = ['none', 'a little', 'some', 'plenty'];
const s = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => s(x, max)).filter((x): x is string => !!x && !BANNED.test(x)).slice(0, n) : []);

export type Recipe = { title: string; minutes: number | null; ingredients: string[]; steps: string[] };
export function cleanRecipes(v: unknown, halal: boolean): Recipe[] {
  if (!Array.isArray(v)) return [];
  return v.map((r: any) => ({ title: s(r?.title, 80), minutes: Number.isInteger(r?.minutes) && r.minutes > 0 && r.minutes <= 240 ? r.minutes : null, ingredients: list(r?.ingredients, 15, 80), steps: list(r?.steps, 10, 240) }))
    .filter((r): r is Recipe => !!r.title && !BANNED.test(r.title) && r.ingredients.length > 0 && r.steps.length > 0)
    // Server-side safety net for halal requests: drop any recipe that still mentions pork or alcohol.
    .filter((r) => !halal || !/\b(pork|bacon|ham|lard|prosciutto|chorizo|salami|pepperoni|wine|beer|rum|brandy|vodka|whisk(e)?y|liqueur|sake|mirin)\b/i.test([r.title, ...r.ingredients, ...r.steps].join(' ')))
    .slice(0, 3);
}
const json = (text: string): any => { const m = text.match(/\{[\s\S]*\}/); if (!m) return null; try { return JSON.parse(m[0]); } catch { return null; } };

export function parsePlate(text: string, halal: boolean) {
  const j = json(text); if (!j || typeof j !== 'object') return null;
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? Math.round(v) : undefined);
  const foods = Array.isArray(j.foods) ? j.foods.map((f: any) => ({ name: s(f?.name, 60), portion: s(f?.portion, 40), kcal: n(f?.kcal, 3000), protein: n(f?.protein_g, 200) })).filter((f: any) => f.name && !BANNED.test(f.name)).slice(0, 12) : [];
  const g = j.groups ?? {};
  const lvl = (v: unknown) => (typeof v === 'string' && LEVELS.includes(v) ? v : null);
  const groups = { protein: lvl(g.protein), carbs: lvl(g.carbs), vegFruit: lvl(g.veg_fruit), fats: lvl(g.fats) };
  return {
    foods, groups, ...verdictOf(j, groups, foods.length),
    notes: list(j.notes, 2, 200), ideas: list(j.ideas, 2, 160), recipes: cleanRecipes(j.recipes, halal),
    confidence: ['low', 'medium', 'high'].includes(j.confidence) ? j.confidence : 'low',
  };
}
/** The AI's verdict if it gave a valid one; otherwise worked out from the food groups; null when there is nothing to rate. */
function verdictOf(j: any, gr: { protein: string | null; vegFruit: string | null }, nFoods: number): { verdict: 'healthy' | 'less_healthy' | null; why: string | null } {
  if (!nFoods) return { verdict: null, why: null };
  const why = s(j.why, 160);
  const safeWhy = why && !BANNED.test(why) ? why : null;
  if (j.verdict === 'healthy' || j.verdict === 'less_healthy') return { verdict: j.verdict, why: safeWhy };
  if (!gr.protein || !gr.vegFruit) return { verdict: null, why: null };
  const ok = gr.protein !== 'none' && gr.vegFruit !== 'none';
  return { verdict: ok ? 'healthy' : 'less_healthy', why: ok ? 'It has a protein source and some veg or fruit.' : gr.vegFruit === 'none' ? 'There is no veg or fruit on this plate.' : 'There is no clear protein source on this plate.' };
}
export function parseRecipes(text: string, halal: boolean) { const j = json(text); return j ? cleanRecipes(j.recipes, halal) : null; }

/** Validates an image upload: JPEG or PNG, base64, at most about 1.5 MB. */
export function checkImage(image: unknown, mediaType: unknown): { ok: true; image: string; mediaType: 'image/jpeg' | 'image/png' } | { ok: false } {
  if (typeof image !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(image.slice(0, 200)) || image.length < 100 || image.length > 2_000_000) return { ok: false };
  if (mediaType !== 'image/jpeg' && mediaType !== 'image/png') return { ok: false };
  return { ok: true, image: image.replace(/\s/g, ''), mediaType };
}

// "Add your own food": a calorie and protein estimate for one typed food and amount (when it is not in the app's list).
export const ESTIMATE_FORMAT = `Estimate the energy and protein of the food the person names, for the amount they give. Use typical home or shop portions.
Reply with JSON only: {"kcal": number, "protein_g": number, "grams": number, "food": "short clean name"}. grams = your estimate of the total weight.
If it is not a food or drink, reply {"kcal": 0}.`;
export function parseEstimate(text: string): { kcal: number; protein?: number; grams?: number; food?: string } | null {
  const j = json(text); if (!j || typeof j !== 'object') return null;
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : undefined);
  const kcal = n(j.kcal, 5000); if (kcal === undefined || kcal === 0) return null;
  const food = s(j.food, 60);
  return { kcal, ...(n(j.protein_g, 300) !== undefined ? { protein: n(j.protein_g, 300) } : {}), ...(n(j.grams, 5000) ? { grams: n(j.grams, 5000) } : {}), ...(food && !BANNED.test(food) ? { food } : {}) };
}
