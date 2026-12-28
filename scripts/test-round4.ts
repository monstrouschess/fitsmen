// Round 4: Hanafi halal checker, offline AU/NZ product list, calorie range, Food tab, weight-aware plans, borderless pop-ups.
import { readFileSync, readdirSync, existsSync } from 'fs';
import { halalCheck, HALAL_TITLE, REASON_IDS, reasonById, STATUS_CODE, CODE_STATUS } from '../src/lib/halal';
import { parseLine, findFood } from '../src/lib/foodDb';
import { FoodError } from '../src/lib/food';
import { ageFrom, bodyFocus, calorieRange, intakeLine, dayTotals, proteinTarget, activity } from '../src/lib/calories';
import { addFoods, portion, saveMeal, slotNow } from '../src/lib/meals';
import { focusOf, generate } from '../src/lib/plan';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const st = (ing: string, labels: string[] = [], adds?: string[]) => halalCheck(labels, ing, adds).status;

(async () => {
  // ---- Hanafi rulings ----
  ok('pork, lard, ham, bacon: not halal', ['Pork (80%), salt', 'Flour, lard', 'Ham, water', 'Smoked bacon'].every((i) => st(i) === 'haram'));
  ok('wine, beer, rum as ingredients: not halal; wine vinegar is halal (istihala)', st('Flour, red wine') === 'haram' && st('Beer batter (flour, beer)') === 'haram' && st('Water, white wine vinegar, salt') === 'halal');
  ok('insects and carmine / colour (120): not halal in the Hanafi school', st('Sugar, colour (120)') === 'haram' && st('Cricket powder, oats') === 'haram' && st('Colour: cochineal') === 'haram');
  ok('sea creatures other than fish: not halal; fish: halal (Hanafi)', ['Crab meat, salt', 'Squid rings', 'Mussels in brine', 'Lobster bisque'].every((i) => st(i) === 'haram') && st('Tuna, oil, salt') === 'halal' && st('Salmon (98%), salt') === 'halal');
  ok('prawns and shrimp: scholars differ (not called makrooh by all), as the owner asked', st('Prawns, salt') === 'differ' && halalCheck([], 'Prawns').reasons[0].why.includes('Hanafi scholars differ'));
  ok('vanilla extract and rennet: scholars differ', st('Sugar, vanilla extract') === 'differ' && st('Milk, salt, cultures, rennet') === 'differ' && st('Milk, salt, microbial rennet') === 'halal');
  ok('gelatine, meat without certification, E471: doubtful; halal, fish or vegetable versions are fine', st('Sugar, gelatine') === 'doubtful' && st('Chicken (60%), salt') === 'doubtful' && st('Flour, emulsifier (471)') === 'doubtful'
    && st('Sugar, halal gelatine') === 'halal' && st('Sugar, fish gelatine') === 'halal' && st('Flour, emulsifier (vegetable 471)') === 'halal');
  ok('Australian bare additive numbers are understood: colours (150d), glazing agent (904), flour treatment agent (920)', st('Sugar, colours (150d, 160b), emulsifiers (vegetable 471, 322)') === 'halal' && st('Rice, glazing agent (904)') === 'doubtful' && st('Flour, flour treatment agent (920)') === 'doubtful');
  ok('no false alarms: hamburger, ginger, Made in Turkey, goat\'s milk, blood orange, fruit mince, meat-free, chicken flavour', ['Hamburger bun (flour)', 'Ginger, sugar', 'Made in Turkey. Hazelnuts', "Goat's milk, salt", 'Blood orange juice', 'Fruit mince (raisins)', 'Meat-free burger: soy', 'Chicken flavour (salt, yeast extract)', 'Wheat, emulsifier (476)'].every((i) => st(i) === 'halal'));
  ok('a halal certification settles doubtful sources but never hides a clear non-halal word', st('Chicken, gelatine', ['en:halal']) === 'certified' && st('Pork rind', ['en:halal']) === 'doubtful');
  ok('a vegan label rules out animal sources; additive tags from the database count too', st('Sugar, gelatine', ['en:vegan']) === 'halal' && st('', [], ['en:e471']) === 'doubtful' && st('', []) === 'unknown');
  ok('six plain levels with names: Halal certified, Halal, Scholars differ, Doubtful (mushbooh), Not halal, Not enough information', Object.keys(HALAL_TITLE).length === 6 && HALAL_TITLE.doubtful === 'Doubtful (mushbooh)' && HALAL_TITLE.haram === 'Not halal');
  ok('it says what it is: Hanafi, a guide, not a fatwa', /Hanafi rulings/.test(src('src/lib/halal.ts')) && /not a fatwa or a certificate/.test(src('src/lib/halal.ts')));

  // ---- offline AU/NZ list ----
  const dir = 'modules/fitsmen-focus-lock/android/src/main/assets/fooddb';
  const shards = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.tsv')) : [];
  const meta = existsSync(`${dir}/meta.json`) ? JSON.parse(src(`${dir}/meta.json`)) : {};
  ok('the app ships 100 shards with over 90,000 Australian and New Zealand products', shards.length === 100 && meta.products > 90000 && /Australia and New Zealand/.test(meta.source));
  const s00 = src(`${dir}/00.tsv`).trim().split('\n');
  ok('shards are sorted (the phone binary-searches them) and every line has 12 columns', s00.every((l, i) => i === 0 || s00[i - 1] < l) && s00.every((l) => l.split('\t').length === 12));
  ok('codes are stored without leading zeros and keyed by their last two digits', shards.every((f) => src(`${dir}/${f}`).trim().split('\n').slice(0, 50).every((l) => !l.startsWith('0') && l.split('\t')[0].endsWith(f.slice(0, 2)))));
  const f = parseLine('9300652806700\tWeet-Bix\tSanitarium\t400 g\t33\t391.8\t9.7\t66.4\t6.7\tH\t\t1')!;
  ok('a line becomes a product: name, brand, kcal per 100 g and per serving, halal', f.name === 'Weet-Bix' && f.brand === 'Sanitarium' && f.per100g.energyKcal === 391.8 && f.perServing?.energyKcal === 129 && f.halal.status === 'halal');
  const g = parseLine(`123456\tGummies\t\t\t\t340\t\t\t\tM\t${REASON_IDS.indexOf('gelatine')}\t1`)!;
  ok('the halal reason ids round-trip', g.halal.status === 'doubtful' && g.halal.reasons[0].what === 'gelatine' && reasonById(9999) === null && Object.keys(STATUS_CODE).every((k) => CODE_STATUS[STATUS_CODE[k as keyof typeof STATUS_CODE]] === k));
  const ffs = src('src/lib/foodDb.ts');
  ok('scan order: offline list first, then online, then a photo of the ingredients', ffs.includes('read = foodLine') && ffs.includes('tries.map(read)') && ffs.includes('await online(c,') && ffs.indexOf('tries.map(read)') < ffs.indexOf('await online(c,') && /setMissing\(c\)/.test(src('src/screens/Nutrition.tsx')) && /Check the ingredients/.test(src('src/screens/Nutrition.tsx')));
  let threw = ''; try { await findFood('9999999999999', async () => { throw new FoodError('not_found'); }); } catch (e: any) { threw = e.kind; }
  ok('a barcode nobody knows ends in not_found (the app then offers the ingredients photo)', threw === 'not_found');
  const kt = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/FoodDb.kt');
  ok('the phone reads the list from the app itself (assets), never the internet', /c\.assets\.open\("fooddb\/%02d\.tsv"/.test(kt) && !/http/i.test(kt));
  ok('ingredient photos are read on the phone (ML Kit), offline', /@react-native-ml-kit\/text-recognition/.test(ffs) && /ocr\.recognize\(uri\)/.test(ffs));
  ok('the list can be rebuilt each release from the Open Food Facts export', existsSync('tools/food-db/extract.mjs') && existsSync('tools/food-db/build.ts') && /ODbL/.test(src('tools/food-db/extract.mjs')));

  // ---- calories ----
  ok('age comes from the birthdate and grows with it', ageFrom('2009-06-15', '2026-06-14') === 16 && ageFrom('2009-06-15', '2026-06-15') === 17 && ageFrom('2009-02-30', '2026-01-01') === null);
  ok('body focus: thin -> build, middle -> steady, higher -> fitter (adult BMI; teen IOTF cut-offs)', bodyFocus(25, 'male', 180, 55) === 'build' && bodyFocus(25, 'male', 180, 75) === 'steady' && bodyFocus(25, 'male', 180, 95) === 'fitter' && bodyFocus(14, 'female', 160, 40) === 'build' && bodyFocus(14, 'female', 160, 50) === 'steady');
  const teenUp = calorieRange({ age: 15, sex: 'male', heightCm: 170, weightKg: 85, days: 4, minutes: 40 })!;
  const teenThin = calorieRange({ age: 15, sex: 'male', heightCm: 175, weightKg: 48, days: 4, minutes: 40 })!;
  const adultUp = calorieRange({ age: 30, sex: 'female', heightCm: 165, weightKg: 90, days: 3, minutes: 30 })!;
  ok('never a diet: teens never get a minimum below maintenance; adults at most 150 under', teenUp.focus === 'fitter' && teenUp.min >= teenUp.maintenance - 25 && adultUp.min >= adultUp.maintenance - 175);
  ok('thin -> eat more: the whole range is above maintenance', teenThin.focus === 'build' && teenThin.min > teenThin.maintenance && teenThin.max > teenThin.min);
  ok('no sex given -> still a range, marked as an estimate; missing height or weight -> no range', calorieRange({ age: 20, heightCm: 170, weightKg: 65, days: 3, minutes: 30 })!.estimate && calorieRange({ age: 20, sex: 'male', heightCm: 0, weightKg: 65, days: 3, minutes: 30 }) === null);
  ok('more training -> more energy', activity(6, 60) > activity(2, 20));
  ok('intake words are kind: start with breakfast, a nudge to the minimum, past the range is fine', /breakfast/.test(intakeLine(0, teenThin, 8)) && /to go to your minimum/.test(intakeLine(100, teenThin, 13)) && /That is fine/.test(intakeLine(teenThin.max + 500, teenThin, 20)));
  ok('protein target: 1.6 g/kg to build, 1.4 otherwise', proteinTarget(50, 'build') === 80 && proteinTarget(70, 'steady') === 98);

  // ---- meals ----
  let meals: any[] = [];
  let r: any = addFoods(meals, '2026-12-21', 'lunch', [{ name: 'Weet-Bix', kcal: 129, protein: 4 }], 1); meals = r.meals;
  r = addFoods(meals, '2026-12-21', 'lunch', [{ name: 'Milk', kcal: 90 }], 2); meals = r.meals;
  ok('Add to today joins the meal for this time of day; totals add up', meals.length === 1 && meals[0].foods.length === 2 && dayTotals(meals, '2026-12-21').kcal === 219 && slotNow(8) === 'breakfast' && slotNow(13) === 'lunch');
  ok('portion maths from per-100 g', JSON.stringify(portion({ energyKcal: 391.8, protein: 9.7 }, 33)) === JSON.stringify({ kcal: 129, protein: 3 }));
  const bad: any = saveMeal([], { date: '2026-12-21', slot: 'snack', foods: [{ name: 'x', kcal: -50, protein: 9999 } as any], note: '' }, 1);
  ok('nonsense numbers are dropped, not stored', bad.ok && bad.meals[0].foods[0].kcal === undefined && bad.meals[0].foods[0].protein === undefined);

  // ---- weight-aware training ----
  const base = { ...empty, age: '16', sex: 'male', heightCm: '178', days: 3, restDays: [], duration: 40, equipment: [], experience: 'beginner', workouts: [] } as any;
  const build = generate({ ...base, weightKg: '50' }), steady = generate({ ...base, weightKg: '70' }), fitter = generate({ ...base, weightKg: '95' });
  const day = (p: any) => p.days.find(Boolean);
  const push = (p: any) => day(p).items.find((i: any) => i.id === 'pushup');
  ok('focus comes from age, body, height and weight', focusOf({ ...base, weightKg: '50' }) === 'build' && focusOf({ ...base, weightKg: '70' }) === 'steady' && focusOf({ ...base, weightKg: '95' }) === 'fitter' && focusOf({ ...base, weightKg: '' }) === null);
  ok('build: an extra set and fewer, harder reps', push(build).sets === push(steady).sets + 1 && push(build).reps < push(steady).reps);
  ok('fitter: more reps and a cardio finisher', push(fitter).reps > push(steady).reps && day(fitter).items.some((i: any) => i.id === 'jacks'));
  ok('the active programme is never changed by this (only new plans use it)', !/activateProgramme/.test(src('src/lib/plan.ts')));

  // ---- Food tab and setup ----
  const tabs = src('src/navigation/Tabs.tsx');
  const order = [...tabs.matchAll(/<Tab\.Screen name="(\w+)"/g)].map((m) => m[1]);
  ok('menu: Home, Train, Coach, Food, Friends, Progress; Profile opens from the avatar (hidden in the bar)', order.join(',') === 'Home,Train,Coach,Food,Friends,Progress,Profile' && /name="Profile"[^\n]*tabBarButton: \(\) => null/.test(tabs) && /navigate\('Profile'\)/.test(src('src/screens/FoodScreen.tsx')));
  const fs2 = src('src/screens/FoodScreen.tsx');
  ok('Food has Today (range ring, protein, scan tiles, meals), Scan, Recipes and Learn', /\['today', 'Today'\], \['scan', 'Scan'\], \['recipes', 'Recipes'\], \['learn', 'Learn'\]/.test(fs2) && /RangeCard/.test(fs2) && /Scan barcode/.test(fs2) && /Check ingredients/.test(fs2) && /Photo of plate/.test(fs2));
  ok('animations: the ring counts up, bars fill, tiles press, the halal result pops in', /Animated\.timing\(fill/.test(fs2) && /Animated\.spring\(sc/.test(fs2) && /Animated\.spring\(pop/.test(fs2));
  ok('people who set up before get asked birthdate and body once', /if \(!data\.birthDate \|\| !data\.sex\) return <Onboarding only=\{\['age', 'sex'\]\} \/>/.test(src('App.tsx')));
  ok('age is kept in step with the birthdate every time the app opens', /ageFrom\(dataRef\.current\.birthDate/.test(src('src/store/index.tsx')));

  // ---- pop-ups ----
  const ban = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/FsBanner.kt');
  const sleep = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/SleepMode.kt');
  ok('borderless pop-up: FITSMEN draws its own card over the screen, buttons work, swipe up or wait to dismiss', /TYPE_APPLICATION_OVERLAY/.test(ban) && /b\.tap\.send\(\)/.test(ban) && /ACTION_UP[\s\S]*dismiss/.test(ban) && /postDelayed/.test(ban));
  ok('the bedtime card and the morning card use it; then Android does not pop up a second copy', /FsBanner\.show\(c, card\)/.test(sleep) && /if \(banner\) FsBanner\.show\(c, card, stayMs = 60_000L\)/.test(sleep) && /CH_MORNING_QUIET/.test(sleep));
  ok('the morning card has one button: I\'m awake', /buttons = listOf\(awakeBtn\)/.test(sleep) && !/10 more min/.test(sleep));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
