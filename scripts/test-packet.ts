// Scanned products added to today: pack sizes, what the amount contains, typed numbers, and the day's totals.
import { readFileSync } from 'fs';
import { choicesFor, eatenText, fillFrom, needsMore, nutrientsIn, packedFood, parseSize, per100 } from '../src/lib/packFood';
import { fillNutrition, parseLine } from '../src/lib/foodDb';
import { addFoods, saveMeal } from '../src/lib/meals';
import { dayExtras, dayTotals } from '../src/lib/calories';
import { FoodError } from '../src/lib/food';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const j = (x: unknown) => JSON.stringify(x);
(async () => {
  ok('pack sizes: g, kg, ml, L, cl, commas, in brackets', j(['160 g', '1.8kg', '250ml', '1,5 L', '33 cl', '1 pot (125g)', '200 grams'].map((t) => { const s = parseSize(t)!; return [s.amount, s.unit]; })) === j([[160, 'g'], [1800, 'g'], [250, 'ml'], [1500, 'ml'], [330, 'ml'], [125, 'g'], [200, 'g']]));
  ok('multipacks count one item, not the whole box', parseSize('6 x 100 g')!.count === 6 && parseSize('12 × 349 g')!.amount === 349 && parseSize('90g x 4')!.count === 4);
  ok('no size is made up', ['', '8 pack', 'large', undefined, '0 g', '10 green apples'].every((t) => parseSize(t) === null));

  const yog = parseLine('9310653105597\tGreek Yogurt Blueberry\tChobani\t160 g\t160\t84.4\t7.5\t9.7\t1.6\tH\t\t1')!;
  ok('a stock number in front of a name is dropped, other numbers stay', parseLine('1\t12001260 Greek Yogurt\t\t\t\t\t\t\t\tU\t\t0')!.name === 'Greek Yogurt' && parseLine('1\t7 Up\t\t\t\t\t\t\t\tU\t\t0')!.name === '7 Up');
  const c = choicesFor(yog);
  ok('a small yogurt starts on the whole pack; the same size is not offered twice', c[0].id === 'pack' && c[0].each === 160 && c.map((x) => x.id).join() === 'pack,amount');
  ok('a big tub starts on a serving', choicesFor({ quantity: '1 kg', servingSize: '170 g' })[0].id === 'serving');
  ok('a multipack starts on one; nothing known means grams', choicesFor({ quantity: '6 x 100 g' })[0].id === 'one' && j(choicesFor({}).map((x) => x.id)) === '["amount"]');
  ok('drinks are counted in ml', choicesFor({ quantity: '600 ml' }).every((x) => x.unit === 'ml'));
  ok('amount text', eatenText(c[0], 1) === '1 pack (160 g)' && eatenText(c[0], 0.5) === '0.5 pack (80 g)' && eatenText(c[1], 85) === '85 g' && eatenText({ id: 'serving', label: '', each: 30, unit: 'g' }, 2) === '2 servings (60 g)');
  const n = nutrientsIn(yog, 160);
  ok('what is in the whole yogurt', j(n) === j({ energyKcal: 135, protein: 12, carbs: 15.5, fat: 2.6 }));
  ok('impossible database numbers are left out', per100({ per100g: { energyKcal: 2500, protein: 5 }, perServing: null }).energyKcal === undefined);
  ok('only a serving listed: worked out per 100 g', Math.round(per100({ per100g: {}, perServing: { energyKcal: 60 }, servingSize: '1 pot (120 g)' }).energyKcal!) === 50);

  const r = addFoods([], '2026-12-30', 'snack', [packedFood(yog.name, yog.code, '1 pack (160 g)', n)], 1); if (!r.ok) throw 1;
  const f = r.meals[0].foods[0];
  ok('added to today with barcode, amount, calories, protein, carbs and fat', j(f) === j({ name: 'Greek Yogurt Blueberry', code: '9310653105597', amount: '1 pack (160 g)', kcal: 135, protein: 12, carbs: 16, fat: 3, source: 'barcode' }));
  const r2 = addFoods(r.meals, '2026-12-30', 'dinner', [{ name: 'Rice', kcal: 200 }, packedFood('Bar', '1', '', { energyKcal: 100, sugars: 9.6 })], 2); if (!r2.ok) throw 1;
  ok('the day adds up; carbs, fat and sugars only from foods that list them', dayTotals(r2.meals, '2026-12-30').kcal === 435 && j(dayExtras(r2.meals, '2026-12-30')) === j({ carbs: 16, fat: 3, sugars: 10 }) && j(dayExtras(r2.meals, '2026-12-29')) === j({ carbs: null, fat: null, sugars: null }));
  const e = saveMeal(r.meals, { ...r.meals[0], note: 'x' }, 3); ok('editing the meal later keeps those numbers', e.ok && e.meals[0].foods[0].carbs === 16);
  ok('very long names are cut, not refused', addFoods([], '2026-12-30', 'snack', [packedFood('x'.repeat(120), '1', '', {})], 1).ok);

  const more: any = { ...yog, per100g: { energyKcal: 999, sugars: 8 }, code: '9310653105597' };
  ok('extra numbers only fill gaps', needsMore(yog) && fillFrom(yog, more).per100g.energyKcal === 84.4 && fillFrom(yog, more).per100g.sugars === 8);
  ok('online sugars are added when there is internet; without it the product stays as it is', (await fillNutrition(yog, (async () => more) as any)).per100g.sugars === 8 && (await fillNutrition(yog, (async () => { throw new FoodError('offline'); }) as any)) === yog);

  const ui = src('src/screens/AddProduct.tsx'), fs2 = src('src/screens/FoodScreen.tsx'), nut = src('src/screens/Nutrition.tsx');
  const view = fs2.slice(fs2.indexOf('function FoodView'), fs2.indexOf('function LabelCheck'));
  ok('a scan offers two choices, Add to what I ate and Check halal, and the ruling stays in view while adding', /title="Add to what I ate"/.test(view) && /title="Check halal"/.test(view) && /mode === 'halal' && <>\s*<HalalHero/.test(view) && view.indexOf('s.halalLine') < view.indexOf('<AddProduct') && /Add to today/.test(ui));
  ok('scanning and adding never call the coach or need a login', !/coachApi|aiCall|plateApi|session/.test(ui + src('src/lib/packFood.ts') + src('src/lib/foodDb.ts')));
  ok('an unknown product, or wrong numbers, can be typed from the packet', /Add it from the packet/.test(nut) && /v: 'packet'/.test(fs2) && /Type the numbers from the packet/.test(ui));
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
})();
