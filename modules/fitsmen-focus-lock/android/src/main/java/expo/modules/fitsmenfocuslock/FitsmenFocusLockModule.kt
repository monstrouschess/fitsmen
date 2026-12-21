package expo.modules.fitsmenfocuslock

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge for the Distraction Lock. Loaded from src/lib/focusLock.ts with requireOptionalNativeModule. */
class FitsmenFocusLockModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw IllegalStateException("No Android context")

  override fun definition() = ModuleDefinition {
    Name("FitsmenFocusLock")

    Function("status") {
      val c = ctx
      mapOf("usageAccess" to hasUsageAccess(c), "overlay" to canOverlay(c), "active" to LockState.isActive(c), "endsAt" to LockState.endsAt(c).toDouble())
    }
    Function("openUsageAccessSettings") { openSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
    Function("openOverlaySettings") { openSettings(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))) }

    /** True when both permissions are granted. Otherwise opens the Settings page for the first missing one. */
    AsyncFunction("requestAuthorization") {
      val c = ctx
      if (!hasUsageAccess(c)) { openSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); false }
      else if (!canOverlay(c)) { openSettings(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${c.packageName}"))); false }
      else true
    }

    /** Apps the user can choose to lock: launchable apps minus the ones that are never blocked. */
    Function("launchableApps") {
      val c = ctx
      val pm = c.packageManager
      val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      pm.queryIntentActivities(launcher, 0)
        .map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
        .filter { !NeverBlock.contains(c, it.first) }
        .distinctBy { it.first }
        .sortedBy { it.second.lowercase() }
        .map { mapOf("pkg" to it.first, "name" to it.second) }
    }

    /** Starts the lock. Refuses if permissions are missing, no app is allowed, or the end time is past or over 12 hours away. */
    AsyncFunction("activate") { appIds: List<String>, endsAtMs: Double ->
      val c = ctx
      val now = System.currentTimeMillis()
      val end = endsAtMs.toLong()
      val pkgs = appIds.filter { it.isNotBlank() && !NeverBlock.contains(c, it) }.distinct().take(60)
      if (!hasUsageAccess(c) || !canOverlay(c) || pkgs.isEmpty() || end <= now + 5_000 || end > now + 12 * 3_600_000L) false
      else { FocusLockService.start(c, pkgs, end); true }
    }

    /** Saves the nightly bedtime lock (minutes after midnight) and sets its alarm. False if the times are outside the limits. */
    Function("setBedtime") { enabled: Boolean, bed: Int, wake: Int, appIds: List<String>, weekendBed: Int, weekendWake: Int ->
      val c = ctx
      val pkgs = appIds.filter { it.isNotBlank() && !NeverBlock.contains(c, it) }.distinct().take(60)
      if (!Bedtime.save(c, enabled, bed, wake, pkgs, weekendBed, weekendWake)) false else { Bedtime.apply(c); true }
    }
    /** Sleep mode, from the app (the notification buttons do the same). Returns when the apps unlock. */
    Function("sleepNow") { SleepMode.sleepNow(ctx).toDouble() }
    Function("awakeNow") { SleepMode.awake(ctx)?.toString() }
    Function("sleepState") { mapOf("sleeping" to SleepMode.sleeping(ctx), "log" to SleepMode.log(ctx)) }
    /** Workout reminders for the full-screen "It's workout time" screen: JSON [{ day, minutes, title }]. */
    Function("setWorkoutTimes") { json: String -> WorkoutTime.save(ctx, json); true }
    Function("foodLookup") { code: String -> FoodDb.lookup(ctx, code) }
    Function("foodDbInfo") { FoodDb.meta(ctx) }
    Function("markWorkoutChoice") { what: String -> WorkoutTime.choose(ctx, what); true }
    Function("workoutChoice") { val (choice, at) = WorkoutTime.choice(ctx); mapOf("choice" to choice, "at" to at.toDouble()) }
    /** Shows the screens and notifications right now, for a preview. */
    Function("previewWorkoutTime") { WorkoutTime.show(ctx, "Upper body"); true }
    Function("previewSleepPrompt") { SleepMode.showPrompt(ctx); true }
    /** How many times a locked app was tried during the latest bedtime lock. Private to this phone. */
    Function("bedtimeTries") { val (endedAt, count) = LockState.lastTries(ctx); mapOf("endedAt" to endedAt.toDouble(), "count" to count) }
    Function("bedtimeStatus") {
      val c = ctx
      mapOf("enabled" to Bedtime.enabled(c), "bed" to Bedtime.bed(c), "wake" to Bedtime.wake(c), "exactAlarms" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || (c.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager).canScheduleExactAlarms()))
    }
    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) openSettings(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${ctx.packageName}")))
    }

    /** Ends the lock straight away (also used by the emergency release). */
    AsyncFunction("release") { FocusLockService.stop(ctx) }
  }

  private fun openSettings(i: Intent) {
    try { ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    catch (_: Exception) { ctx.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
  }

  companion object {
    fun hasUsageAccess(c: Context): Boolean {
      val ops = c.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)
      else @Suppress("DEPRECATION") ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)
      return mode == AppOpsManager.MODE_ALLOWED
    }
    fun canOverlay(c: Context): Boolean = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(c) else true
  }
}
