// Round 5: auto-updates, no early unlock at bedtime, reminders that arrive, the halal recipe library, push-up accuracy,
// camera crash guard and tap guards.
import { readFileSync, readdirSync, existsSync } from 'fs';
import { cameraKind, PUSHUP_MIN_LINE, PUSHUP_COUNT_LINE, formLines, type Landmark } from '../src/lib/repCounter';
import { tapLocked } from '../src/lib/tapGuard';
import { reliabilitySteps } from '../src/lib/lockLogic';
import { upcEtoA, barcodeVariants } from '../src/lib/food';
import { parseHeightCm, parseWeightKg, calorieRange, activity, growthFactor } from '../src/lib/calories';
import { RANK_ART, RANK_MOTTO, BORDERS, rankPerks, XP_WAYS, TIERS } from '../src/lib/ranks';
import { LADDER } from '../src/lib/progress';
import { SET_XP, COMPLETE_XP, PR_XP } from '../src/lib/progress';
import { HABIT_XP, ROUTINE_XP, DAILY_XP_CAP } from '../src/lib/daily';
import { DUEL_XP } from '../src/lib/friendsLogic';
import { raidHp, raidState, raidLine, bossFor, cheerCounts, challengeValue } from '../src/lib/friendsLogic';
import { filterRecipes, timeLabel, foodGroups, NO_FILTERS, quickPicks, QUICK_PICKS, cuisineLabel, fitsNeeds, stepTimer, allergensIn, type Library } from '../src/lib/recipeLib';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (p: string) => readFileSync(p, 'utf8');
const K = 'modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/';

// ---------- Auto-updates ----------
const app = JSON.parse(src('app.json')).expo;
ok('auto-updates are on, checked at every start, never block the app opening', app.updates?.enabled === true && app.updates.checkAutomatically === 'ON_LOAD' && app.updates.fallbackToCacheTimeout === 0);
ok('updates come from this project\'s own GitHub Pages, per runtime version', app.updates.url === `https://monstrouschess.github.io/fitsmen/updates/android/${app.runtimeVersion}/manifest.json`);
const upd = src('src/lib/appUpdates.ts');
ok('a ready update shows a bar with Restart; it never restarts by itself', /reloadAsync/.test(upd) && /A new version of FITSMEN is ready/.test(src('App.tsx')) && !/reloadAsync\(\)\s*;?\s*\}\s*,\s*\[\]/.test(upd));
const pub = src('tools/ota/publish.mjs');
ok('the publish script hashes every file (sha256) and writes a manifest for the same runtime', /createHash\('sha256'\)/.test(pub) && /runtimeVersion: runtime/.test(pub) && /launchAsset/.test(pub));

