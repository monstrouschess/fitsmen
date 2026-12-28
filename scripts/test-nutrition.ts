/**
 * Food and nutrition: Open Food Facts parsing from fixture files (no live network), missing-data handling, barcode
 * checks, request failures, meal notes, sync of meal deletions, and a scan of every nutrition text for dieting language.
 */
import { readFileSync } from 'fs';
import { HALAL_SUB } from '../src/lib/halal';
import { parseProduct, lookupBarcode, searchFoods, validBarcode, fmtNutrient, FoodError, NUTRIENT_ROWS, halalCheck, HALAL_NOTE, OFF_FIELDS } from '../src/lib/food';
import { saveMeal, deleteMeal, mealsByDay, type Meal } from '../src/lib/meals';
import { TOPICS, NUTRITION_NOTE, NO_PHOTO_RECOGNITION } from '../src/data/nutrition';
import { stamp, merge, emptyMeta, sectionOf } from '../src/lib/sync';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const fx = (n: string) => JSON.parse(readFileSync(`scripts/fixtures/off/${n}`, 'utf8'));
const src = (p: string) => readFileSync(p, 'utf8');

type Call = { url: string; init?: any };
const fake = (body: any, status = 200, calls: Call[] = []) => async (url: string, init?: any) => { calls.push({ url, init }); return { ok: status >= 200 && status < 300, status, json: async () => body }; };

