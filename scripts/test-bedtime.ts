import { readFileSync } from 'fs';
import { BED_TIMES, WAKE_TIMES, validBedtime, clock, sleepHours, DEFAULT_BEDTIME, lockList, toggleApp, isAlwaysLocked, lockedNames, parseClock } from '../src/lib/lockLogic';
import { STEPS, checkStep } from '../src/lib/onboardingSteps';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');

ok('latest bedtime is 12:00 am', BED_TIMES[BED_TIMES.length - 1] === 24 * 60 && clock(BED_TIMES[BED_TIMES.length - 1]) === '12:00 am');
ok('earliest unlock is 6:00 am', WAKE_TIMES[0] === 6 * 60 && clock(WAKE_TIMES[0]) === '6:00 am');
ok('times go in half hours from 9 pm and to 9 am', BED_TIMES[0] === 21 * 60 && WAKE_TIMES[WAKE_TIMES.length - 1] === 9 * 60 && BED_TIMES.every((t) => t % 30 === 0));
ok('later than midnight is refused', !validBedtime({ bed: 24 * 60 + 30, wake: 7 * 60 }) && !validBedtime({ bed: 30, wake: 7 * 60 }));
ok('unlocking before 6 am is refused', !validBedtime({ bed: 22 * 60, wake: 5 * 60 + 30 }));
ok('the default is 10:30 pm to 7:00 am and valid', validBedtime(DEFAULT_BEDTIME) && clock(DEFAULT_BEDTIME.bed) === '10:30 pm' && clock(DEFAULT_BEDTIME.wake) === '7:00 am');
ok('sleep hours across midnight', sleepHours({ bed: 22 * 60 + 30, wake: 7 * 60 }) === 8.5 && sleepHours({ bed: 24 * 60, wake: 6 * 60 }) === 6);
ok('the longest window stays within the 12-hour lock limit', sleepHours({ bed: 21 * 60, wake: 9 * 60 }) <= 12);

