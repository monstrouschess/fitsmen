package expo.modules.fitsmenfocuslock

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.Calendar

/**
 * Bedtime lock: every night at the user's bedtime the chosen apps are locked until their wake-up time.
 * Limits (also enforced in JS): bedtime between 21:00 and 00:00, wake-up between 06:00 and 09:00.
 * An alarm starts the lock even when FITSMEN is closed; it is set again after a reboot or an app update.
 * There is no early release: a warning comes 30 minutes before, and the apps open at the wake-up time. Calls always work.
 */
object Bedtime {
  private const val PREFS = "fitsmen_bedtime"
  const val ACTION_BEDTIME = "com.fitsmen.focuslock.BEDTIME"
  const val BED_MIN = 21 * 60
  const val BED_MAX = 24 * 60          // 24:00 = midnight
  const val WAKE_MIN = 6 * 60
  const val WAKE_MAX = 9 * 60

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)
  fun bed(c: Context) = prefs(c).getInt("bed", 22 * 60 + 30)
  fun wake(c: Context) = prefs(c).getInt("wake", 7 * 60)
  /** Friday and Saturday nights can have their own times (same limits). */
  fun weekendBed(c: Context) = prefs(c).getInt("weekendBed", bed(c))
  fun weekendWake(c: Context) = prefs(c).getInt("weekendWake", wake(c))
  fun packages(c: Context): List<String> = (prefs(c).getStringSet("packages", emptySet()) ?: emptySet()).toList()
  fun valid(bed: Int, wake: Int) = bed in BED_MIN..BED_MAX && wake in WAKE_MIN..WAKE_MAX

  fun save(c: Context, enabled: Boolean, bed: Int, wake: Int, packages: List<String>, weekendBed: Int = bed, weekendWake: Int = wake): Boolean {
    if (!valid(bed, wake) || !valid(weekendBed, weekendWake)) return false
    prefs(c).edit().putBoolean("enabled", enabled).putInt("bed", bed).putInt("wake", wake).putInt("weekendBed", weekendBed).putInt("weekendWake", weekendWake).putStringSet("packages", packages.toSet()).apply()
    return true
  }

  /** Start of the window that began on the day of `dayStart` (midnight), in ms. A bedtime of 24:00 is the next midnight. */
  private fun at(dayStart: Long, minutes: Int) = dayStart + minutes * 60_000L
  private fun midnight(now: Long, addDays: Int): Long = Calendar.getInstance().apply {
    timeInMillis = now; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0); add(Calendar.DAY_OF_YEAR, addDays)
  }.timeInMillis

  /** Friday and Saturday nights use the weekend times. `dayStart` is the midnight that starts the evening's day. */
  private fun isWeekendNight(dayStart: Long): Boolean {
    val dow = Calendar.getInstance().apply { timeInMillis = dayStart }.get(Calendar.DAY_OF_WEEK)
    return dow == Calendar.FRIDAY || dow == Calendar.SATURDAY
  }
  private fun bedFor(c: Context, dayStart: Long) = if (isWeekendNight(dayStart)) weekendBed(c) else bed(c)
  private fun wakeFor(c: Context, dayStart: Long) = if (isWeekendNight(dayStart)) weekendWake(c) else wake(c)
  /** If `now` is inside a bedtime window, its end time; otherwise 0. */
  fun windowEnd(c: Context, now: Long): Long {
    for (d in listOf(-1, 0)) {
      val day = midnight(now, d)
      val start = at(day, bedFor(c, day)); val end = at(midnight(now, d + 1), wakeFor(c, day))
      if (now in start until end) return end
    }
    return 0L
  }
  /** The next bedtime after `now`. */
  fun nextStart(c: Context, now: Long): Long {
    for (d in 0..2) { val day = midnight(now, d); val s = at(day, bedFor(c, day)); if (s > now) return s }
    val day = midnight(now, 1); return at(day, bedFor(c, day))
  }

  /** Locks now if we are inside tonight's window, then sets the alarm for the next bedtime. */
  fun apply(c: Context) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = PendingIntent.getBroadcast(c, 7, Intent(c, BedtimeReceiver::class.java).setAction(ACTION_BEDTIME),
      PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0))
    am.cancel(pi)
    if (!enabled(c)) return
    val now = System.currentTimeMillis()
    SleepMode.schedulePrompt(c)
    startIfInWindow(c, now)
    // Inside tonight's window the alarm checks again every 15 minutes, so a lock that Android killed comes back.
    val inWindow = windowEnd(c, now)
    val next = if (inWindow > now) minOf(now + 15 * 60_000L, inWindow + 1_000L) else nextStart(c, now)
    Alarms.set(c, next, pi)
  }

  /**
   * Starts tonight's lock if we are inside the window. A running bedtime lock is never shortened or ended here:
   * changing the times or the apps during the night takes effect from the next night.
   */
  fun startIfInWindow(c: Context, now: Long) {
    val end = windowEnd(c, now)
    val pkgs = packages(c).filter { !NeverBlock.contains(c, it) }
    if (LockState.isBedtime(c)) {
      if (LockState.endsAt(c) >= end) { ensureRunning(c); return }
    }
    if (end <= now || pkgs.isEmpty()) return
    if (!FitsmenFocusLockModule.hasUsageAccess(c) || !FitsmenFocusLockModule.canOverlay(c)) return
    val keep = if (LockState.isActive(c)) LockState.packages(c) else emptySet()   // a running focus lock's apps stay locked too
    try { FocusLockService.start(c, (pkgs + keep).distinct(), maxOf(end, if (LockState.isActive(c)) LockState.endsAt(c) else 0L), "bedtime") } catch (_: Exception) { /* Android refused to start it; nothing is locked */ }
  }

  /** The lock is saved but its service may have been killed: start it again (it reads the saved lock). */
  private fun ensureRunning(c: Context) {
    try { FocusLockService.start(c, LockState.packages(c).toList(), LockState.endsAt(c), "bedtime") } catch (_: Exception) { }
  }
}

/** Fires at bedtime, and after a reboot or app update to set the alarm again. */
class BedtimeReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, intent: Intent) {
    when (intent.action) {
      Bedtime.ACTION_BEDTIME, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Bedtime.apply(c)
    }
  }
}