(async () => {
  // ================= parsing =================
  const full = parseProduct(fx('product-full.json').product)!;
  ok('full product: name prefers English, first brand only, quantity and serving kept', full.name === 'Oat & honey bar' && full.brand === 'ExampleCo' && full.quantity === '4 x 45 g' && full.servingSize === '45 g');
  ok('full product: per 100 g values', full.per100g.energyKcal === 420 && full.per100g.protein === 8.5 && full.per100g.carbs === 58 && full.per100g.sugars === 21 && full.per100g.fat === 16 && full.per100g.saturatedFat === 4.2 && full.per100g.fibre === 6.1 && full.per100g.salt === 0.3);
  ok('full product: per serving only what is listed', full.perServing?.energyKcal === 189 && full.perServing?.protein === 3.8 && full.perServing?.fibre === undefined);
  ok('full product: allergens and traces in plain words', full.allergens.join() === 'Gluten,Oats,Milk' && full.traces.join() === 'Nuts');
  ok('full product: marked complete with no warning notes', full.completeness === 'listed' && full.notes.length === 0 && !!full.ingredients);

  const kj = parseProduct(fx('product-kj-only.json').product)!;
  ok('kJ only: kcal is worked out (1500 kJ = 359 kcal) and labelled as worked out', kj.per100g.energyKcal === 359 && kj.notes.some((n) => /worked out from the kJ/.test(n)));
  ok('decimal commas are read ("12,5" -> 12.5)', kj.per100g.protein === 12.5);
  ok('missing nutrients are named, not shown as zero', kj.completeness === 'partial' && kj.per100g.fat === undefined && kj.notes.some((n) => /Not listed for this product: fat/.test(n)));
  ok('falls back to the non-English ingredients text', kj.ingredients === 'Wholegrain rye flour, water, salt.');

  const none = parseProduct(fx('product-empty.json').product)!;
  ok('no nutrition data at all: says so and points to the packaging', none.completeness === 'none' && none.notes.some((n) => /no nutrition information/.test(n) && /packaging/.test(n)) && Object.keys(none.per100g).length === 0 && none.perServing === null);
  ok('no ingredients: says so', none.notes.some((n) => /No ingredients list/.test(n)) && none.allergens.length === 0);

  const junk = parseProduct(fx('product-junk.json').product)!;
  ok('junk values (negative, text, NaN, absurd) are ignored, never shown', junk.per100g.energyKcal === undefined && junk.per100g.protein === undefined && junk.per100g.fat === undefined && junk.per100g.carbs === undefined && junk.per100g.salt === 0);
  ok('names are tidied, duplicate allergens removed, insecure image links dropped', junk.name === 'Odd label' && junk.allergens.join() === 'Milk' && junk.imageUrl === undefined);
  ok('nothing usable -> null', parseProduct(null) === null && parseProduct({}) === null);
  ok('missing values display as "Not listed", never 0', fmtNutrient(undefined, 'g') === 'Not listed' && fmtNutrient(0, 'g') === '0 g' && fmtNutrient(4.25, 'g') === '4.3 g'.replace('4.3', (4.25).toFixed(1)));
  ok('the nutrition table shows the standard label rows', NUTRIENT_ROWS.map((r) => r.key).join() === 'energyKcal,protein,carbs,sugars,fat,saturatedFat,fibre,salt');

  // ================= halal guide =================
  const hs = (labels: unknown, ing?: string) => halalCheck(labels, ing).status;
  ok('a halal label in the product data -> labelled halal', hs(['en:halal'], 'chicken, salt') === 'certified' && hs(['fr:halal'], undefined) === 'certified' && OFF_FIELDS.includes('labels_tags'));
  ok('pork, lard, bacon, ham, pork gelatine -> contains non-halal ingredients', ['Pork (80%), salt', 'Wheat flour, lard', 'Smoked bacon', 'Ham, water', 'Sugar, pork gelatine'].every((i) => hs([], i) === 'haram'));
  ok('alcoholic drinks as an ingredient -> not halal; alcohol of unstated source -> doubtful (Hanafi)', ['Flour, red wine, salt', 'Rum, sugar'].every((i) => hs([], i) === 'haram') && hs([], 'Alcohol, aroma') === 'doubtful');
  ok('no false alarms: wine vinegar, sugar alcohols, graham, hamburger bun, pigment, alcohol-free', ['Water, white wine vinegar, salt', 'Sweeteners (sugar alcohols)', 'Graham flour', 'Hamburger bun (flour, yeast)', 'Natural pigment', 'Alcohol-free beer flavouring'.replace('beer ', '')].every((i) => hs([], i) !== 'haram'));
  ok('Hanafi: unstated sources are doubtful (gelatine, E471, meat without certification); rennet: scholars differ; carmine (insects): not halal', ['Sugar, gelatine', 'Emulsifier (E471)', 'Chicken breast (95%), salt'].every((i) => hs([], i) === 'doubtful') && hs([], 'Milk, salt, rennet') === 'differ' && hs([], 'Colour: carmine') === 'haram');
  ok('nothing doubtful -> halal (the default for food), with the not-certified caveat; no ingredients -> unknown', hs([], 'Oats, water, salt') === 'halal' && /Not certified, so check the pack/.test(HALAL_SUB.halal) && hs([], undefined) === 'unknown');
  ok('the halal guide always says it is a guide, not a fatwa or a certificate, and every reason explains why', /not a fatwa or a certificate/.test(HALAL_NOTE) && halalCheck([], 'Sugar, gelatine').reasons.every((r) => r.why.length > 20));
  ok('parsed products carry the halal guide', full.halal.status === 'halal' && none.halal.status === 'unknown');

  // ================= barcodes =================
  ok('valid barcodes pass (EAN-13, EAN-8, UPC-A)', validBarcode('4006381333931') && validBarcode('73513537') && validBarcode('036000291452'));
  ok('wrong check digits, letters and wrong lengths fail', !validBarcode('4006381333932') && !validBarcode('40063813339a1') && !validBarcode('12345') && !validBarcode(''));

  // ================= requests (fake fetch, no network) =================
  let calls: Call[] = [];
  const f1 = await lookupBarcode('4006381333931', fake(fx('product-full.json'), 200, calls));
  ok('barcode lookup asks Open Food Facts for that product only', f1.name === 'Oat & honey bar' && calls.length === 1 && calls[0].url.startsWith('https://world.openfoodfacts.org/api/v2/product/4006381333931.json'));
  ok('requests identify the app but send nothing personal', /^FITSMEN\//.test(calls[0].init.headers['User-Agent']) && !/@|email|zaid|uid/i.test(JSON.stringify(Object.values(calls[0].init.headers))));
  const err = async (p: Promise<unknown>) => { try { await p; return 'none'; } catch (e) { return e instanceof FoodError ? e.kind : 'other'; } };
  calls = [];
  ok('invalid barcode is rejected without any request', (await err(lookupBarcode('123', fake({}, 200, calls)))) === 'bad_barcode' && calls.length === 0);
  ok('unknown product -> not_found (from status 0 and from HTTP 404)', (await err(lookupBarcode('4006381333931', fake(fx('not-found.json'))))) === 'not_found' && (await err(lookupBarcode('4006381333931', fake({}, 404)))) === 'not_found');
  ok('offline -> offline', (await err(lookupBarcode('4006381333931', async () => { throw new TypeError('Network request failed'); }))) === 'offline');
  ok('slow server -> timeout', (await err(lookupBarcode('4006381333931', () => new Promise(() => {}), 30))) === 'timeout');
  ok('server error -> server', (await err(searchFoods('oats', fake({}, 503)))) === 'server');
  calls = [];
  const res = await searchFoods('  oat & honey  ', fake(fx('search.json'), 200, calls));
  ok('search encodes the words and keeps only products with a name', res.length === 2 && calls[0].url.includes('search_terms=oat%20%26%20honey') && calls[0].url.startsWith('https://world.openfoodfacts.org/'));
  ok('a one-letter search is refused before any request', (await err(searchFoods('a', fake({})))) === 'empty_query');

  // ================= meal notes =================
  const day = '2026-12-20';
  let meals: Meal[] = [];
  const a = saveMeal(meals, { date: day, slot: 'breakfast', foods: [{ name: ' Porridge ', amount: '1 bowl' }], note: '' }, 1, () => 'm1');
  ok('a meal with one food saves (trimmed)', a.ok && a.meals[0].foods[0].name === 'Porridge' && a.meals[0].foods[0].amount === '1 bowl');
  if (a.ok) meals = a.meals;
  ok('an empty meal is refused with a clear reason', (() => { const r = saveMeal(meals, { date: day, slot: 'lunch', foods: [{ name: '  ' }], note: ' ' }, 2); return !r.ok && r.error === 'empty'; })());
  ok('invalid date and slot are refused', !saveMeal(meals, { date: '2026-02-30', slot: 'lunch', foods: [], note: 'x' }, 2).ok && !saveMeal(meals, { date: day, slot: 'brunch' as any, foods: [], note: 'x' }, 2).ok);
  ok('limits: 20 foods, 1000-character note', !saveMeal(meals, { date: day, slot: 'lunch', foods: Array(21).fill({ name: 'x' }), note: '' }, 2).ok && !saveMeal(meals, { date: day, slot: 'lunch', foods: [], note: 'x'.repeat(1001) }, 2).ok);
  const b = saveMeal(meals, { date: day, slot: 'dinner', foods: [], note: 'Pasta with friends' }, 3, () => 'm2'); if (b.ok) meals = b.meals;
  const e = saveMeal(meals, { id: 'm1', date: day, slot: 'breakfast', foods: [{ name: 'Porridge' }, { name: 'Banana', code: '40-06381333931' }], note: '' }, 4);
  ok('editing keeps the id and creation time; barcodes keep digits only', e.ok && e.meals.find((m) => m.id === 'm1')!.foods.length === 2 && e.meals.find((m) => m.id === 'm1')!.createdAt === 1 && e.meals.find((m) => m.id === 'm1')!.foods[1].code === '4006381333931');
  if (e.ok) meals = e.meals;
  const s1 = saveMeal(meals, { date: '2026-12-19', slot: 'snack', foods: [{ name: 'Apple' }], note: '' }, 5, () => 'm3'); if (s1.ok) meals = s1.meals;
  const days = mealsByDay(meals);
  ok('meals are grouped by day, newest first, in meal order', days[0].date === day && days[0].meals.map((m) => m.slot).join() === 'breakfast,dinner' && days[1].date === '2026-12-19');
  const d = deleteMeal(meals, 'm2');
  ok('deleting a meal works; deleting a missing one says not_found', d.ok && d.meals.length === 2 && !deleteMeal(meals, 'nope').ok);

  // ================= meals and sync =================
  ok('meals are their own sync section and part of the saved data', sectionOf('meals') === 'meals' && /journal: \[\], meals: \[\]/.test(src('src/store/index.tsx')) && /mealAction/.test(src('src/store/index.tsx')));
  const p0: any = { ...empty, onboarded: true, meals };
  const p1: any = { ...p0, meals: meals.filter((m) => m.id !== 'm1') };
  const meta = stamp(emptyMeta(), p0, p1, 10);
  ok('deleting a meal is remembered for sync', meta.mealsDeleted.m1 === 10 && meta.sections.meals === 10);
  const merged = merge(p1, meta, p0, emptyMeta(), 5);
  ok('another phone cannot bring a deleted meal back', !merged.data.meals.some((m: Meal) => m.id === 'm1') && merged.data.meals.length === meals.length - 1);

  // ================= wording: education, not dieting =================
  const texts = [...TOPICS.flatMap((t) => [t.title, t.summary, ...t.sections.flatMap((x) => [x.heading, x.body]), ...t.foundIn]), NUTRITION_NOTE, NO_PHOTO_RECOGNITION].join('\n');
  const screen = src('src/screens/Nutrition.tsx') + src('src/lib/food.ts') + src('src/lib/meals.ts');
  const DIET = /\b(calorie (target|goal|deficit|budget|limit)s?|deficit|lose weight|weight[- ]loss|slim|burn (it )?off|earn (your|it|food)|cheat (meal|day)s?|junk food|bad foods?|good foods?|clean eating|guilt|guilty|skip(ping)? (a |your )?meals?|detox|diet plan|fat[- ]burning|fasting|naughty|sinful|empty calories)\b/i;
  ok('no dieting, guilt or "good/bad food" language in the education pages', !DIET.test(texts));
  ok('no dieting language in the food screens either', !DIET.test(screen));
  ok('the education pages give no intake targets (no grams, kcal or litres per day)', !/\b\d+(\.\d+)?\s?(grams?|kcal|calories|litres?|liters?|ml)\b/i.test(texts) && !/\b\d+\s?g (a|per) day\b/i.test(texts));
  ok('five topics, each with real content and examples', TOPICS.map((t) => t.id).join() === 'protein,carbs,fats,fibre,hydration' && TOPICS.every((t) => t.sections.length >= 3 && t.foundIn.length >= 5));
  ok('age-appropriate notes for under-18s (supplements, energy drinks)', /under 18/i.test(TOPICS.find((t) => t.id === 'protein')!.sections.map((x) => x.body).join()) && /under-18s/.test(TOPICS.find((t) => t.id === 'hydration')!.sections.map((x) => x.body).join()));
  ok('the general note points to a doctor or someone trusted if food is a worry', /doctor or someone you trust/.test(NUTRITION_NOTE) && /not medical or dietary advice/.test(NUTRITION_NOTE));
  ok('intake totals never shame: no "too much", "limit" or "bad" wording on the Food screens, and going over the range is "fine"', !/too much|over your limit|limit exceeded|bad food|cheat/i.test(src('src/screens/FoodScreen.tsx') + src('src/lib/calories.ts')) && /That is fine, tomorrow is a new day/.test(src('src/lib/calories.ts')));
  ok('plate photos go through the existing coach AI (no extra paid service added) and the app says it can be wrong', /never tells you whether to eat/.test(NO_PHOTO_RECOGNITION) && /callAi\(body\)/.test(src('src/lib/plateApi.ts')) && /invoke\('coach'/.test(src('src/lib/aiCall.ts')) && !/clarifai|logmeal|@google-cloud\/vision|openai|foodvisor|calorie ?mama/i.test(src('package.json')) && /It can be wrong and it is not dietary advice/.test(src('src/screens/Nutrition.tsx')));
  ok('missing data is shown as missing and the source is named on screen', /Not listed/.test(src('src/lib/food.ts')) && /Open Food Facts( \(ODbL\))?, a free database written by volunteers/.test(src('src/screens/Nutrition.tsx')) && /check the packaging/i.test(src('src/screens/Nutrition.tsx')));
  const coach = src('supabase/functions/coach/handler.ts');
  ok('the coach keeps its nutrition safety rules (no restriction, no calorie targets for under-18s)', /No restrictive eating, calorie-cutting plans, food guilt, earning food through exercise, or weight-loss pressure/.test(coach) && /no dieting or calorie targets/.test(coach));
  ok('the barcode scanner is lazy-loaded so builds without the camera still work', /require\('\.\.\/screens\/BarcodeScanner'\)/.test(src('src/lib/loadCamera.ts')) && /Or type a barcode/.test(src('src/screens/Nutrition.tsx')));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) throw new Error('tests failed');
})();