// Required, in setup and for people who already finished setup
const step = STEPS.find((s) => s.id === 'bedtime');
ok('setup has a bedtime question that cannot be skipped', !!step && !step.skip && STEPS.findIndex((s) => s.id === 'bedtime') < STEPS.findIndex((s) => s.id === 'programme'));
ok('setup refuses a missing or out-of-range bedtime', checkStep('bedtime', { ...empty } as any) !== null && checkStep('bedtime', { ...empty, bedtime: { bed: 60, wake: 7 * 60 } } as any) !== null && checkStep('bedtime', { ...empty, bedtime: DEFAULT_BEDTIME } as any) === null);
const app = src('App.tsx');
ok('people who finished setup before must set a bedtime too, as normal setup slides with the counter', /if \(!data\.bedtime\) return <Onboarding only=\{\['bedtime', 'wake', 'apps'\]\} \/>/.test(app));
ok('after logging in on a new phone, setup waits for the saved data instead of jumping mid-way', /if \(session && !data\.onboarded && !firstSyncDone\) return/.test(app) && /setFirstSyncDone\(true\)/.test(src('src/store/index.tsx')) && /setTimeout\(\(\) => setFirstSyncDone\(true\), 8000\)/.test(src('src/store/index.tsx')));
ok('bedtime and wake-up are separate short slides, changed with − and +', STEPS.findIndex((s) => s.id === 'wake') === STEPS.findIndex((s) => s.id === 'bedtime') + 1 && /TimeStepper value=\{bt\.bed\}/.test(src('src/screens/Onboarding.tsx')) && !/ScrollView horizontal/.test(src('src/components/BedtimePicker.tsx')));
ok('the short bedtime-only setup ends with Done and saves', /only && i === steps\.length - 1 \? 'Done'/.test(src('src/screens/Onboarding.tsx')) && /set\(\{ bedtime: bt, focus: d\.focus[ ,]/.test(src('src/screens/Onboarding.tsx')));
ok('the bedtime is sent to the phone whenever it or the apps change', /setBedtime\(b\.bed, b\.wake/.test(app) && /\[b\?\.bed, b\?\.wake, b\?\.weekendBed, b\?\.weekendWake, pkgs\]/.test(app));

// Native: limits, nightly alarm, reboots, safety
const kt = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/Bedtime.kt');
ok('the phone enforces the same limits', /BED_MAX = 24 \* 60/.test(kt) && /WAKE_MIN = 6 \* 60/.test(kt) && /fun valid\(bed: Int, wake: Int\) = bed in BED_MIN\.\.BED_MAX && wake in WAKE_MIN\.\.WAKE_MAX/.test(kt));
ok('an alarm starts it every night, and it is set again after a restart or update', /Alarms\.set\(c, next, pi\)/.test(kt) && /setExactAndAllowWhileIdle/.test(src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/Alarms.kt')) && /ACTION_BOOT_COMPLETED/.test(kt) && /ACTION_MY_PACKAGE_REPLACED/.test(kt));
ok('without the permissions nothing is locked (no pretending)', /if \(!FitsmenFocusLockModule\.hasUsageAccess\(c\) \|\| !FitsmenFocusLockModule\.canOverlay\(c\)\) return/.test(kt));
ok('no early unlock at bedtime: a running bedtime lock is never shortened, and release refuses it', /if \(LockState\.endsAt\(c\) >= end\) \{ ensureRunning\(c\); return \}/.test(kt) && /if \(LockState\.isBedtime\(ctx\)\) return false/.test(src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/FocusLockService.kt')) && !/releasedUntil/.test(kt));
const block = src('modules/fitsmen-focus-lock/android/src/main/java/expo/modules/fitsmenfocuslock/BlockActivity.kt');
ok('the lock screen says get some sleep, and why', /Get some sleep/.test(block) && /Sleep is when your muscles recover/.test(block) && !/Emergency unlock/.test(block) && /endEarly\.visibility = View\.GONE/.test(block));
const manifest = src('modules/fitsmen-focus-lock/android/src/main/AndroidManifest.xml');
ok('the restart receiver is registered and not exported', /BedtimeReceiver" android:exported="false"/.test(manifest) && /RECEIVE_BOOT_COMPLETED/.test(manifest));

// Always-locked apps
const apps: any[] = [{ id: 'instagram', name: 'Instagram', on: false, pkg: 'com.instagram.android' }, { id: 'tiktok', name: 'TikTok', on: true, pkg: 'com.zhiliaoapp.musically' },
  { id: 'snapchat', name: 'Snapchat', on: false, pkg: 'com.snapchat.android' }, { id: 'i-com.reddit.frontpage', name: 'Reddit', on: true, pkg: 'com.reddit.frontpage' }];
const list = lockList(apps);
ok('Instagram, TikTok and YouTube are always locked, even if switched off', ['com.instagram.android', 'com.zhiliaoapp.musically', 'com.ss.android.ugc.trill', 'com.google.android.youtube'].every((p) => list.includes(p)));
ok('other apps lock only when picked', list.includes('com.reddit.frontpage') && !list.includes('com.snapchat.android'));
ok('the always-locked apps cannot be switched off', toggleApp(apps, 'instagram')[0].on === false && toggleApp(apps, 'tiktok')[1].on === true && isAlwaysLocked({ id: 'x', pkg: 'com.google.android.youtube' }));
ok('other apps can be switched on and off', toggleApp(apps, 'snapchat')[2].on === true && toggleApp(apps, 'i-com.reddit.frontpage')[3].on === false);
ok('names shown: the three first, then picked ones', lockedNames(apps).join(', ') === 'Instagram, TikTok, YouTube, Reddit');
ok('setup asks which apps lock, after the bedtime', STEPS.findIndex((s) => s.id === 'apps') === STEPS.findIndex((s) => s.id === 'wake') + 1 && !STEPS.find((s) => s.id === 'apps')!.skip);
ok('the phone gets the full list, always-locked included', /lockList\(data\.focus\.apps\)/.test(app));

// Typing a time
const bed = (t: string) => { const r = parseClock(t, 21 * 60, 24 * 60); return r === null ? null : clock(r); };
const wake = (t: string) => { const r = parseClock(t, 6 * 60, 9 * 60); return r === null ? null : clock(r); };
ok('bedtime can be typed many ways', ['11:15pm', '11.15 pm', '2315', '23:15', '11:15'].every((t) => bed(t) === '11:15 pm') && bed('11pm') === '11:00 pm' && bed('11') === '11:00 pm');
ok('midnight typed as 12am, 12, 0000 or midnight', ['12am', '12', '0000', 'midnight'].every((t) => bed(t) === '12:00 am'));
ok('wake-up can be typed without am', wake('7') === '7:00 am' && wake('630') === '6:30 am' && wake('6:45am') === '6:45 am');
ok('typed times outside the limits are refused', bed('1am') === null && bed('8pm') === null && wake('5am') === null && wake('10am') === null && wake('7pm') === null);
ok('nonsense is refused', bed('abc') === null && bed('11:75pm') === null && bed('25') === null && bed('') === null);
ok('a typed time like 11:15 pm is still a valid bedtime', validBedtime({ bed: 23 * 60 + 15, wake: 6 * 60 + 45 }));
const picker = src('src/components/BedtimePicker.tsx');
ok('tapping the time lets you type it, and wrong input says what to type', /Tap the time to type it/.test(picker) && /Type a time between/.test(picker) && /<TextInput/.test(picker));
ok('− and + work from a typed time and stop at the limits', /Math\.min\(max, Math\.floor\(value \/ 30\) \* 30 \+ 30\)/.test(picker) && /Math\.max\(min, Math\.ceil\(value \/ 30\) \* 30 - 30\)/.test(picker));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
