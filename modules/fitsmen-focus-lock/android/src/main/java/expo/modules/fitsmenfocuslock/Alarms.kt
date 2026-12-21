package expo.modules.fitsmenfocuslock

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build

/**
 * One place for every FITSMEN alarm (bedtime lock, "Going to sleep?", morning card, workout time).
 * Exact when Android allows it (USE_EXACT_ALARM is granted automatically on Android 13+). Otherwise
 * setAndAllowWhileIdle, which still fires while the phone sleeps (Doze), just a few minutes late at most,
 * instead of setWindow, which Doze can hold back for a long time.
 */
object Alarms {
  fun exactAllowed(c: Context): Boolean {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
  }

  fun set(c: Context, at: Long, pi: PendingIntent) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    try {
      if (exactAllowed(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    } catch (_: SecurityException) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) }
  }
}
