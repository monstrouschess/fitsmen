package expo.modules.fitsmenfocuslock

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

/**
 * Sleep mode. 30 minutes before bedtime a notification asks "Going to sleep?" with a Sleeping now button.
 * Sleeping now: the chosen apps lock straight away (until the wake-up time) and sleep tracking starts, counting
 * 20 minutes to fall asleep. The prompt is replaced by a quiet "Awake yet?" notification with an I'm awake button,
 * which pops up properly at the wake-up time. I'm awake records the sleep; the apps unlock only once the wake-up
 * time has passed. Records stay on this phone.
 */
object SleepMode {
  const val ACTION_PROMPT = "com.fitsmen.sleep.PROMPT"
  const val ACTION_SLEEP_NOW = "com.fitsmen.sleep.NOW"
  const val ACTION_AWAKE = "com.fitsmen.sleep.AWAKE"
  const val ACTION_MORNING = "com.fitsmen.sleep.MORNING"
  const val ACTION_PROMPT_LATER = "com.fitsmen.sleep.PROMPT_LATER"
  const val ACTION_PROMPT_AGAIN = "com.fitsmen.sleep.PROMPT_AGAIN"
  const val FALL_ASLEEP_MS = 20 * 60_000L
  private const val CH_NIGHT = "fitsmen_sleep"
  private const val CH_MORNING = "fitsmen_morning"
  private const val CH_MORNING_QUIET = "fitsmen_morning_card"   // sound but no Android pop-up: FITSMEN shows its own
  private const val ID_PROMPT = 5101
  private const val ID_AWAKE = 5102
  private const val ID_SUMMARY = 5103
  private const val ID_MORNING = 5104   // a new notification (not an update), so it pops up
  private const val PREFS = "fitsmen_sleep"
  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  private val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
  private fun time(ms: Long) = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(ms))

  private fun pending(c: Context, action: String, code: Int) =
    PendingIntent.getBroadcast(c, code, Intent(c, SleepReceiver::class.java).setAction(action), flags)

  private fun channels(c: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.createNotificationChannel(NotificationChannel(CH_NIGHT, "Bedtime", NotificationManager.IMPORTANCE_DEFAULT))
    nm.createNotificationChannel(NotificationChannel(CH_MORNING, "Good morning", NotificationManager.IMPORTANCE_HIGH))
    nm.createNotificationChannel(NotificationChannel(CH_MORNING_QUIET, "Good morning (FITSMEN pop-up)", NotificationManager.IMPORTANCE_DEFAULT))
  }
  private fun builder(c: Context, ch: String) = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(c, ch) else @Suppress("DEPRECATION") Notification.Builder(c))
    .setColor(Color.parseColor("#5B3DF5"))
    .setContentIntent(c.packageManager.getLaunchIntentForPackage(c.packageName)?.let { PendingIntent.getActivity(c, 9, it, flags) })
  private fun action(c: Context, label: String, act: String, code: Int) = Notification.Action.Builder(null, label, pending(c, act, code)).build()
  /** FITSMEN's own "F" status-bar icon (the one Expo notifications use), with a system icon as a fallback. */
  fun icon(c: Context, fallback: Int): Int = c.resources.getIdentifier("notification_icon", "drawable", c.packageName).takeIf { it != 0 } ?: fallback
  private fun openApp(c: Context, code: Int) = c.packageManager.getLaunchIntentForPackage(c.packageName)?.let { PendingIntent.getActivity(c, code, it, flags) }
  private fun nm(c: Context) = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** Sets tonight's "Going to sleep?" alarm (30 minutes before the next bedtime). Called whenever the bedtime is saved. */
  fun schedulePrompt(c: Context) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = pending(c, ACTION_PROMPT, 21)
    am.cancel(pi)
    if (!Bedtime.enabled(c)) return
    val now = System.currentTimeMillis()
    var at = Bedtime.nextStart(c, now) - 30 * 60_000L
    if (at <= now) at = Bedtime.nextStart(c, now + 60 * 60_000L) - 30 * 60_000L
    setAlarm(c, at, pi)
  }
  private fun setAlarm(c: Context, at: Long, pi: PendingIntent) = Alarms.set(c, at, pi)

  /** The prompt only makes sense in the 90 minutes before bedtime. A late alarm (clock change, phone asleep) is dropped. */
  fun promptTime(c: Context, now: Long) = Bedtime.nextStart(c, now) - now in 0L..90 * 60_000L

  /** "Going to sleep?" card: a live countdown to bedtime, Sleeping now and In 15 min. Goes away by itself at wake-up if never tapped. */
  fun showPrompt(c: Context) {
    channels(c)
    val now = System.currentTimeMillis()
    val inWindow = Bedtime.windowEnd(c, now) > now
    val bed = if (inWindow) now else Bedtime.nextStart(c, now)
    val gone = if (inWindow) Bedtime.windowEnd(c, now) else Bedtime.windowEnd(c, bed + 60_000L)
    val card = FsNotif.Card(
      FsNotif.Theme.NIGHT, "🌙", if (inWindow) "BEDTIME" else "APPS LOCK IN", "Going to sleep soon?",
      if (inWindow) "Apps locked until ${time(gone)}. Tap Sleeping now in bed and FITSMEN tracks your sleep."
      else "Apps lock at ${time(bed)}. In bed already? Tap Sleeping now: they lock now and FITSMEN tracks your sleep.",
      line = if (inWindow) "Tap to track your sleep" else "Apps lock at ${time(bed)}",
      clock = if (inWindow) null else FsNotif.Clock(untilMs = bed),
      buttons = listOf(FsNotif.Button("Sleeping now", pending(c, ACTION_SLEEP_NOW, 22)), FsNotif.Button("In 15 min", pending(c, ACTION_PROMPT_LATER, 25))),
    )
    val n = FsNotif.apply(builder(c, CH_NIGHT).setSmallIcon(icon(c, android.R.drawable.ic_lock_idle_lock)), c.packageName, card)
      .apply { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && gone > now) setTimeoutAfter(gone - now) }
      .setAutoCancel(true).build()
    try { nm(c).notify(ID_PROMPT, n) } catch (_: SecurityException) { /* notifications are off */ }
    FsBanner.show(c, card)   // borderless pop-up when FITSMEN may draw over other apps
    schedulePrompt(c)   // and tomorrow's
  }

  /** In 15 min: the prompt goes and comes back once, 15 minutes later (if you have not gone to sleep by then). */
  fun promptLater(c: Context) {
    nm(c).cancel(ID_PROMPT)
    setAlarm(c, System.currentTimeMillis() + 15 * 60_000L, pending(c, ACTION_PROMPT_AGAIN, 26))
  }
  fun promptAgainTime(c: Context, now: Long) = promptTime(c, now) || Bedtime.windowEnd(c, now) > now

  /** The wake-up time that ends tonight's lock: the current window's end, or the end of the next one. */
  fun nightEnd(c: Context, now: Long): Long {
    val inWindow = Bedtime.windowEnd(c, now)
    return if (inWindow > now) inWindow else Bedtime.windowEnd(c, Bedtime.nextStart(c, now) + 60_000L)
  }

  /** Sleeping now: lock straight away until the wake-up time, start tracking, swap the prompt for "Awake yet?". */
  fun sleepNow(c: Context): Long {
    val now = System.currentTimeMillis()
    val end = nightEnd(c, now)
    prefs(c).edit().putLong("sleepStart", now).putLong("lockEnd", end).apply()
    val pkgs = Bedtime.packages(c).filter { !NeverBlock.contains(c, it) }
    if (pkgs.isNotEmpty() && FitsmenFocusLockModule.hasUsageAccess(c) && FitsmenFocusLockModule.canOverlay(c) && end > now) {
      try { FocusLockService.start(c, pkgs, end, "bedtime") } catch (_: Exception) { }
    }
    nm(c).cancel(ID_PROMPT)
    showAwake(c, end, loud = false)
    setAlarm(c, end, pending(c, ACTION_MORNING, 23))
    return end
  }

  /** Overnight: a quiet "Sleep well" card with a live countdown to unlock. At the wake-up time: a sunrise "Awake yet?" card that pops up. */
  fun showAwake(c: Context, end: Long, loud: Boolean) {
    channels(c)
    val asleep = prefs(c).getLong("sleepStart", System.currentTimeMillis()) + FALL_ASLEEP_MS
    val awakeBtn = FsNotif.Button("I'm awake", pending(c, ACTION_AWAKE, 24))
    val card = if (loud) FsNotif.Card(
      FsNotif.Theme.MORNING, "☀️", "ASLEEP FOR", "Good morning",
      "Awake yet? Tap I'm awake to save your sleep and unlock your apps.", line = "Awake yet? Save your sleep",
      clock = FsNotif.Clock(sinceMs = asleep), buttons = listOf(awakeBtn),   // one button: if they can tap it, they're awake
    ) else FsNotif.Card(
      FsNotif.Theme.NIGHT, "😴", "APPS UNLOCK IN", "Sleep well",
      "Apps locked until ${time(end)}. Asleep from about ${time(asleep)}, counting 20 minutes to fall asleep.",
      line = "Apps locked until ${time(end)}", clock = FsNotif.Clock(untilMs = end), buttons = listOf(awakeBtn),
    )
    if (loud) nm(c).cancel(ID_AWAKE) else nm(c).cancel(ID_MORNING)
    val banner = loud && FsBanner.available(c)
    val b = FsNotif.apply(builder(c, if (banner) CH_MORNING_QUIET else if (loud) CH_MORNING else CH_NIGHT).setSmallIcon(icon(c, android.R.drawable.ic_lock_idle_alarm)), c.packageName, card)
      .setOngoing(!loud).setAutoCancel(loud)
    if (!loud) b.setOnlyAlertOnce(true)
    try { nm(c).notify(if (loud) ID_MORNING else ID_AWAKE, b.build()) } catch (_: SecurityException) { }
    if (banner) FsBanner.show(c, card, stayMs = 60_000L)
  }

  /** I'm awake: save the night. Apps unlock only if the wake-up time has passed. */
  fun awake(c: Context): JSONObject? {
    val p = prefs(c); val start = p.getLong("sleepStart", 0L); val end = p.getLong("lockEnd", 0L)
    val now = System.currentTimeMillis()
    nm(c).cancel(ID_AWAKE); nm(c).cancel(ID_MORNING)
    if (start == 0L) return null
    val asleep = start + FALL_ASLEEP_MS
    val minutes = ((now - asleep) / 60_000L).coerceAtLeast(0L)
    val rec = JSONObject().put("start", start).put("asleep", asleep).put("wake", now).put("minutes", minutes)
    val log = JSONArray(p.getString("log", "[]")); log.put(rec)
    val keep = JSONArray(); val from = (log.length() - 30).coerceAtLeast(0); for (i in from until log.length()) keep.put(log.get(i))
    p.edit().putString("log", keep.toString()).putLong("sleepStart", 0L).apply()
    val h = minutes / 60; val m = minutes % 60
    val stillLocked = now < end && LockState.isActive(c)
    channels(c)
    val card = FsNotif.Card(
      FsNotif.Theme.SUMMARY, "🌅", "LAST NIGHT", "You slept ${h} h ${m} min",
      "${time(asleep)} to ${time(now)}. " + (if (stillLocked) "Your apps stay locked until ${time(end)}." else "Your apps are unlocked. Have a good day."),
      line = if (stillLocked) "Apps unlock at ${time(end)}" else "Apps unlocked. Have a good day.",
      progress = (minutes * 100 / (9 * 60)).toInt(), caption = "Most people need 7 to 9 hours; teens 8 to 10.",
      buttons = listOfNotNull(openApp(c, 28)?.let { FsNotif.Button("See my sleep", it) }),
    )
    val n = FsNotif.apply(builder(c, CH_NIGHT).setSmallIcon(icon(c, android.R.drawable.ic_lock_idle_alarm)), c.packageName, card)
      .setAutoCancel(true).build()
    try { nm(c).notify(ID_SUMMARY, n) } catch (_: SecurityException) { }
    return rec
  }

  /**
   * Still in a night that "Sleeping now" started. A night nobody closed with "I'm awake" ends by itself 6 hours after
   * the unlock time (saved up to the unlock time), so a missed tap never blocks the next nights' warnings.
   */
  fun sleeping(c: Context): Boolean { tidy(c); return prefs(c).getLong("sleepStart", 0L) > 0L }
  fun tidy(c: Context, now: Long = System.currentTimeMillis()) {
    val p = prefs(c); val start = p.getLong("sleepStart", 0L)
    if (start == 0L) return
    val end = p.getLong("lockEnd", 0L).takeIf { it > start } ?: (start + 10 * 3_600_000L)
    if (now < end + 6 * 3_600_000L) return
    val asleep = start + FALL_ASLEEP_MS
    val rec = JSONObject().put("start", start).put("asleep", asleep).put("wake", end).put("minutes", ((end - asleep) / 60_000L).coerceAtLeast(0L)).put("auto", true)
    val log = JSONArray(p.getString("log", "[]")); log.put(rec)
    val keep = JSONArray(); val from = (log.length() - 30).coerceAtLeast(0); for (i in from until log.length()) keep.put(log.get(i))
    p.edit().putString("log", keep.toString()).putLong("sleepStart", 0L).apply()
  }
  fun log(c: Context): String = prefs(c).getString("log", "[]") ?: "[]"
}

class SleepReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) {
    when (i.action) {
      SleepMode.ACTION_PROMPT -> if (Bedtime.enabled(c) && !SleepMode.sleeping(c) && SleepMode.promptTime(c, System.currentTimeMillis())) SleepMode.showPrompt(c) else SleepMode.schedulePrompt(c)
      SleepMode.ACTION_SLEEP_NOW -> SleepMode.sleepNow(c)
      SleepMode.ACTION_AWAKE -> SleepMode.awake(c)
      SleepMode.ACTION_MORNING -> if (SleepMode.sleeping(c)) SleepMode.showAwake(c, System.currentTimeMillis(), loud = true)
      SleepMode.ACTION_PROMPT_LATER -> SleepMode.promptLater(c)
      SleepMode.ACTION_PROMPT_AGAIN -> if (Bedtime.enabled(c) && !SleepMode.sleeping(c) && SleepMode.promptAgainTime(c, System.currentTimeMillis())) SleepMode.showPrompt(c)
    }
  }
}
