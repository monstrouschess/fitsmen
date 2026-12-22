package expo.modules.fitsmenfocuslock

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.telecom.TelecomManager

/** The active lock (which apps, until when), kept in SharedPreferences so it survives the app being closed. */
object LockState {
  private const val PREFS = "fitsmen_focus_lock"
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  fun save(ctx: Context, packages: List<String>, endsAt: Long, kind: String = "focus") {
    prefs(ctx).edit().putStringSet("packages", packages.toSet()).putLong("endsAt", endsAt).putString("kind", kind).apply()
  }
  /** Ends the lock. A bedtime lock ended early is remembered until its end time, so the alarm does not restart it tonight. */
  fun clear(ctx: Context) {
    val wasBedtime = kind(ctx) == "bedtime"; val end = endsAt(ctx)
    prefs(ctx).edit().clear().apply()
    if (wasBedtime && end > System.currentTimeMillis()) prefs(ctx).edit().putLong("releasedUntil", end).apply()
  }
  fun kind(ctx: Context): String = prefs(ctx).getString("kind", "focus") ?: "focus"

  /** Times someone tried to open a locked app during a bedtime lock, per night (kept apart so clearing the lock keeps it). */
  private fun tries(ctx: Context) = ctx.getSharedPreferences("fitsmen_bedtime_tries", Context.MODE_PRIVATE)
  fun countTry(ctx: Context) {
    if (kind(ctx) != "bedtime") return
    val night = endsAt(ctx).toString()   // one bedtime lock = one night, named by its end time
    val t = tries(ctx)
    val n = if (t.getString("night", "") == night) t.getInt("count", 0) + 1 else 1
    t.edit().putString("night", night).putInt("count", n).apply()
  }
  /** The most recent bedtime lock: when it ended (ms) and how many tries. */
  fun lastTries(ctx: Context): Pair<Long, Int> { val t = tries(ctx); return Pair(t.getString("night", "0")?.toLongOrNull() ?: 0L, t.getInt("count", 0)) }
  fun releasedUntil(ctx: Context): Long = prefs(ctx).getLong("releasedUntil", 0L)
  fun endsAt(ctx: Context): Long = prefs(ctx).getLong("endsAt", 0L)
  fun packages(ctx: Context): Set<String> = prefs(ctx).getStringSet("packages", emptySet()) ?: emptySet()
  fun isActive(ctx: Context): Boolean = endsAt(ctx) > System.currentTimeMillis() && packages(ctx).isNotEmpty()
  /** A bedtime lock is running: it cannot be ended or replaced until the wake-up time. */
  fun isBedtime(ctx: Context): Boolean = isActive(ctx) && kind(ctx) == "bedtime"
  /** A workout lock is running: the chosen apps stay locked until today's whole workout is done (or midnight). */
  fun isWorkout(ctx: Context): Boolean = isActive(ctx) && kind(ctx) == "workout"
  /** Bedtime and workout locks have no way out early. */
  fun isStrict(ctx: Context): Boolean = isBedtime(ctx) || isWorkout(ctx)
}

/** Apps that are never blocked, whatever the user picks: calls, emergency, settings, the home screen and FITSMEN. */
object NeverBlock {
  private val FIXED = setOf(
    "com.android.settings", "com.android.systemui", "com.android.phone", "com.android.dialer", "com.google.android.dialer",
    "com.samsung.android.dialer", "com.android.incallui", "com.android.server.telecom", "com.android.emergency",
    "com.google.android.apps.safetyhub", "com.android.permissioncontroller", "com.google.android.permissioncontroller",
    "com.android.packageinstaller", "com.google.android.packageinstaller", "com.android.contacts", "com.google.android.contacts",
    "com.samsung.android.app.telephonyui", "com.android.stk",
  )
  @Volatile private var cached: Set<String>? = null
  fun set(ctx: Context): Set<String> {
    cached?.let { return it }
    val s = FIXED.toMutableSet()
    s.add(ctx.packageName)
    try {
      val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      ctx.packageManager.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY).forEach { s.add(it.activityInfo.packageName) }
    } catch (_: Exception) {}
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        (ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager)?.defaultDialerPackage?.let { s.add(it) }
      }
    } catch (_: Exception) {}
    cached = s
    return s
  }
  fun contains(ctx: Context, pkg: String) = set(ctx).contains(pkg)
}
