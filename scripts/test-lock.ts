// Distraction Lock: pure helpers plus static checks on the native module's safety guarantees.
// The blocking itself runs in Kotlin and can only be tried on a phone or emulator.
import { readFileSync, readdirSync } from 'fs';
import { lockEnd, packagesToLock, mergeInstalled, remaining, NEVER_BLOCK, LOCK_MINUTES, MAX_LOCK_MS } from '../src/lib/lockLogic';
import { reduce, initialFlow } from '../src/lib/reminderFlow';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const K = 'modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/';
const kt = readdirSync(K).map((f) => readFileSync(K + f, 'utf8')).join('\n');
const manifest = readFileSync('modules/fitsmen-focus-lock/android/src/main/AndroidManifest.xml', 'utf8');

ok('lock lengths: preset minutes only up to 12 hours; junk durations refused', LOCK_MINUTES.every((m) => lockEnd(0, m) === m * 60000) && lockEnd(0, 0) === null && lockEnd(0, -5) === null && lockEnd(0, NaN) === null && lockEnd(0, MAX_LOCK_MS / 60000 + 1) === null);
const apps = [
  { id: '1', name: 'TikTok', on: true, pkg: 'com.zhiliaoapp.musically' }, { id: '2', name: 'Phone', on: true, pkg: 'com.google.android.dialer' },
  { id: '3', name: 'Settings', on: true, pkg: 'com.android.settings' }, { id: '4', name: 'Bad', on: true, pkg: 'not a package' },
  { id: '5', name: 'Off', on: false, pkg: 'com.instagram.android' }, { id: '6', name: 'Dup', on: true, pkg: 'com.zhiliaoapp.musically' }, { id: '7', name: 'Self', on: true, pkg: 'com.fitsmen.app' },
];
ok('only chosen, valid apps are locked; phone, Settings and FITSMEN never are; no duplicates', packagesToLock(apps).join() === 'com.zhiliaoapp.musically');
const merged = mergeInstalled([{ id: 'a', name: 'TikTok', on: true, pkg: 'com.zhiliaoapp.musically' }], [{ pkg: 'com.zhiliaoapp.musically', name: 'TikTok' }, { pkg: 'com.reddit.frontpage', name: 'Reddit' }, { pkg: 'com.android.settings', name: 'Settings' }]);
ok('installed apps are added switched off; your choices are kept; protected apps are never offered', merged.length === 2 && merged[0].on && merged[1].pkg === 'com.reddit.frontpage' && !merged[1].on);
ok('countdown text', remaining(90_000, 0) === '1:30' && remaining(2 * 3600_000 + 5 * 60_000, 0) === '2 h 5 min' && remaining(0, 10) === '0:00');

