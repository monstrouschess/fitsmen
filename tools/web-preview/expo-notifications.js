// Web design-preview stub for expo-notifications. Never used on Android.
// The real module has no browser implementation, so reminders are inert here.
const noop = () => {};
const sub = { remove: noop };
module.exports = {
  setNotificationHandler: noop,
  addNotificationReceivedListener: () => sub,
  addNotificationResponseReceivedListener: () => sub,
  useLastNotificationResponse: () => null,
  getLastNotificationResponseAsync: async () => null,
  getPermissionsAsync: async () => ({ granted: false, status: 'undetermined', canAskAgain: true }),
  requestPermissionsAsync: async () => ({ granted: false, status: 'denied', canAskAgain: false }),
  scheduleNotificationAsync: async () => 'web-preview',
  cancelAllScheduledNotificationsAsync: async () => {},
  cancelScheduledNotificationAsync: async () => {},
  getAllScheduledNotificationsAsync: async () => [],
  setNotificationChannelAsync: async () => null,
  dismissNotificationAsync: async () => {},
  dismissAllNotificationsAsync: async () => {},
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
  SchedulableTriggerInputTypes: { DAILY: 'daily', WEEKLY: 'weekly', DATE: 'date', TIME_INTERVAL: 'timeInterval' },
};
