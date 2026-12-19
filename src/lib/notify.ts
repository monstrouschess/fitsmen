import { Platform } from 'react-native';
import * as N from 'expo-notifications';
import { DAYS } from './plan';
import { DayInfo, NotifyApi, signature, syncWorkoutReminders } from './reminderFlow';
import type { Data } from '../store';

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

/** Reschedules all workout reminders from saved data. ask=true may show the system permission prompt. */
export async function scheduleFromData(d: Data, ask: boolean): Promise<string> {
  try {
    const r = await syncWorkoutReminders(expoApi, dayInfos(d), ask);
    if (r.status === 'denied') return 'Notifications are turned off for FITSMEN, so no reminders were scheduled. Turn them on in your phone settings.';
    if (r.status === 'not_asked') return 'Reminders are not scheduled yet because notification permission has not been given.';
    return `Scheduled ${r.scheduled} weekly reminder${r.scheduled === 1 ? '' : 's'}. Rest days get none.`;
  } catch { return 'Reminders could not be scheduled on this device.'; }
}
