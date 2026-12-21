import { Platform } from 'react-native';
import * as N from 'expo-notifications';
import { DAYS } from './plan';
import { DayInfo, NotifyApi, signature, syncWorkoutReminders } from './reminderFlow';
import type { Data } from '../store';
import { windDownTimes, clock } from './lockLogic';
import { sleepModeAvailable } from './focusLock';

const channelId = 'reminders';
const ensureChannel = async () => { if (Platform.OS === 'android') await N.setNotificationChannelAsync(channelId, { name: 'Workout reminders', importance: N.AndroidImportance.HIGH }); };

export const expoApi: NotifyApi = {
  async permission() { const p = await N.getPermissionsAsync(); return p.granted ? 'granted' : p.status === N.PermissionStatus.UNDETERMINED ? 'undetermined' : 'denied'; },
  async request() { return (await N.requestPermissionsAsync()).granted; },
  async cancel(id) { await N.cancelScheduledNotificationAsync(id); },
  async scheduleWeekly(s) {
    await ensureChannel();
    await N.scheduleNotificationAsync({ identifier: s.id, content: { title: s.title, body: s.body, data: s.data }, trigger: { type: N.SchedulableTriggerInputTypes.WEEKLY, weekday: s.weekday, hour: s.hour, minute: s.minute, channelId } });
  },
  async scheduleOnce(s) {
    await ensureChannel();
    await N.scheduleNotificationAsync({ identifier: s.id, content: { title: s.title, body: s.body, data: s.data }, trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: new Date(s.at), channelId } });
  },
};

export const dayInfos = (d: Data): DayInfo[] => DAYS.map((_, i) => {
  const plan = d.programme?.days[i];
  return { dayIndex: i, time: d.programme && !plan ? null : d.reminders[i], title: plan?.title ?? 'Your workout' };
});
export const currentSignature = (d: Data) => signature(dayInfos(d), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** "Lock in 30 min": one weekly notification per night, 30 minutes before the bedtime lock. Never asks for permission. */
export async function scheduleWindDown(b: { bed: number; weekendBed?: number }): Promise<void> {
  try {
    if (!(await N.getPermissionsAsync()).granted) return;
    if (Platform.OS === 'android') await N.setNotificationChannelAsync('bedtime', { name: 'Bedtime', importance: N.AndroidImportance.DEFAULT });
    for (let w = 1; w <= 7; w++) await N.cancelScheduledNotificationAsync(`winddown-${w}`).catch(() => undefined);
    for (const t of windDownTimes(b)) await N.scheduleNotificationAsync({ identifier: `winddown-${t.weekday}`, content: { title: 'Lock in 30 minutes', body: `Your apps lock at ${clock(t.bed)}. Wrap it up and get some sleep.`, data: { type: 'winddown' } },
      trigger: { type: N.SchedulableTriggerInputTypes.WEEKLY, weekday: t.weekday, hour: t.hour, minute: t.minute, channelId: 'bedtime' } as any });
  } catch { /* notifications unavailable: no warning, the lock still works */ }
}

export async function cancelWindDown(): Promise<void> { for (let w = 1; w <= 7; w++) await N.cancelScheduledNotificationAsync(`winddown-${w}`).catch(() => undefined); }

/** Reschedules all workout reminders from saved data. ask=true may show the system permission prompt. */
export async function scheduleFromData(d: Data, ask: boolean): Promise<string> {
  try {
    // On Android builds with the FITSMEN module, the workout card (Start / In 15 min / Not today) comes from the module's own
    // alarm, so the plain reminder is not scheduled as well (no double reminders). Permission is still asked here.
    const nativeCard = sleepModeAvailable();
    const days = dayInfos(d);
    const r = await syncWorkoutReminders(expoApi, nativeCard ? [] : days, ask);
    const count = nativeCard ? days.filter((x) => x.time).length : r.scheduled;
    if (r.status === 'denied') return 'Notifications are turned off for FITSMEN, so no reminders were scheduled. Turn them on in your phone settings.';
    if (r.status === 'not_asked') return 'Reminders are not scheduled yet because notification permission has not been given.';
    return `Scheduled ${count} weekly reminder${count === 1 ? '' : 's'}. Rest days get none.`;
  } catch { return 'Reminders could not be scheduled on this device.'; }
}
