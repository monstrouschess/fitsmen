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
      mapOf("usageAccess" to hasUsageAccess(c), "overlay" to canOverlay(c), "active" to LockState.isActive(c), "endsAt" to LockState.endsAt(c).toDouble(), "kind" to LockState.kind(c))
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
      if (LockState.isStrict(c) || !hasUsageAccess(c) || !canOverlay(c) || pkgs.isEmpty() || end <= now + 5_000 || end > now + 12 * 3_600_000L) false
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
    /** Apps locked from the workout alarm until the workout is done (the same apps as the bedtime lock). */
    Function("setWorkoutApps") { appIds: List<String> -> val c = ctx; WorkoutTime.saveApps(c, appIds.filter { it.isNotBlank() && !NeverBlock.contains(c, it) }.distinct().take(60)); true }
    /** Today's whole workout is done (date: YYYY-MM-DD, phone's date): no lock today, and a running workout lock ends now. */
    Function("workoutDone") { date: String -> WorkoutTime.markDone(ctx, date); true }
    Function("foodLookup") { code: String -> FoodDb.lookup(ctx, code) }
    Function("foodDbInfo") { FoodDb.meta(ctx) }
    AsyncFunction("recipeIndex") { RecipeDb.index(ctx) }
    AsyncFunction("recipe") { id: Int -> RecipeDb.recipe(ctx, id) }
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

    /** Ends a Distraction Lock or a snooze lock. A bedtime lock cannot be ended early: returns false. */
    AsyncFunction("release") { FocusLockService.endEarly(ctx) }

    /** What can stop reminders and the lock on this phone: notifications, exact alarms, battery limits, the maker. */
    Function("reliability") {
      val c = ctx
      val nmgr = c.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
      val pm = c.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
      mapOf(
        "notifications" to nmgr.areNotificationsEnabled(),
        "exactAlarms" to Alarms.exactAllowed(c),
        "battery" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || pm.isIgnoringBatteryOptimizations(c.packageName)),
        "maker" to Build.MANUFACTURER.lowercase(),
        "autoStartPage" to (autoStartIntent(c) != null),
      )
    }
    Function("openBatterySettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        @Suppress("BatteryLife")
        openSettings(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${ctx.packageName}")))
      }
    }
    /** The maker's "auto launch" or "background activity" page (OPPO, realme, OnePlus, Xiaomi, vivo, Huawei, Samsung), else app info. */
    Function("openAutoStartSettings") {
      val c = ctx
      val i = autoStartIntent(c) ?: Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}"))
      openSettings(i)
    }
    Function("openAppSettings") { openSettings(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))) }
  }

  private fun autoStartIntent(c: Context): Intent? {
    val pages = listOf(
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
      "com.oplus.safecenter" to "com.oplus.safecenter.startupapp.view.StartupAppListActivity",
      "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
      "com.coloros.oppoguardelf" to "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity",
      "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
      "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
      "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
      "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
      "com.samsung.android.lool" to "com.samsung.android.sm.battery.ui.BatteryActivity",
    )
    for ((pkg, cls) in pages) {
      val i = Intent().setClassName(pkg, cls)
      try { if (c.packageManager.resolveActivity(i, 0) != null) return i } catch (_: Exception) {}
    }
    return null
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
