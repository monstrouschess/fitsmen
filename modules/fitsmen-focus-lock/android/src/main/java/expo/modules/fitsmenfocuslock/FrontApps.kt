package expo.modules.fitsmenfocuslock

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context

/**
 * Every app that is on the screen right now, not only the last one opened: in split screen or with a floating window
 * two apps are open at once. Built from Android's own record of screens opening and closing (Usage Access).
 * Looks back 12 hours on the first read, so an app that was already open when a lock starts is seen too.
 */
class FrontApps(private val ctx: Context) {
  private class State(val open: LinkedHashMap<String, String> = LinkedHashMap(), val leaving: HashSet<String> = HashSet()) {
    fun copy() = State(LinkedHashMap(open), HashSet(leaving))
    fun apply(type: Int, pkg: String, cls: String) {
      val key = "$pkg/$cls"
      when (type) {
        RESUMED -> { open.remove(key); open[key] = pkg }
        PAUSED -> { open.remove(key); leaving.add(key) }
        // The stop that follows a pause may arrive after a new copy of the same screen has opened: that one is still
        // open. A stop with no pause before it means the app crashed or was closed by Android.
        STOPPED, DESTROYED -> if (!leaving.remove(key)) open.remove(key)
        SHUTDOWN, STARTUP -> { open.clear(); leaving.clear() }
      }
    }
  }
  private companion object {
    const val RESUMED = 1; const val PAUSED = 2; const val STOPPED = 23; const val DESTROYED = 24; const val SHUTDOWN = 26; const val STARTUP = 27
    const val LOOK_BACK = 12 * 3_600_000L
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
      val pkg = e.packageName ?: continue; val cls = e.className ?: ""
      live.apply(e.eventType, pkg, cls)
      if (e.timeStamp < cut) base.apply(e.eventType, pkg, cls)
    }
    if (cut > upTo) upTo = cut
    return live.open.values.toList().asReversed().distinct()
  }
}