// ---------- Bedtime: no early unlock ----------
const block = src(K + 'BlockActivity.kt'), svc = src(K + 'FocusLockService.kt'), bed = src(K + 'Bedtime.kt'), mod = src(K + 'FitsmenFocusLockModule.kt');
ok('the lock screen has no emergency unlock', !/Emergency unlock/.test(block) && !/Emergency release/.test(svc));
ok('the lock screen has no way to end any lock early', !/endEarly|End lock early/.test(block));
ok('release refuses a bedtime lock, from the app too', /fun endEarly\(ctx: Context\): Boolean \{\s*if \(LockState\.isStrict\(ctx\)\) return false/.test(svc) && /AsyncFunction\("release"\) \{ FocusLockService\.endEarly\(ctx\) \}/.test(mod));
ok('a focus lock cannot replace a bedtime lock (that would end it early)', /LockState\.isStrict\(c\) \|\| !hasUsageAccess/.test(mod));
ok('changing the bedtime during the night never shortens tonight\'s lock', /if \(LockState\.endsAt\(c\) >= end\) \{ ensureRunning\(c\); return \}/.test(bed));
ok('during the night the lock checks itself every 15 minutes, so a killed lock comes back', /now \+ 15 \* 60_000L/.test(bed));
ok('the app has no End early, Not now or Cancel snooze buttons', !/End early|Not now|Cancel snooze and release|Release lock and end snooze|Cancel and close/.test(src('src/screens/FocusSettings.tsx') + src('src/screens/ReminderOverlay.tsx')) && !/"Not today"/.test(src(K + 'WorkoutTime.kt')) && /override fun onBackPressed\(\) \{ WorkoutTime\.snooze/.test(src(K + 'WorkoutTime.kt')));
ok('barcodes: UPC-E is scanned and expanded; 12-digit codes are also tried with a leading 0', upcEtoA('04252614') === '042100005264' && barcodeVariants('012345678905').includes('0012345678905') && /'upc-e'/.test(src('src/screens/BarcodeScanner.tsx')) && /torch=/.test(src('src/screens/BarcodeScanner.tsx')));
ok('a barcode result is the halal check only: no calories, no Add to today', !/Add to today|Per 100 g/.test(src('src/screens/FoodScreen.tsx').slice(src('src/screens/FoodScreen.tsx').indexOf('function FoodView'), src('src/screens/FoodScreen.tsx').indexOf('function FoodView') + 4000)));
ok('height and weight: cm, metres, feet and inches, kg and pounds', parseHeightCm("5'9") === 175 && parseHeightCm('172') === 172 && parseHeightCm('1.8m') === 180 && parseHeightCm('5 ft 9') === 175 && parseHeightCm('9') === null && parseWeightKg('150 lb') === 68 && parseWeightKg('65kg') === 65 && parseWeightKg('3') === null);
ok('the lock screen counts down live and shows tries tonight', /handler\.postDelayed\(this, 1000\)/.test(block) && /You've tried \$n times tonight/.test(block));
ok('calls always work (said on the lock screen)', /Calls and emergency calls always work/.test(block));
const fsx = src('src/screens/FocusSettings.tsx');
ok('the app says there is no early unlock at bedtime', /There is no early unlock/.test(fsx) && /no early unlock/.test(src('src/components/BedtimePicker.tsx')));

// ---------- Reminders that arrive ----------
const alarms = src(K + 'Alarms.kt'), manifest = src('modules/fitsmen-focus-lock/android/src/main/AndroidManifest.xml');
ok('one alarm helper: exact when allowed, otherwise still fires while the phone sleeps', /setExactAndAllowWhileIdle/.test(alarms) && /setAndAllowWhileIdle/.test(alarms) && !/setWindow\(/.test(alarms));
ok('no alarm uses setWindow any more (Doze could hold it for hours)', readdirSync(K).every((f) => !/setWindow\(/.test(src(K + f))));
ok('exact alarms without a settings page on Android 13+, and the battery prompt is allowed', /USE_EXACT_ALARM/.test(manifest) && /REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/.test(manifest) && /SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32"/.test(manifest));
const sleep = src(K + 'SleepMode.kt');
ok('a night nobody closed with I\'m awake ends by itself, so later warnings are not skipped', /fun tidy\(c: Context/.test(sleep) && /fun sleeping\(c: Context\): Boolean \{ tidy\(c\)/.test(sleep) && /put\("auto", true\)/.test(sleep));
const oppo = reliabilitySteps({ notifications: true, exactAlarms: true, battery: false, maker: 'OPPO', autoStartPage: true });
ok('OPPO phones get an Auto launch step; the battery step shows until allowed', oppo.some((x) => x.id === 'autostart' && /Auto launch/.test(x.title)) && oppo.find((x) => x.id === 'battery')!.done === false);
ok('a Pixel gets no maker step', !reliabilitySteps({ notifications: true, exactAlarms: true, battery: true, maker: 'Google', autoStartPage: false }).some((x) => x.id === 'autostart'));
ok('the maker settings page is opened for OPPO/ColorOS (and others), with app info as a fallback', /com\.coloros\.safecenter/.test(mod) && /ACTION_APPLICATION_DETAILS_SETTINGS/.test(mod) && /com\.coloros\.safecenter/.test(manifest));

// ---------- Recipe library ----------
const dir = 'modules/fitsmen-focus-lock/android/src/main/assets/recipes/';
ok('the recipe library is built into the app', existsSync(dir + 'index.json') && readdirSync(dir).filter((f) => /^\d\d\.json$/.test(f)).length === 40);
const lib: Library = JSON.parse(src(dir + 'index.json'));
ok('thousands of recipes (over 2,500)', lib.rows.length > 2500 && lib.meta.count === lib.rows.length);
const bit = (m: string) => 1 << lib.meta.meals.indexOf(m);
const n = (m: string) => lib.rows.filter((r) => r[2] & bit(m)).length;
ok('lots of breakfasts (200+), lunches and dinners', n('breakfast') >= 200 && n('lunch') >= 300 && n('dinner') >= 300);
ok('every recipe has a time, and cuisines include South Asian, Middle Eastern and African', lib.rows.every((r) => r[4] > 0) && ['South Asian', 'Middle Eastern', 'African', 'Turkish'].every((c) => lib.meta.cuisines.includes(c)));
ok('the source is credited with its licence', lib.meta.source === 'Wikibooks Cookbook' && lib.meta.license === 'CC BY-SA 4.0');
const all = readdirSync(dir).filter((f) => /^\d\d\.json$/.test(f)).flatMap((f) => Object.values(JSON.parse(src(dir + f))) as { i: string[]; p: string[]; u: string }[]);
ok('every recipe has ingredients, steps and a source page', all.length === lib.rows.length && all.every((r) => r.i.length >= 2 && r.p.length >= 1 && /^Cookbook:/.test(r.u)));
const ALLOWED = /\b(halal [a-z ]{0,25}?(sausages?|bacon|hot ?dogs?|pepperoni|salami|chorizo|ham|marshmallows?)|vegetarian oyster sauce|(wine|cider|sherry|rice|malt) vinegar|ginger (ale|beer)|root beer|scotch bonnets?|butterscotch)\b/gi;
const BAD = /\b(pork|bacon|ham|lard|pancetta|prosciutto|chorizo|pepperoni|salami|gelatine?|wine|beer|rum|brandy|vodka|whiske?y|sherry|sake|mirin|liqueur|cognac|bourbon|tequila|champagne|shrimps?|prawns?|crabs?|lobsters?|mussels?|oysters?|clams?|squid|octopus|crayfish|scallops?)\b/i;
const bad = all.filter((r) => BAD.test([...r.i, ...r.p].join(' ').replace(ALLOWED, ' ')));
ok(`no recipe has pork, alcohol, gelatin or shellfish (${bad.length} found)`, bad.length === 0);
ok('there is no halal switch any more: everything is halal', !/Halal recipes<\/Text>/.test(src('src/screens/Nutrition.tsx')) && !/<Switch/.test(src('src/screens/Nutrition.tsx')));
const meta = lib.meta;
const key = (k: string) => meta.foods.findIndex((f) => f[0] === k);
const fake: Library = { meta, rows: [
  [0, 'Egg fried rice', bit('lunch') | bit('dinner'), 0, 20, 0, 1, 1, [key('egg'), key('rice')], [], 0],
  [1, 'Chicken curry', bit('dinner'), 0, 45, 0, 2, 1, [key('chicken'), key('onion'), key('tomato')], [], 1],
  [2, 'Banana smoothie', bit('breakfast') | bit('drink'), -1, 5, 0, 1, 1 << meta.equipment.findIndex((e) => e[0] === 'blender'), [key('banana'), key('milk')], [], 0],
  [3, 'Oven omelette', bit('breakfast'), 4, 30, 1, 1, 1 << meta.equipment.findIndex((e) => e[0] === 'oven'), [key('egg')], [], 0],
] };
const titles = (f: Partial<typeof NO_FILTERS>) => filterRecipes(fake, { ...NO_FILTERS, ...f }).map((m) => m.row[1]).join(', ');
ok('meal filter: breakfast', titles({ meal: 'breakfast' }) === 'Banana smoothie, Oven omelette');
ok('what I have: only what I have, best match first', titles({ have: ['egg', 'rice'], missingOk: 0 }) === 'Egg fried rice, Oven omelette');
ok('what I have: missing 1 shows what is missing', filterRecipes(fake, { ...NO_FILTERS, have: ['banana'], missingOk: 1 }).find((m) => m.row[1] === 'Banana smoothie')?.missing.join() === 'Milk');
ok('equipment: recipes needing a blender are hidden without one', !titles({ equipment: ['stove', 'oven'] }).includes('Banana smoothie') && titles({ equipment: ['stove', 'oven'] }).includes('Oven omelette'));
ok('cuisine and time filters', titles({ cuisine: 0 }) === 'Chicken curry, Egg fried rice' && titles({ maxMinutes: 15 }) === 'Banana smoothie');
ok('search finds by title or food', titles({ q: 'curry' }) === 'Chicken curry' && titles({ q: 'banana' }) === 'Banana smoothie');
ok('time label says "about" when estimated', timeLabel(fake.rows[3]) === 'about 30 min' && timeLabel(fake.rows[1]) === '45 min' && timeLabel([9, 'x', 0, -1, 90, 0, 0, 0, [], [], 0]) === '1 h 30 min');
ok('food groups come first, then foods (vegetables, meat, dairy…)', foodGroups(meta).length === 8 && foodGroups(meta).every((g) => g[2].length > 0));
ok('a real search: breakfast with eggs and bread, only what I have', filterRecipes(lib, { ...NO_FILTERS, meal: 'breakfast', have: ['egg', 'bread', 'milk', 'butter'], missingOk: 0 }).length >= 5);

// ---------- Push-ups, camera, taps ----------
ok('parallette push-ups count as push-ups on camera; pike and knee push-ups do not', cameraKind('x', 'Parallette push-ups') === 'pushup' && cameraKind('x', 'Push-ups') === 'pushup' && cameraKind('x', 'Pike push-ups') === null && cameraKind('x', 'Knee push-ups') === null);
ok('a push-up only counts with a straight body line (back, hips and legs)', PUSHUP_MIN_LINE === 140 && PUSHUP_COUNT_LINE === 130 && /That one did not count/.test(src('src/lib/repCounter.ts')));
ok('the camera runs the pose model on the CPU and stops offering itself after two crashes', /useState\(Delegate\.CPU\)/.test(src('src/screens/CameraCounter.tsx')) && /CRASH_LIMIT = 2/.test(src('src/screens/CameraCounter.tsx')));
ok('a tap that lands right after the screen changes is ignored (no accidental Skip rest)', tapLocked(1000, 1500, 1200) && !tapLocked(1000, 2300, 1200) && /disabled=\{bottom\.locked\}/.test(src('src/screens/TrainScreen.tsx')));

// ---------- Ranks ----------
ok('every rank has an animal and a motto', RANK_ART.length === LADDER.length && RANK_MOTTO.length === LADDER.length);
ok('ten avatar borders; tier borders unlock at their tier', BORDERS.length === 10 && BORDERS[4].name === 'Bronze' && BORDERS[4].level === TIERS.find((t) => t.tier === 'Bronze')!.fromRank + 1 && BORDERS[9].name === 'Legend');
ok('each new tier lists its perks; GOAT says top rank', rankPerks(3).some((x) => /Bronze/.test(x)) && rankPerks(20).some((x) => /GOAT/.test(x)) && rankPerks(1).length === 0);
const ways = XP_WAYS.map((w) => w[2]).join(' ');
ok('the XP list uses the real numbers', ways.includes(`+${COMPLETE_XP} XP`) && ways.includes(`+${SET_XP} XP`) && ways.includes(`+${PR_XP} XP`) && ways.includes(`+${DUEL_XP} XP`) && ways.includes(`+${HABIT_XP} XP`) && ways.includes(`+${ROUTINE_XP} XP`) && ways.includes(`${DAILY_XP_CAP} XP a day`));
ok('tapping the rank card opens the ladder on Home and Progress', /RankCardLadder/.test(src('src/screens/HomeScreen.tsx')) && /RankCardLadder/.test(src('src/screens/ProgressScreen.tsx')));
// ---------- Co-op and late reminders ----------
const wt = src(K + 'WorkoutTime.kt');
ok('a workout screen more than an hour late does not pop up (the lock still applies the same day)', /LATE_MS = 60 \* 60_000L/.test(wt) && /putExtra\("at", n\.first\)/.test(wt) && /now - at <= WorkoutTime\.LATE_MS\) WorkoutTime\.show/.test(wt) && /WorkoutTime\.today\(at\) == WorkoutTime\.today\(now\)\) WorkoutTime\.lock\(c\)/.test(wt));
ok('raid: 30 HP per squad member, every set is a hit, the same boss for the whole squad', raidHp(3) === 90 && challengeValue('raid', { workouts: 2, sets: 17, habitCheckins: 4 }) === 17 && bossFor('abc').name === bossFor('abc').name);
ok('raid state: HP left, down at 0, never negative', raidState(50, 2).left === 10 && !raidState(50, 2).down && raidState(70, 2).left === 0 && raidState(70, 2).down && raidState(5, 1, null, '2026-12-22').down);
ok('raid wording never blames anyone', !/fail|lost|lose|lazy you|weak/i.test([raidLine(0, 3, 0, true), raidLine(20, 3, 5, true), raidLine(20, 3, 0, false), raidLine(90, 3, 30, true)].join(' ')));
const cc = cheerCounts([{ activity_id: 1, user_id: 'a', kind: 'fire' }, { activity_id: 1, user_id: 'b', kind: 'fire' }, { activity_id: 1, user_id: 'a', kind: 'clap' }], 'a');
ok('cheer counts per post, and which ones you gave', cc.get(1)!.counts.fire === 2 && cc.get(1)!.mine.has('clap') && !cc.get(1)!.mine.has('strong'));
const mig = src('supabase/migrations/0008_raids_cheers.sql');
ok('server: raids allowed, boss defeat posts once, cheers only between friends, never on your own post', /'raid'\)\)/.test(mig) && /defeated_at is null/.test(mig) && /if owner = p_caller then/.test(mig) && /not_friends/.test(mig) && /grant execute on function public\.%s to service_role/.test(mig));
ok('the friends function accepts cheers (only fire, strong, clap)', /cheer: \{ fn: 'fs_cheer'/.test(src('supabase/functions/friends/handler.ts')));
// ---------- Calories (2026-12-22: ranges were about 400-600 too high for active teens) ----------
ok('an hour most days is active, not very active; very active from 7.5 hours a week', activity(6, 60) === 1.55 && activity(5, 90) === 1.725 && activity(3, 30) === 1.45);
ok('the growth boost fades out by 18', growthFactor(13) === 1.1 && growthFactor(16) === 1.06 && growthFactor(18) === 1);
const r16 = calorieRange({ age: 16, sex: 'male', heightCm: 178, weightKg: 60, days: 6, minutes: 60 })!, r17 = calorieRange({ age: 17, sex: 'male', heightCm: 190, weightKg: 85, days: 6, minutes: 60 })!;
ok('realistic teen ranges: 16 y, 178 cm, 60 kg, 6 x 60 min about 2,600-2,900; a big 17-year-old stays under 3,500', r16.min === 2600 && r16.max === 2900 && r17.max <= 3500);
ok('the card says the top number is an upper limit, not a target', /the second is an upper limit, not a target/.test(src('src/screens/FoodScreen.tsx')));
ok('the coach sees the range and explains it (never below the minimum, never a diet for teens)', /foodRange: foodRangeContext\(d\)/.test(src('src/lib/coachLogic.ts')) && /APP DATA foodRange/.test(src('supabase/functions/coach/handler.ts')) && /never suggest eating below the minimum/.test(src('supabase/functions/coach/handler.ts')));
ok('coach: busy AI is retried 3 times, then lighter models', /GEMINI_FALLBACK_MODELS = \['gemini-flash-latest', 'gemini-flash-lite-latest'\]/.test(src('supabase/functions/coach/handler.ts')));
// ---------- Camera crash (found 2026-12-22 on an ARM emulator: 'Compiling JS failed: invalid empty parentheses') ----------
ok('the worklets Babel plugin is on, so the camera frame processor compiles instead of closing the app', /react-native-worklets-core\/plugin/.test(src('babel.config.js')) && ['@babel/plugin-proposal-optional-chaining', '@babel/plugin-proposal-nullish-coalescing-operator', '@babel/plugin-transform-template-literals'].every((d) => d in JSON.parse(src('package.json')).devDependencies));
ok('the frame processor in the pose library is really transformed into a worklet', (() => { const b = require('@babel/core'); const f = 'node_modules/react-native-mediapipe-posedetection/src/index.tsx'; return /__workletHash/.test(b.transformSync(src(f), { filename: f, cwd: process.cwd() }).code); })());
ok('updates are exported with a clean cache', /expo export --platform android --clear/.test(src('tools/ota/publish.mjs')));
// ---------- Camera framing and form lines (owner: kept saying reposition; wants form lines) ----------
const body = (pts: Record<number, [number, number]>, vis = 0.9): Landmark[] => Array.from({ length: 33 }, (_, i) => ({ x: (pts[i]?.[0] ?? 0.5), y: (pts[i]?.[1] ?? 0.5), visibility: pts[i] ? vis : 0.02 }));
const both = (o: Record<number, [number, number]>) => { const r: Record<number, [number, number]> = {}; for (const [k, v] of Object.entries(o)) { r[+k] = v; r[+k + 1] = v; } return r; };
const goodPush = body(both({ 11: [0.2, 0.5], 13: [0.2, 0.62], 15: [0.2, 0.74], 23: [0.5, 0.52], 25: [0.65, 0.53], 27: [0.8, 0.54] }));
const saggy = body(both({ 11: [0.2, 0.5], 13: [0.2, 0.62], 15: [0.2, 0.74], 23: [0.5, 0.7], 25: [0.65, 0.6], 27: [0.8, 0.54] }));
const g = formLines('pushup', goodPush, 1080, 2000), b = formLines('pushup', saggy, 1080, 2000);
ok('push-up lines: green body line when straight, red when the hips sag, plus a dashed guide', g.lines.some((l) => l.tone === 'good') && !g.lines.some((l) => l.tone === 'bad') && b.lines.some((l) => l.tone === 'bad') && g.lines.some((l) => l.guide));
ok('lines skip joints that are not visible (feet cut off)', (() => { const cut = body(both({ 11: [0.2, 0.5], 13: [0.2, 0.62], 15: [0.2, 0.74], 23: [0.5, 0.52] })); const d = formLines('pushup', cut, 1080, 2000); return d.lines.length > 0 && d.lines.every((l) => l.a.every(Number.isFinite) && l.b.every(Number.isFinite)); })());
ok('no person: nothing is drawn', formLines('squat', null, 1080, 2000).lines.length === 0);
const camSrc = src('src/screens/CameraCounter.tsx');
ok('the camera converts points to the screen before judging form (frames can be turned 90 degrees)', /vc\.convertPoint\(fd/.test(camSrc) && /vc\.getFrameDims\(r\)/.test(camSrc));
ok('the pose model accepts dimmer rooms and the form lines are drawn', /minPoseDetectionConfidence: 0\.3/.test(camSrc) && /<FormOverlay/.test(camSrc));
ok('position tips wait for a problem that lasts, then at most every 12 s', /statusSince\.current\.at > 2500/.test(camSrc) && /lastCueAt\.current > 12000/.test(camSrc));
// ---------- Recipes home, finder and cook mode (owner: quick well-known picks, a guided finder, allergies, Indian) ----------
ok('every quick pick is in the library: 12 breakfasts, 12 lunches, 12 dinners, all 45 minutes or less', (['breakfast', 'lunch', 'dinner'] as const).every((m) => quickPicks(lib, m).length === QUICK_PICKS[m].length && QUICK_PICKS[m].length === 12 && quickPicks(lib, m).every((r) => r[4] <= 45)));
ok('quick picks are everyday dishes (French toast, scrambled eggs, chicken fried rice, chicken biryani, dal)', ['French Toast', 'Basic Scrambled Eggs', 'Chicken Fried Rice', 'Chicken Biryani', 'Indian Moong Dal'].every((t) => Object.values(QUICK_PICKS).flat().includes(t)));
ok('Indian is a cuisine', cuisineLabel('South Asian') === 'Indian' && lib.meta.cuisines.includes('South Asian'));
const toast = lib.rows.find((r) => r[1] === 'French Toast')!, biryani = lib.rows.find((r) => r[1] === 'Chicken Biryani')!;
ok('allergies and diet: French toast is out for egg allergy and vegans, in for vegetarians; chicken biryani is out for vegetarians', !fitsNeeds(lib, toast, ['egg'], 'any') && !fitsNeeds(lib, toast, [], 'vegan') && fitsNeeds(lib, toast, [], 'vegetarian') && !fitsNeeds(lib, biryani, [], 'vegetarian') && fitsNeeds(lib, biryani, [], 'any'));
ok('the finder leaves out recipes that do not fit the allergies', filterRecipes(lib, { ...NO_FILTERS, allergies: ['egg'] }).every((m) => !m.row[8].some((i) => lib.meta.foods[i][0] === 'egg')));
ok('the recipe page lists allergens from the full ingredients', allergensIn(['2 eggs', '1 cup milk', 'Bread', '# Topping', 'Almonds']).join() === 'Tree nuts,Milk,Eggs,Gluten');
ok('cook mode: a step with a time gets a timer button', stepTimer('Simmer for 10–15 minutes')!.seconds === 900 && stepTimer('Bake for 1 hour')!.label === '1 h' && stepTimer('Stir well') === null);
const rl = src('src/screens/RecipeLibrary.tsx');
ok('the Recipes home shows quick picks first, then a guided Find a recipe with 5 steps', /QUICK_TITLE\[meal\]/.test(rl) && /Find a recipe/.test(rl) && /const STEPS = \['Meal', 'Food you have', 'Your kitchen', 'Allergies and diet', 'Cuisine and time'\]/.test(rl) && /Start cooking, step by step/.test(rl));
ok('no alcohol icons anywhere (halal app)', !/wine-outline|beer-outline|wine\b'|'beer'/.test(['src/screens/RecipeLibrary.tsx', 'src/screens/FoodScreen.tsx', 'src/screens/Nutrition.tsx'].map(src).join('')));
// ---------- Update patch ----------
ok('the update patch is applied after every install (GitHub Pages cannot send the protocol header)', existsSync('patches/expo-updates+29.0.20.patch') && /null, 0, 1 -> \{/.test(src('node_modules/expo-updates/android/src/main/java/expo/modules/updates/manifest/UpdateFactory.kt')) && /"postinstall": "patch-package"/.test(src('package.json')));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
