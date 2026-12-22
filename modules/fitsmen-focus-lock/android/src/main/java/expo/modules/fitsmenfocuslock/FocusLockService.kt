package expo.modules.fitsmenfocuslock

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import java.text.DateFormat
import java.util.Date

/**
 * Runs only while a lock is active. Every 700 ms it asks Android which app is in front (Usage Access) and, if it is
 * one the user chose to lock, shows the block screen over it. It stops itself at the end time, even if FITSMEN is
 * closed. A bedtime lock cannot be ended early; a Distraction Lock can, from the block screen after a 60-second wait.
 * If Android ever kills it, nothing stays blocked (a bedtime lock is started again by its 15-minute check alarm).
 */
class FocusLockService : Service() {
  companion object {
    const val ACTION_START = "com.fitsmen.focuslock.START"
    const val ACTION_RELEASE = "com.fitsmen.focuslock.RELEASE"
    private const val CHANNEL = "fitsmen_focus_lock"
    private const val NOTIFICATION_ID = 4711

    fun start(ctx: Context, packages: List<String>, endsAt: Long, kind: String = "focus") {
      LockState.save(ctx, packages, endsAt, kind)
      val i = Intent(ctx, FocusLockService::class.java).setAction(ACTION_START)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
    }
    fun stop(ctx: Context) {
      LockState.clear(ctx)
      ctx.stopService(Intent(ctx, FocusLockService::class.java))
    }
    /** Ends a Distraction Lock early. Refuses (false) during a bedtime or workout lock. */
    fun endEarly(ctx: Context): Boolean {
      if (LockState.isStrict(ctx)) return false
      stop(ctx); return true
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private var lastShown = 0L
  private val tick = object : Runnable {
    override fun run() { if (check()) handler.postDelayed(this, 700) }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_RELEASE && !LockState.isStrict(this)) { release(); return START_NOT_STICKY }
    val endsAt = LockState.endsAt(this)
    // Always call startForeground first: Android requires it soon after startForegroundService.
    val n = notification(endsAt)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(NOTIFICATION_ID, n)
    if (!LockState.isActive(this)) { release(); return START_NOT_STICKY }
    handler.removeCallbacks(tick)
    handler.post(tick)
    return START_STICKY   // restarted after a kill: it reads the saved lock and ends it if the time has passed
  }

  /** One check. Returns false once the lock is over. */
  private fun check(): Boolean {
    if (!LockState.isActive(this)) { release(); return false }
    val front = foregroundApp() ?: return true
    if (front in LockState.packages(this) && !NeverBlock.contains(this, front)) {
      val now = System.currentTimeMillis()
      if (now - lastShown > 900) {
        if (now - lastShown > 5_000) LockState.countTry(this)   // a new attempt, not the same one re-shown
        lastShown = now
        startActivity(Intent(this, BlockActivity::class.java).putExtra("app", front)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION))
      }
    }
    return true
  }

  private fun foregroundApp(): String? {
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
    val now = System.currentTimeMillis()
    val events = usm.queryEvents(now - 20_000, now)
    val e = UsageEvents.Event()
    var last: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      @Suppress("DEPRECATION")
      if (e.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) last = e.packageName
    }
    return last
  }

  private fun release() {
    handler.removeCallbacks(tick)
    LockState.clear(this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
    stopSelf()
  }

  override fun onDestroy() { handler.removeCallbacks(tick); super.onDestroy() }

  private fun notification(endsAt: Long): Notification {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Distraction Lock", NotificationManager.IMPORTANCE_LOW))
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let { PendingIntent.getActivity(this, 2, it, flags) }
    val until = if (endsAt > 0) DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(endsAt)) else ""
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    return b.setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setContentTitle(when (LockState.kind(this)) { "bedtime" -> "Bedtime: get some sleep"; "workout" -> "Workout first"; else -> "Distraction Lock is on" })
      .setContentText(if (LockState.kind(this) == "workout") "Your chosen apps open when today's workout is done. Calls always work."
        else if (until.isNotEmpty()) "Your chosen apps open at $until. Calls always work." else "Your chosen apps are locked.")
      .setOngoing(true)
      .setContentIntent(open)
      .build()
  }
}
