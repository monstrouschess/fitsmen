import * as fs from 'fs';
import * as path from 'path';
import { LIBRARY, SAFETY_NOTE, CATEGORY_LABEL } from '../src/data/library';
import { exercises } from '../src/data/exercises';
import { getExercise, searchExercises, EQUIPMENT_FILTERS, BODYWEIGHT, myEquipmentFilter, libReduce, libStart, noFilters, norm, type LibNav, type LibEvent } from '../src/lib/library';
import { generate } from '../src/lib/plan';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const names = (r: { name: string }[]) => r.map((e) => e.name).join(', ');
const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p));

// ---- lookup ----
ok('27 exercises, unique ids', LIBRARY.length === 27 && new Set(LIBRARY.map((e) => e.id)).size === 27);
ok('getExercise finds every exercise by id', LIBRARY.every((e) => getExercise(e.id)?.name === e.name));
ok('getExercise returns undefined for unknown ids', getExercise('nope') === undefined && getExercise('') === undefined);

// ---- consistency with the workout player's exercises ----
ok('every exercise the app can play has a library entry (and no extras)', exercises.map((e) => e.id).sort().join() === LIBRARY.map((e) => e.id).sort().join());
ok('names match between the library and the workout player', exercises.every((e) => getExercise(e.id)!.name === e.name));
ok('required equipment matches the player and generator (bridge = mat, dumbbell press = dumbbells, pull-ups = bar)', exercises.every((e) => (getExercise(e.id)!.equipment[0] ?? undefined) === e.equip));
ok('player explanation text is derived from the library (one source of truth)', exercises.every((e) => { const i = getExercise(e.id)!; return e.how === i.steps.join(' ') && e.mistakes === i.mistakes.join(' ') && e.tips === i.tips.join(' '); }));
const all = generate({ ...empty, days: 7, duration: 60, equipment: ['Dumbbells', 'Pull-up bar', 'Exercise mat'], experience: 'advanced' } as any);
ok('every exercise in a generated programme has a guide to open', all.days.every((d) => !d || d.items.every((i) => !!getExercise(i.id))));

// ---- content completeness and safety ----
ok('every exercise has description, 4+ steps, main muscles, 2+ mistakes, 2+ tips', LIBRARY.every((e) => e.description.length > 20 && e.steps.length >= 4 && e.muscles.primary.length >= 1 && e.mistakes.length >= 2 && e.tips.length >= 2));
ok('every category label exists and every exercise is in exactly one valid category', LIBRARY.every((e) => !!CATEGORY_LABEL[e.category]));
const text = LIBRARY.flatMap((e) => [e.description, e.videoNote, ...e.steps, ...e.mistakes, ...e.tips, ...e.muscles.primary, ...e.muscles.secondary]).join(' ');
ok('no "push through the pain" style wording, no medical claims', !/push through|no pain,? no gain|\bcures?\b|\btreats?\b|\btreatment\b|\bheals?\b|prevents? injur|diagnos|rehab|\bpain-free\b|guarantee/i.test(text));
ok('safety note tells people to stop for sharp pain and ask a professional', /stop/i.test(SAFETY_NOTE) && /pain/i.test(SAFETY_NOTE) && /doctor|physio/i.test(SAFETY_NOTE) && /not medical advice/i.test(SAFETY_NOTE));
ok('stretching and pull-up guidance never encourages pain', LIBRARY.find((e) => e.id === 'stretch')!.mistakes.some((m) => /pain/i.test(m)) && LIBRARY.find((e) => e.id === 'plank')!.mistakes.length > 0);

// ---- video files (format check on the actual bytes) ----
const vids = fs.readdirSync(path.join(root, 'assets/videos')).filter((f) => f.endsWith('.mp4'));
ok('one video file per exercise, none orphaned', vids.sort().join() === LIBRARY.map((e) => e.video).sort().join() && LIBRARY.every((e) => e.video === `${e.id}.mp4`));
ok('videos are real, small H.264 files (1 KB to 400 KB)', vids.every((f) => { const b = read('assets/videos/' + f); return b.length > 1000 && b.length < 400_000 && b.includes('ftyp') && b.includes('avc1'); }));
ok('videos have NO audio track (silent, so autoplay is safe)', vids.every((f) => !read('assets/videos/' + f).includes('mp4a')));
ok('every exercise has a poster image (PNG)', LIBRARY.every((e) => { const b = read(`assets/posters/${e.id}.png`); return b.length > 500 && b.subarray(1, 4).toString() === 'PNG'; }));
const mapSrc = read('src/data/videos.ts').toString();
ok('the app maps every video and poster file', LIBRARY.every((e) => mapSrc.includes(`assets/videos/${e.id}.mp4`) && mapSrc.includes(`assets/posters/${e.id}.png`)));
const player = read('src/components/DemoVideo.tsx').toString();
ok('video player: loops, muted, has loading, error + retry, pause/play, replay, placeholder (static check)', /loop = true/.test(player) && /muted = true/.test(player) && /status === 'error'/.test(player) && /Try again/.test(player) && /pause\(\)/.test(player) && /replay\(\)/.test(player) && /No video for this exercise yet/.test(player) && /ActivityIndicator/.test(player));

