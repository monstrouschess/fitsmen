package expo.modules.fitsmenfocuslock

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build

/**
 * Every app that is on the screen right now, not only the last one opened: in split screen or with a floating window
 * two apps are open at once. Built from Android's own record of screens opening and closing (Usage Access).
 * Looks back 12 hours on the first read, so an app that was already open when a lock starts is seen too.
 */
class FrontApps(private val ctx: Context) {
  /** open: screens in use, with when they opened. paused: screens that lost focus but have not been taken off the screen
   *  yet, with when. Some phones (OPPO) leave a visible half of a split screen, or a pop-up video, paused like this. */
  private class State(val open: LinkedHashMap<String, Long> = LinkedHashMap(), val paused: LinkedHashMap<String, Long> = LinkedHashMap()) {
    fun copy() = State(LinkedHashMap(open), LinkedHashMap(paused))
    fun apply(type: Int, key: String, at: Long) {
      when (type) {
        RESUMED -> { open.remove(key); open[key] = at }
        PAUSED -> { open.remove(key); paused.remove(key); paused[key] = at }
        // Off the screen. The stop of an older copy of the same screen can arrive just after a new copy has opened:
        // that one is still open. Otherwise it is really gone (closed, or the app crashed).
        STOPPED -> { val old = paused.remove(key) != null; val since = open[key]; if (since != null && !(old && at - since < 10_000L)) open.remove(key) }
        SHUTDOWN, STARTUP -> { open.clear(); paused.clear() }
      }
    }
  }
  private companion object {
    const val RESUMED = 1; const val PAUSED = 2; const val STOPPED = 23; const val SHUTDOWN = 26; const val STARTUP = 27
    const val LOOK_BACK = 12 * 3_600_000L
    const val PAUSED_MS = 4_000L   // leaving an app takes it off the screen within about 2 seconds; still there after this means visible
    const val SETTLE = 5_000L   // newer events are read again next time: some are written a moment late
  }
  private var settled = State()
  private var upTo = 0L

  /** Packages on screen, the most recently opened first. */
  fun read(): List<String> {
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyList()
    val now = System.currentTimeMillis()
    if (upTo == 0L || now < upTo) { settled = State(); upTo = now - LOOK_BACK }   // first read, or the clock was moved back
    val cut = now - SETTLE
    val base = settled
    val live = base.copy()
    val events = usm.queryEvents(upTo, now + 1_000)
    val e = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      if (e.timeStamp < upTo) continue
      val key = "${e.packageName ?: continue}/${e.className ?: ""}"
      live.apply(e.eventType, key, e.timeStamp)
      if (e.timeStamp < cut) base.apply(e.eventType, key, e.timeStamp)
    }
    if (cut > upTo) upTo = cut
    val still = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) live.paused.filter { (key, at) -> key !in live.open && now - at > PAUSED_MS } else emptyMap()   // Android 9 and older do not report "off the screen"
    return (live.open.keys.toList().asReversed() + still.keys.toList().asReversed()).map { it.substringBefore('/') }.distinct()
  }
}
