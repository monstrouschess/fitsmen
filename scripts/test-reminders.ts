import { weeklySpecs, syncWorkoutReminders, signature, reduce, initialFlow, remainingMs, pickMessage, MESSAGES, type NotifyApi, type FlowState, type Action, type DayInfo } from '../src/lib/reminderFlow';
import { syncReminders } from '../src/lib/plan';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };

// Fake notification system that behaves like the real one: ids are unique keys.
function fake(perm: 'granted' | 'denied' | 'undetermined', grantOnAsk = true) {
  const db = new Map<string, any>(); const log = { asked: 0 };
  const api: NotifyApi = {
    permission: async () => perm, request: async () => { log.asked++; perm = grantOnAsk ? 'granted' : 'denied'; return grantOnAsk; },
    cancel: async (id) => { db.delete(id); }, scheduleWeekly: async (s) => { db.set(s.id, s); }, scheduleOnce: async (s) => { db.set(s.id, s); },
  };
  return { api, db, log };
}
const days = (times: (string | null)[]): DayInfo[] => times.map((t, i) => ({ dayIndex: i, time: t, title: i % 2 ? 'Legs' : 'Upper body' }));
const week = ['17:00', '18:00', '16:30', null, '17:30', '10:00', null];

(async () => {
  // Scheduling
  const specs = weeklySpecs(days(week));
  ok('one reminder per workout day, none for rest days (Thu, Sun)', specs.length === 5 && !specs.some((s) => s.data.dayIndex === 3 || s.data.dayIndex === 6));
  ok('each day uses its own time (Mon 17:00, Tue 18:00, Wed 16:30, Fri 17:30, Sat 10:00)', [[0, 17, 0], [1, 18, 0], [2, 16, 30], [4, 17, 30], [5, 10, 0]].every(([d, h, m]) => specs.some((s) => s.data.dayIndex === d && s.hour === h && s.minute === m)));
  ok('weekday mapping: Monday=2 ... Saturday=7, Sunday=1', specs.find((s) => s.data.dayIndex === 0)!.weekday === 2 && specs.find((s) => s.data.dayIndex === 5)!.weekday === 7 && weeklySpecs(days(['1:00', null, null, null, null, null, '09:00']).map((d) => ({ ...d, time: d.time === '1:00' ? null : d.time })))[0].weekday === 1);
  ok('notification text names the workout and the time', specs[0].body.includes('Upper body at 5:00 PM'));
  let f = fake('granted'); let r = await syncWorkoutReminders(f.api, days(week), true);
  ok('granted: 5 weekly reminders scheduled', r.status === 'ok' && r.scheduled === 5 && f.db.size === 5);
  r = await syncWorkoutReminders(f.api, days(week), true); await syncWorkoutReminders(f.api, days(week), true);
  ok('repeated syncs never duplicate (still 5)', f.db.size === 5);
  r = await syncWorkoutReminders(f.api, days(['17:00', '19:15', '16:30', null, '17:30', '10:00', null]), true);
  ok('editing a time replaces only that reminder', f.db.size === 5 && f.db.get('workout-1').hour === 19 && f.db.get('workout-1').minute === 15 && f.db.get('workout-0').hour === 17);
  r = await syncWorkoutReminders(f.api, days(['17:00', '19:15', '16:30', '18:00', '17:30', '10:00', null]), true);
  ok('turning a rest day into a workout day adds one', f.db.size === 6 && f.db.has('workout-3'));
  r = await syncWorkoutReminders(f.api, days(['17:00', null, null, null, null, null, null]), true);
  ok('days turned into rest days lose their reminders', f.db.size === 1 && f.db.has('workout-0'));
  // Real schedule helper from the app: 5 days with rest Sat/Sun
  const sched = syncReminders(5, [5, 6], [null, null, null, null, null, null, null]);
  ok('app schedule helper: workout days default to a time, rest days null', sched.slice(0, 5).every(Boolean) && sched[5] === null && sched[6] === null);

  // Permissions
  f = fake('denied'); f.db.set('workout-0', { stale: true }); r = await syncWorkoutReminders(f.api, days(week), true);
  ok('permission denied: nothing scheduled, old reminders removed, status reported', r.status === 'denied' && f.db.size === 0 && f.log.asked === 0);
  f = fake('undetermined'); r = await syncWorkoutReminders(f.api, days(week), false);
  ok('undetermined + ask=false: no prompt, nothing scheduled', r.status === 'not_asked' && f.log.asked === 0 && f.db.size === 0);
  f = fake('undetermined', true); r = await syncWorkoutReminders(f.api, days(week), true);
  ok('undetermined + ask=true: prompts once then schedules', f.log.asked === 1 && r.scheduled === 5);
  f = fake('undetermined', false); r = await syncWorkoutReminders(f.api, days(week), true);
  ok('user refuses prompt: nothing scheduled', r.status === 'denied' && f.db.size === 0);

  // Time zone / change detection
  const s1 = signature(days(week), 'Australia/Adelaide');
  ok('same data + zone: no resync needed', s1 === signature(days(week), 'Australia/Adelaide'));
  ok('time zone change triggers resync', s1 !== signature(days(week), 'Europe/London'));
  ok('edited time triggers resync', s1 !== signature(days(['17:05', ...week.slice(1)]), 'Australia/Adelaide'));
  ok('reminder messages rotate by day', new Set([0, 1, 2, 3, 4].map((d) => pickMessage(Date.UTC(2026, 0, 5), d))).size === MESSAGES.length);

  // Flow: reminder -> actions
  const go = (s: FlowState, ...as: Action[]) => { const fx: string[] = []; for (const a of as) { const x = reduce(s, a); s = x.state; fx.push(...x.effects); } return { s, fx }; };
  const T = 1_000_000;
  let x = go(initialFlow, { t: 'open', dayIndex: 0 });
  ok('open shows the reminder, no effects', x.s.overlay!.screen === 'reminder' && x.fx.length === 0);
  let st = go(x.s, { t: 'start' });
  ok('Start Workout: closes overlay, requests Train, NO lock/snooze effects', st.s.overlay === null && st.s.startRequested && st.fx.length === 0 && st.s.snooze === null);
  ok('consumeStart clears the request', go(st.s, { t: 'consumeStart' }).s.startRequested === false);
  ok('preview + Start does not start a workout', !go(go(initialFlow, { t: 'open', dayIndex: 0, preview: true }).s, { t: 'start' }).s.startRequested);

  // Confirmation + cancel
  let c = go(x.s, { t: 'askSnooze', minutes: 5 });
  ok('Snooze 5 opens confirmation; no snooze, no lock effects yet', c.s.overlay!.screen === 'confirm' && c.s.overlay!.minutes === 5 && c.s.snooze === null && c.fx.length === 0);
  let cx = go(c.s, { t: 'cancelConfirm' });
  ok('Cancel returns to reminder with no restrictions', cx.s.overlay!.screen === 'reminder' && cx.s.snooze === null && cx.fx.length === 0);
  ok('Snooze 10 opens the same confirmation', go(x.s, { t: 'askSnooze', minutes: 10 }).s.overlay!.minutes === 10);
  ok('cannot confirm without going through confirmation', go(x.s, { t: 'confirm', now: T, lockWanted: true, lockAvailable: true }).s.snooze === null);

  // 5 / 10 minute snooze, lock handling
  const five = go(c.s, { t: 'confirm', now: T, lockWanted: false, lockAvailable: false });
  ok('5-minute snooze ends exactly 300 s later, lock off, return notification scheduled, no lock activation', five.s.snooze!.endsAt === T + 300000 && five.s.snooze!.lock === 'off' && five.fx.includes('schedule_return') && !five.fx.includes('activate_lock'));
  const ten = go(go(x.s, { t: 'askSnooze', minutes: 10 }).s, { t: 'confirm', now: T, lockWanted: true, lockAvailable: true });
  ok('10-minute snooze ends 600 s later and activates the lock when wanted and available', ten.s.snooze!.endsAt === T + 600000 && ten.fx.includes('activate_lock') && ten.s.snooze!.lock === 'pending');
  const unav = go(c.s, { t: 'confirm', now: T, lockWanted: true, lockAvailable: false });
  ok('lock wanted but unavailable: snooze runs, lock marked "unavailable", never "active"', unav.s.snooze!.lock === 'unavailable' && !unav.fx.includes('activate_lock'));
  ok('lock result updates state (active / failed)', go(ten.s, { t: 'lockResult', ok: true }).s.snooze!.lock === 'active' && go(ten.s, { t: 'lockResult', ok: false }).s.snooze!.lock === 'failed');
  ok('late lock activation after the snooze ended is released', go(initialFlow, { t: 'lockResult', ok: true }).fx.includes('release_lock'));

  // Duplicate prevention
  const dbl = go(c.s, { t: 'confirm', now: T, lockWanted: true, lockAvailable: true }, { t: 'confirm', now: T + 5, lockWanted: true, lockAvailable: true }, { t: 'confirm', now: T + 9, lockWanted: true, lockAvailable: true });
  ok('rapid repeated Confirm taps create ONE snooze and ONE set of effects', dbl.s.snooze!.startedAt === T && dbl.fx.filter((e) => e === 'schedule_return').length === 1 && dbl.fx.filter((e) => e === 'activate_lock').length === 1);
  ok('cannot start a second snooze while one is running', go(five.s, { t: 'askSnooze', minutes: 10 }).s.snooze!.minutes === 5);

  // Timer end, early release, emergency control
  ok('countdown: remaining time computed from wall clock', remainingMs(five.s.snooze!, T + 100000) === 200000 && remainingMs(five.s.snooze!, T + 999999) === 0);
  ok('too early: expire does nothing', go(ten.s, { t: 'expire', now: T + 599999 }).s.snooze !== null);
  const ended = go(ten.s, { t: 'expire', now: T + 600000 });
  ok('snooze end restores reminder and releases lock', ended.s.snooze === null && ended.s.overlay!.screen === 'reminder' && ended.fx.includes('release_lock') && ended.fx.includes('cancel_return'));
  const early = go(ten.s, { t: 'endSnooze' });
  ok('a snooze cannot be ended early (owner: no emergency override)', early.s.snooze !== null && !early.fx.includes('release_lock'));
  const cancelled = go(ten.s, { t: 'cancelAll' });
  ok('cancel does nothing while a snooze runs; the apps stay locked', cancelled.s.snooze !== null && !cancelled.fx.includes('release_lock'));
  ok('starting a workout mid-snooze starts it but keeps the apps locked until the snooze time is up', (() => { const r = go(ten.s, { t: 'start' }); return r.s.startRequested && r.s.snooze === null && !r.fx.includes('release_lock') && r.fx.includes('cancel_return'); })());
  ok('a new workout notification during a snooze waits; the lock is not released', (() => { const r = go(ten.s, { t: 'open', dayIndex: 2 }); return r.s.snooze !== null && !r.fx.includes('release_lock'); })());

  // Restart recovery (state is JSON-persisted)
  const saved = JSON.parse(JSON.stringify(ten.s.snooze));
  const mid = go(initialFlow, { t: 'recover', now: T + 120000, snooze: saved });
  ok('restart mid-snooze: countdown resumes with correct time left', mid.s.overlay!.screen === 'snoozing' && remainingMs(mid.s.snooze!, T + 120000) === 480000 && mid.fx.length === 0);
  const late = go(initialFlow, { t: 'recover', now: T + 900000, snooze: saved });
  ok('restart after snooze ended: reminder shown again and lock released', late.s.overlay!.screen === 'reminder' && late.s.snooze === null && late.fx.includes('release_lock'));
  ok('restart with no saved snooze: nothing happens', go(initialFlow, { t: 'recover', now: T, snooze: null }).s.overlay === null);
  ok('dismiss only works from the reminder screen', go(c.s, { t: 'dismiss' }).s.overlay!.screen === 'confirm' && go(x.s, { t: 'dismiss' }).s.overlay === null);

  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