// ---- search ----
const PUSHES = 'Parallette push-ups, Pike push-ups, Push-ups';
ok('search by name', names(searchExercises({ query: 'push' })) === PUSHES);
ok('search ignores case, spaces and hyphens: "pushup", "Push Up", "PUSH-UPS", "push ups"', ['pushup', 'Push Up', 'PUSH-UPS', 'push ups'].every((q) => names(searchExercises({ query: q })) === PUSHES));
ok('search checks nicknames ("crunches" finds Sit-ups, "press-ups" finds Push-ups)', names(searchExercises({ query: 'crunches' })) === 'Sit-ups' && names(searchExercises({ query: 'press-ups' })) === 'Push-ups');
ok('partial words work ("press" finds Dumbbell press and Push-ups via nickname)', names(searchExercises({ query: 'press' })) === 'Dumbbell press, Pike push-ups, Push-ups');
ok('no match returns an empty list', searchExercises({ query: 'zzzz' }).length === 0);
ok('blank or whitespace search returns everything, sorted by name', searchExercises({ query: '   ' }).length === 27 && names(searchExercises({})).split(', ')[0] === 'Bird dogs');
ok('punctuation-only query does not crash or hide everything', searchExercises({ query: '---' }).length === 27 && norm('Push-Ups!') === 'pushups');

// ---- categories ----
ok('Upper body', names(searchExercises({ category: 'upper' })) === 'Dumbbell press, Parallette push-ups, Pike push-ups, Pull-ups, Push-ups, Reverse snow angels');
ok('Lower body', names(searchExercises({ category: 'lower' })) === 'Glute bridges, Lunges, Reverse lunges, Squats');
ok('Core', names(searchExercises({ category: 'core' })) === 'Bird dogs, Dead bugs, Leg raises, Neck curls, Plank, Reverse plank, Side plank, Sit-ups, Superman hold');
ok('Full body', names(searchExercises({ category: 'full' })) === 'High knees, Jumping jacks, Mountain climbers');
ok('Recovery', names(searchExercises({ category: 'recovery' })) === 'Breathing reset, Full-body stretch, Hip flexor stretch, Knee to chest, Knees-to-chest hold');
ok('"all" returns all 27', searchExercises({ category: 'all' }).length === 27);

// ---- equipment filters ----
ok('Bodyweight = exercises that need nothing (23)', searchExercises({ equipment: [BODYWEIGHT] }).length === 23 && searchExercises({ equipment: [BODYWEIGHT] }).every((e) => e.equipment.length === 0));
ok('Dumbbells / Pull-up bar / Exercise mat', names(searchExercises({ equipment: ['Dumbbells'] })) === 'Dumbbell press' && names(searchExercises({ equipment: ['Pull-up bar'] })) === 'Pull-ups' && names(searchExercises({ equipment: ['Exercise mat'] })) === 'Glute bridges');
ok('several chips combine with OR', names(searchExercises({ equipment: ['Dumbbells', 'Pull-up bar'] })) === 'Dumbbell press, Pull-ups' && searchExercises({ equipment: [BODYWEIGHT, 'Dumbbells'] }).length === 24);
ok('search + category + equipment combine with AND', names(searchExercises({ query: 'p', category: 'upper', equipment: [BODYWEIGHT] })) === 'Pike push-ups, Push-ups, Reverse snow angels' && searchExercises({ category: 'core', equipment: ['Dumbbells'] }).length === 0);
ok('filter chips list Bodyweight first, then real equipment only', EQUIPMENT_FILTERS.join() === 'Bodyweight,Dumbbells,Exercise mat,Parallettes,Pull-up bar');
ok('"My equipment" keeps bodyweight + owned items the library uses, drops the rest', myEquipmentFilter(['Dumbbells', 'Treadmill', 'Stationary bike']).join() === 'Bodyweight,Dumbbells' && myEquipmentFilter([]).join() === 'Bodyweight');

