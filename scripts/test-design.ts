/**
 * Design-system guarantees from the redesign. Mostly static checks on source files (screens need a phone or the web
 * preview to render), plus real contrast maths on the theme tokens.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { colors } from '../src/theme';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const src = (p: string) => readFileSync(p, 'utf8');
const screens = readdirSync('src/screens').filter((f) => f.endsWith('.tsx')).map((f) => `src/screens/${f}`);
const ui = src('src/components/ui.tsx');

// ---- contrast (WCAG 2.1) ----
const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const surfaces = [colors.bg, colors.surface, colors.surfaceHigh, colors.surfaceHigher];
ok('text colours reach 4.5:1 on every surface (text, dim, faint, accent text, success, warning, danger)',
  [colors.text, colors.textDim, colors.textFaint, colors.purpleBright, colors.success, colors.warning, colors.danger].every((f) => surfaces.every((s) => ratio(f, s) >= 4.5)));
ok('white label on filled buttons reaches 4.5:1', ratio('#FFFFFF', colors.purpleFill) >= 4.5);
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const violet = (h: string) => { const [r, g, b] = rgb(h); return b > r && r > g && b - g > 80; };
ok('the accent is violet (purple is the only accent colour) and its text shade reaches 4.5:1', violet(colors.purple) && violet(colors.purpleBright) && surfaces.every((s) => ratio(colors.purpleBright, s) >= 4.5));
ok('primary actions use ink with a white label (>= 4.5:1)', ratio(colors.onInk, colors.ink) >= 4.5);

// ---- components ----
ok('a button with no handler renders disabled instead of silently doing nothing', /const off = disabled \|\| !onPress;/.test(ui) && /accessibilityState=\{\{ disabled: off/.test(ui));
ok('buttons guard against double taps and lock while an async action runs', /now - last\.current < 450/.test(ui) && /setBusy\(true\)/.test(ui));
ok('section actions only render when they can do something', /action && onAction \?/.test(ui));
ok('sub-view header handles Android hardware Back', /export function SubHeader/.test(ui) && /useHardwareBack\(onBack, hardwareBack\)/.test(ui) && /BackHandler\.addEventListener\('hardwareBackPress'/.test(ui));
ok('modal back stack: newest sub-view handler runs first, modal closes only when the stack is empty', /const f = ref\.current\[ref\.current\.length - 1\]; if \(f\) \{ f\(\); return true; \} return false;/.test(ui));
ok('touch targets: buttons and chips are at least 44px tall', /size === 'sm' \? 44 : 54/.test(ui) && /height: 44, borderRadius: radius\.pill/.test(ui));
ok('avatars are icons; old emoji avatars are mapped, not shown as emoji', /export const AVATARS: IconName\[\]/.test(ui) && /'🦁': 'paw'/.test(ui) && /LEGACY\[v\] \?\? null/.test(ui));

// ---- screens ----
const modalsWithoutBack = screens.filter((f) => { const t = src(f); return (t.match(/<Modal\b/g) ?? []).length > (t.match(/onRequestClose=/g) ?? []).length; });
ok('every Modal handles Android Back (onRequestClose)', modalsWithoutBack.length === 0);
const actionChips = screens.flatMap((f) => (src(f).match(/<Chip [^>]*\/>/g) ?? []).filter((tag) => !/\son=/.test(tag.replace(/\{[^{}]*\}/g, '{}'))).map((tag) => `${f}: ${tag.slice(0, 60)}`));
ok('chips are only used for selection; actions use Button', actionChips.length === 0);
ok('Journal and Habits hub step back out of an open entry or edit form before closing', /if \(confirm\) setConfirm\(null\); else if \(sel\) setSel\(null\); else if \(editing\)/.test(src('src/screens/Journal.tsx')) && /if \(!backStack\.run\(\)\) onClose\(\)/.test(src('src/screens/HabitsHub.tsx')) && (src('src/screens/HabitsHub.tsx').match(/useModalBack\(/g) ?? []).length >= 2);
ok('Onboarding and a running workout handle hardware Back', /useHardwareBack\(\(\) => go\(i - 1\), i > 0\)/.test(src('src/screens/Onboarding.tsx')) && /const go = \(n: number\) => \{ setErr\(''\);/.test(src('src/screens/Onboarding.tsx')) && /useHardwareBack\(/.test(src('src/screens/TrainScreen.tsx')));
ok('workout timers count to a fixed end time (correct after the phone sleeps)', /const endAt = Date\.now\(\) \+ secs \* 1000;/.test(src('src/screens/TrainScreen.tsx')));
ok('tab bar sits above the system navigation area instead of floating over content', /useSafeAreaInsets/.test(src('src/navigation/Tabs.tsx')) && !/position: 'absolute'/.test(src('src/navigation/Tabs.tsx')));
ok('no stale "voice not built" claim on Profile', !/not built yet/i.test(src('src/screens/ProfileScreen.tsx')));
ok('Profile covers account, avatar/name, training, programme, coach, voice, reminders, Distraction Lock, privacy, sync, permissions, about',
  ['Avatar and name', 'Training preferences', 'Edit programme', 'Coach personality', 'Coach voice', 'Reminder times', 'Distraction Lock', 'Data & privacy', 'Sync status', 'Permissions', 'Version', 'Log out'].every((x) => src('src/screens/ProfileScreen.tsx').includes(x)));
ok('Distraction Lock is described honestly (locks chosen apps; calls never locked; says when it is not in this build)', /Calls are never locked/.test(src('src/screens/ProfileScreen.tsx')) && /Not in this build/.test(src('src/lib/focusLock.ts')));
ok('Home dashboard: greeting, level, today, tools, habits, this week, next reminder, latest record, recent activity',
  ['Good morning', '<RankCard', 'Start workout', 'Set a record with friends', 'Habits & routines', 'This week', 'Next reminder', 'Latest personal record', 'Recent activity'].every((x) => src('src/screens/HomeScreen.tsx').includes(x)));

// ---- identity ----
const app = JSON.parse(src('app.json')).expo;
const asset = (p: string) => existsSync(p.replace('./', ''));
ok('icon, adaptive icon layers and splash exist and are wired in app.json', app.name === 'FITSMEN' && asset(app.icon) && asset(app.android.adaptiveIcon.foregroundImage) && asset(app.android.adaptiveIcon.backgroundImage) && asset(app.android.adaptiveIcon.monochromeImage)
  && app.plugins.some((p: any) => Array.isArray(p) && p[0] === 'expo-splash-screen' && asset(p[1].image) && p[1].backgroundColor === colors.bg) && app.backgroundColor === colors.bg && app.userInterfaceStyle === 'automatic');   // dark mode follows the phone (owner asked for it)
ok('icons are generated by a committed script', existsSync('tools/make-icons.js'));
ok('Android only, package and versionCode set', app.platforms.join() === 'android' && app.android.package === 'com.fitsmen.app' && Number.isInteger(app.android.versionCode));
const eas = JSON.parse(src('eas.json')).build;
ok('EAS profiles: development (dev client APK), preview (APK), production (AAB)', eas.development.developmentClient === true && eas.development.android.buildType === 'apk' && eas.preview.android.buildType === 'apk' && eas.production.android.buildType === 'app-bundle');
const pkg = JSON.parse(src('package.json'));
ok('web preview packages are dev-only and never ship in the app', ['react-native-web', 'react-dom', '@expo/metro-runtime'].every((k) => !pkg.dependencies[k] && pkg.devDependencies[k]) && !pkg.scripts.ios);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) throw new Error('tests failed');