// native guarantees (static checks on the Kotlin and manifest)
ok('never blocks calls, emergency, Settings, contacts, the home screen or FITSMEN', ['com.android.settings', 'com.google.android.dialer', 'com.android.emergency', 'com.android.phone', 'com.google.android.contacts'].every((p) => kt.includes(`"${p}"`)) && /CATEGORY_HOME/.test(kt) && /defaultDialerPackage/.test(kt) && /s\.add\(ctx\.packageName\)/.test(kt) && NEVER_BLOCK.includes('com.fitsmen.app'));
ok('auto-release at the end time, even with the app closed (service checks the saved end time and stops itself)', /if \(!LockState\.isActive\(this\)\) \{ release\(\); return false \}/.test(kt) && /START_STICKY/.test(kt) && /getLong\("endsAt"/.test(kt));
ok('no lock can be ended from the lock screen or its notification (owner: no emergencies, no "not today")', !/"Emergency release"/.test(kt) && !/"Emergency unlock"/.test(kt) && !/End lock early/.test(kt) && !/"Not today"/.test(kt) && /fun endEarly\(ctx: Context\): Boolean \{\s*if \(LockState\.isStrict\(ctx\)\) return false/.test(kt) && /fun isStrict\(ctx: Context\): Boolean = isBedtime\(ctx\) \|\| isWorkout\(ctx\)/.test(kt));
ok('Back on the lock screen goes home, never into the locked app', /override fun onBackPressed\(\) \{ goHome\(\) \}/.test(kt));
ok('it refuses to start without both permissions, with no apps, or for more than 12 hours', /LockState\.isStrict\(c\) \|\| !hasUsageAccess\(c\) \|\| !canOverlay\(c\) \|\| pkgs\.isEmpty\(\) \|\| end <= now \+ 5_000 \|\| end > now \+ 12 \* 3_600_000L/.test(kt));
ok('manifest: usage access, overlay, special-use foreground service with a stated purpose, launcher-only app list', ['PACKAGE_USAGE_STATS', 'SYSTEM_ALERT_WINDOW', 'FOREGROUND_SERVICE_SPECIAL_USE', 'PROPERTY_SPECIAL_USE_FGS_SUBTYPE', 'android.intent.category.LAUNCHER'].every((x) => manifest.includes(x)) && !manifest.includes('QUERY_ALL_PACKAGES') && !/AccessibilityService|BIND_ACCESSIBILITY/.test(manifest + kt));
ok('nothing about app use is stored or sent: the service only compares the front app with your list', !/fetch|http|Socket|upload/i.test(kt) && !/SharedPreferences|edit\(\)|File|Log\./.test(readFileSync(K + 'FrontApps.kt', 'utf8')));

// Split screen (owner found it on an OPPO A96): recent apps, 3 dots, Split screen, and the locked app kept running next to the block screen
const svc = readFileSync(K + 'FocusLockService.kt', 'utf8'), cover = readFileSync(K + 'LockCover.kt', 'utf8'), blk = readFileSync(K + 'BlockActivity.kt', 'utf8'), front = readFileSync(K + 'FrontApps.kt', 'utf8');
ok('the lock looks at every app on screen, not only the last one opened', /front\.read\(\)\.firstOrNull \{ it in locked && !NeverBlock\.contains\(this, it\) \}/.test(svc) && !/foregroundApp/.test(svc));
ok('an app that was already open when the lock starts is seen (looks back 12 hours, not 20 seconds)', /LOOK_BACK = 12 \* 3_600_000L/.test(front) && /upTo = now - LOOK_BACK/.test(front));
ok('a locked app that is paused but still visible (OPPO split screen, pop-up video) counts as open', /now - at > PAUSED_MS/.test(front) && /PAUSED_MS = 4_000L/.test(front) && /STOPPED -> \{ val old = paused\.remove\(key\)/.test(front));
ok('the block screen cannot sit in half a split screen', /BlockActivity"[\s\S]*?android:resizeableActivity="false"/.test(manifest) && /isInMultiWindowMode\) return false\s*LockCover\.show/.test(blk));
ok('a locked app still showing beside the block screen gets the whole screen covered, then the home screen', /now - since < STUCK_MS/.test(svc) && /LockCover\.show\(this, app\)\s*if \(lastHome < since\)/.test(svc) && /MATCH_PARENT, MATCH_PARENT, type/.test(cover));
ok('the cover never blocks a phone call and never traps anyone', /if \(isAside\(\) \|\| inCall\(c\)/.test(cover) && /MODE_RINGTONE/.test(cover) && /Let me close it \(5 seconds\)/.test(cover) && (svc.match(/LockCover\.drop\(this\)/g) ?? []).length === 3 && svc.includes('if (LockCover.inCall(this)) LockCover.drop(this)'));

// reminder snooze integration (existing flow) still asks first and releases on every exit
const s1 = reduce(initialFlow, { t: 'open', dayIndex: 0, now: 0 } as any);
ok('the snooze lock only starts after confirming, ends when its time is up, and has no early way out', (() => {
  const src = readFileSync('src/lib/reminderFlow.ts', 'utf8');
  return /case 'endSnooze': return same;/.test(src) && /case 'expire': return s\.snooze && a\.now >= s\.snooze\.endsAt/.test(src) && !!s1;
})());
console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