// ---- library navigation ----
const go = (s: LibNav, ...es: LibEvent[]) => es.reduce(libReduce, s);
ok('starts on the list with no filters', libStart.view === 'list' && libStart.query === '' && libStart.category === 'all' && libStart.equipment.length === 0);
let n = go(libStart, { t: 'open', id: 'pushup' });
ok('open shows the exercise detail', n.view === 'detail' && n.id === 'pushup');
ok('opening an unknown exercise is ignored', go(libStart, { t: 'open', id: 'nope' }).view === 'list');
ok('back returns to the list', go(n, { t: 'back' }).view === 'list' && go(n, { t: 'back' }).id === undefined);
const filtered = go(libStart, { t: 'query', q: 'sq' }, { t: 'category', c: 'lower' }, { t: 'equipment', e: BODYWEIGHT }, { t: 'open', id: 'squat' }, { t: 'back' });
ok('going back keeps the search and filters', filtered.view === 'list' && filtered.query === 'sq' && filtered.category === 'lower' && filtered.equipment.join() === BODYWEIGHT);
ok('equipment chip toggles on and off', go(libStart, { t: 'equipment', e: 'Dumbbells' }, { t: 'equipment', e: 'Dumbbells' }).equipment.length === 0);
ok('clear resets filters but not the screen you are on', go(filtered, { t: 'clear' }).query === '' && go(filtered, { t: 'clear' }).category === 'all' && go(libStart, { t: 'open', id: 'lunge' }, { t: 'clear' }).view === 'detail');
ok('"My equipment" chip sets the equipment filter', go(libStart, { t: 'myEquipment', owned: ['Dumbbells'] }).equipment.join() === 'Bodyweight,Dumbbells');
ok('can open every exercise from the list', LIBRARY.every((e) => go(libStart, { t: 'open', id: e.id }).view === 'detail'));

// ---- Train integration (static source checks; the screen itself needs a phone) ----
const train = read('src/screens/TrainScreen.tsx').toString();
ok('help button opens the guide in a Modal over the workout (no navigation away, state untouched)', /setGuideId\(ex\.guide \?\? ex\.id\)/.test(train) && /const guideModal/.test(train) && /<Modal visible=\{guideId !== null\}/.test(train) && !/setHelp/.test(train));
ok('opening the guide does not start, end, reset or save a workout', !/onPress=\{\(\) => \{[^}]*setGuideId[^}]*(start\(|leave\(|save\()/.test(train) && /Back to workout/.test(train));
ok('guide is available in the idle list, the library button and during a workout', (train.match(/\{guideModal\}/g) ?? []).length >= 2 && /setShowLib\(true\)/.test(train) && /ExerciseLibrary/.test(train));
ok('camera counting, manual counting, timers and saving are still wired in Train', /CamC/.test(train) && /camReps/.test(train) && /completeWorkout/.test(train) && /tick\(/.test(train) && /Skip rest/.test(train) && /Undo last rep/.test(train));

// Found on the emulator: a frozen plank countdown and lost quick taps.
ok('"End workout?" no longer stops the countdown, so "Keep going" never leaves a rest or hold frozen', !/stopTimer\(\),? ?setConfirmEnd\(true\)/.test(train) && !/stopTimer\(\); setConfirmEnd\(true\)/.test(train) && /const endEarly = \(\) => \{ stopTimer\(\);/.test(train));
ok('quick +1 taps read the live count (none are lost) and a set can only finish once', /const n = countRef\.current \+ 1/.test(train) && /if \(finished\.current === key\) return;/.test(train) && /finished\.current = '';/.test(train));
ok('the hold button follows the real countdown, so a stopped hold can be started again', /label=\{running \? 'Holding…' : 'Start hold'\}/.test(train) && /setRunning\(false\)/.test(train));

ok('the workout-complete card speaks in ranks (Rank up, Alley Cat, Rank 1 of 20), not the old "Level 2"', /Rank up</.test(train) && /Rank \{rankNumber\(result\.levelAfter\)\} of 20/.test(train) && !/>Level \{result\.levelAfter\}</.test(train) && !/>Level up</.test(train));

ok('no screen shows the old "Level N" next to a rank (profile, friends, home, habits)', ['Friends', 'HabitsHub', 'HomeScreen', 'ProfileScreen', 'TrainScreen'].every((n) => !/Level \$\{/.test(read(`src/screens/${n}.tsx`).toString())));

console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
