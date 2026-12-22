package expo.modules.fitsmenfocuslock

import android.app.Activity
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import java.util.Calendar

/**
 * "It's workout time": at each workout reminder a full-screen screen opens over whatever is on the phone
 * (it needs Display over other apps, which the lock already uses). Let's go opens FITSMEN; Snooze brings it
 * back in 15 minutes. There is no skip button (owner: discipline is key); Back snoozes too. Rest days have no reminders.
 * At the same time the apps chosen for the bedtime lock are locked until today's whole workout is done (or midnight).
 */
object WorkoutTime {
  const val ACTION_FIRE = "com.fitsmen.workout.FIRE"
  const val ACTION_SNOOZE = "com.fitsmen.workout.SNOOZE"
  const val ACTION_SKIP = "com.fitsmen.workout.SKIP"
  private const val CH = "fitsmen_workout"
  const val ID = 5201
  private const val CH_QUIET = "fitsmen_workout_card"   // when the full-screen page shows, the card does not pop up as well
  private const val PREFS = "fitsmen_workout_times"
  private val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  const val LATE_MS = 60 * 60_000L

  /** times: [{ day: 0 (Monday) … 6, minutes: after midnight, title }] */
  fun save(c: Context, json: String) { prefs(c).edit().putString("times", json).apply(); schedule(c) }
  fun saveApps(c: Context, apps: List<String>) { prefs(c).edit().putStringSet("apps", apps.toSet()).apply() }
  private fun apps(c: Context): Set<String> = prefs(c).getStringSet("apps", emptySet()) ?: emptySet()
  fun today(now: Long = System.currentTimeMillis()): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date(now))
  fun doneToday(c: Context): Boolean = prefs(c).getString("doneDate", "") == today()
  /** The whole workout is done: remember it for today and end a running workout lock straight away. */
  fun markDone(c: Context, date: String) {
    prefs(c).edit().putString("doneDate", date).apply()
    if (date == today() && LockState.isWorkout(c)) { clearCard(c); FocusLockService.stop(c) }
  }
  private fun midnight(now: Long): Long = Calendar.getInstance().apply { timeInMillis = now; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0); add(Calendar.DAY_OF_YEAR, 1) }.timeInMillis
  /** Locks the chosen apps until the workout is done (at the latest midnight). Needs Usage Access and Display over
   *  other apps; never replaces a bedtime lock; a running Distraction Lock's apps stay locked too. */
  fun lock(c: Context) {
    val pkgs = apps(c); val now = System.currentTimeMillis()
    if (pkgs.isEmpty() || doneToday(c) || LockState.isBedtime(c)) return
    if (!FitsmenFocusLockModule.hasUsageAccess(c) || !FitsmenFocusLockModule.canOverlay(c)) return
    val keep = if (LockState.isActive(c)) LockState.packages(c) else emptySet()
    try { FocusLockService.start(c, (pkgs + keep).toList(), maxOf(midnight(now), if (LockState.isActive(c)) LockState.endsAt(c) else 0L), "workout") } catch (_: Exception) { /* Android refused; the reminder still shows */ }
  }
  /** What was tapped on the full-screen page (go, snooze, skip), so the app does not ask again with its own reminder. */
  fun choose(c: Context, what: String) { prefs(c).edit().putString("choice", what).putLong("choiceAt", System.currentTimeMillis()).apply() }
  fun choice(c: Context): Pair<String, Long> = Pair(prefs(c).getString("choice", "") ?: "", prefs(c).getLong("choiceAt", 0L))

  /** The next reminder after `now` (ms and title), or null when none are set. */
  fun next(c: Context, now: Long): Pair<Long, String>? {
    val arr = try { JSONArray(prefs(c).getString("times", "[]")) } catch (_: Exception) { JSONArray() }
    var best: Pair<Long, String>? = null
    for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i); val day = o.getInt("day"); val mins = o.getInt("minutes")
      for (add in 0..7) {
        val cal = Calendar.getInstance().apply { timeInMillis = now; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0); add(Calendar.DAY_OF_YEAR, add) }
        val dow = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7   // Monday = 0
        if (dow != day) continue
        val at = cal.timeInMillis + mins * 60_000L
        if (at > now) { if (best == null || at < best.first) best = Pair(at, o.optString("title", "Your workout")); break }
      }
    }
    return best
  }

  fun schedule(c: Context, at: Long? = null, title: String? = null) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi0 = PendingIntent.getBroadcast(c, 31, Intent(c, WorkoutReceiver::class.java).setAction(ACTION_FIRE), flags)
    am.cancel(pi0)
    val n = if (at != null) Pair(at, title ?: "Your workout") else next(c, System.currentTimeMillis()) ?: return
    val pi = PendingIntent.getBroadcast(c, 31, Intent(c, WorkoutReceiver::class.java).setAction(ACTION_FIRE).putExtra("title", n.second).putExtra("at", n.first), flags)
    Alarms.set(c, n.first, pi)
  }

  private fun nm(c: Context) = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  private fun broadcast(c: Context, action: String, code: Int, title: String) =
    PendingIntent.getBroadcast(c, code, Intent(c, WorkoutReceiver::class.java).setAction(action).putExtra("title", title), flags)

  /** The workout card in the notification shade: Start goes straight to the warm-up, Snooze 15 brings it back, Not today closes it. */
  fun notifyCard(c: Context, title: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      nm(c).createNotificationChannel(NotificationChannel(CH, "Workout time", NotificationManager.IMPORTANCE_HIGH))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      nm(c).createNotificationChannel(NotificationChannel(CH_QUIET, "Workout time (with the full-screen page)", NotificationManager.IMPORTANCE_DEFAULT))
    val start = PendingIntent.getActivity(c, 32, Intent(c, WorkoutGoActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags)
    val card = FsNotif.Card(
      FsNotif.Theme.WORKOUT, "💪", "WORKOUT TIME", "It's workout time",
      "$title is ready, with a 3-minute warm-up first. Your coach is waiting.", line = "$title is ready",
      buttons = listOf(FsNotif.Button("Start", start), FsNotif.Button("In 15 min", broadcast(c, ACTION_SNOOZE, 33, title))),
    )
    val ch = if (FitsmenFocusLockModule.canOverlay(c)) CH_QUIET else CH
    val b = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(c, ch) else @Suppress("DEPRECATION") Notification.Builder(c))
      .setSmallIcon(SleepMode.icon(c, android.R.drawable.ic_media_play)).setColor(Color.parseColor("#5B3DF5"))
      .setContentIntent(start).setAutoCancel(true).setOngoing(true)   // cannot be swiped away: Start or In 15 min
    try { nm(c).notify(ID, FsNotif.apply(b, c.packageName, card).build()) } catch (_: SecurityException) { /* notifications are off */ }
  }
  fun clearCard(c: Context) = nm(c).cancel(ID)
  fun snooze(c: Context, title: String) { choose(c, "snooze"); clearCard(c); schedule(c, System.currentTimeMillis() + 15 * 60_000L, title) }
  fun skip(c: Context) { choose(c, "skip"); clearCard(c) }

  fun show(c: Context, title: String) {
    notifyCard(c, title)
    if (!FitsmenFocusLockModule.canOverlay(c)) return   // without Display over other apps, the card above is the reminder
    c.startActivity(Intent(c, WorkoutActivity::class.java).putExtra("title", title)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
  }
}

class WorkoutReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) {
    when (i.action) {
      WorkoutTime.ACTION_FIRE -> {
        // Already trained today: nothing to remind or lock. A reminder more than an hour late (phone off, clock
        // changed) does not pop up, but the apps still lock if it is the same day.
        val at = i.getLongExtra("at", 0L); val now = System.currentTimeMillis()
        if (!WorkoutTime.doneToday(c)) {
          if (at == 0L || WorkoutTime.today(at) == WorkoutTime.today(now)) WorkoutTime.lock(c)
          if (at == 0L || now - at <= WorkoutTime.LATE_MS) WorkoutTime.show(c, i.getStringExtra("title") ?: "Your workout")
        }
        WorkoutTime.schedule(c)
      }
      WorkoutTime.ACTION_SNOOZE -> if (!WorkoutTime.doneToday(c)) WorkoutTime.snooze(c, i.getStringExtra("title") ?: "Your workout") else WorkoutTime.clearCard(c)
      WorkoutTime.ACTION_SKIP -> WorkoutTime.skip(c)
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
        WorkoutTime.schedule(c); SleepMode.schedulePrompt(c)
        // A workout lock survives a restart of the phone.
        if (LockState.isWorkout(c)) try { FocusLockService.start(c, LockState.packages(c).toList(), LockState.endsAt(c), "workout") } catch (_: Exception) { }
      }
    }
  }
}

/** The full-screen "It's workout time" screen. */
class WorkoutActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) { setShowWhenLocked(true); setTurnScreenOn(true) }
    val dp = resources.displayMetrics.density
    val title = intent.getStringExtra("title") ?: "Your workout"
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
      setPadding((28 * dp).toInt(), (48 * dp).toInt(), (28 * dp).toInt(), (48 * dp).toInt())
      background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#5B3DF5"), Color.parseColor("#2A1A5E"), Color.parseColor("#0E0E14")))
    }
    fun text(size: Float, color: String, bold: Boolean = false, value: String) = TextView(this).apply {
      textSize = size; setTextColor(Color.parseColor(color)); gravity = Gravity.CENTER; text = value
      if (bold) typeface = Typeface.DEFAULT_BOLD
    }
    root.addView(text(15f, "#D9CCFF", true, "💪  FITSMEN"))
    root.addView(text(40f, "#FFFFFF", true, "It's workout time"), LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (16 * dp).toInt() })
    root.addView(text(20f, "#FFFFFF", false, title), LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (10 * dp).toInt() })
    root.addView(text(15f, "#C9C3E8", false, "Your coach is ready. Rest days never get this."), LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (8 * dp).toInt() })
    fun button(label: String, filled: Boolean, onTap: () -> Unit) = Button(this).apply {
      text = label; isAllCaps = false; textSize = 17f
      setTextColor(Color.parseColor(if (filled) "#0E0E14" else "#FFFFFF"))
      background = GradientDrawable().apply { cornerRadius = 999f; setColor(Color.parseColor(if (filled) "#FFFFFF" else "#33FFFFFF")) }
      setOnClickListener { onTap() }
    }
    val lp = { LinearLayout.LayoutParams(MATCH_PARENT, (56 * dp).toInt()).apply { topMargin = (14 * dp).toInt() } }
    root.addView(button("Let's go", true) { WorkoutTime.choose(this, "go"); WorkoutTime.clearCard(this); packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }; finish() }, lp().apply { topMargin = (40 * dp).toInt() })
    root.addView(button("Snooze 15 minutes", false) { WorkoutTime.snooze(this, title); finish() }, lp())
    setContentView(root)
  }

  @Deprecated("Back snoozes the reminder; there is no skipping")
  override fun onBackPressed() { WorkoutTime.snooze(this, intent.getStringExtra("title") ?: "Your workout"); finish() }
}

/** Start on the workout card: remembers "go" (the app then opens straight on the warm-up) and opens FITSMEN. No screen of its own. */
class WorkoutGoActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WorkoutTime.choose(this, "go"); WorkoutTime.clearCard(this)
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    finish()
  }
}
