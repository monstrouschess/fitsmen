package expo.modules.fitsmenfocuslock

import android.app.Notification
import android.app.PendingIntent
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews

/**
 * FITSMEN's own notification look: a coloured card (night, sunrise, workout, summary) with a big title, a live
 * timer or a progress bar, and real buttons inside the card. The plain title and text are still set on the
 * notification, so the lock screen, watches and screen readers get the same words.
 */
object FsNotif {
  enum class Theme(val bg: Int) {
    NIGHT(R.drawable.fs_bg_night), MORNING(R.drawable.fs_bg_morning), WORKOUT(R.drawable.fs_bg_workout), SUMMARY(R.drawable.fs_bg_summary)
  }
  /** A live clock: counts down to `untilMs`, or up from `sinceMs`. Android ticks it, no app needed. */
  data class Clock(val untilMs: Long? = null, val sinceMs: Long? = null)
  data class Button(val label: String, val tap: PendingIntent)
  data class Card(
    val theme: Theme, val emoji: String, val eyebrow: String, val title: String, val body: String,
    val line: String = body, val clock: Clock? = null, val progress: Int? = null, val caption: String? = null,
    val buttons: List<Button> = emptyList(),
  )

  private fun clockBase(k: Clock): Long {
    val now = System.currentTimeMillis()
    return if (k.untilMs != null) SystemClock.elapsedRealtime() + (k.untilMs - now) else SystemClock.elapsedRealtime() - (now - (k.sinceMs ?: now))
  }
  private fun setClock(v: RemoteViews, id: Int, k: Clock) {
    v.setViewVisibility(id, View.VISIBLE)
    v.setChronometer(id, clockBase(k), null, true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) v.setChronometerCountDown(id, k.untilMs != null)
  }

  fun small(pkg: String, c: Card): RemoteViews = RemoteViews(pkg, R.layout.fs_notif_small).apply {
    setInt(R.id.fs_root, "setBackgroundResource", c.theme.bg)
    setTextViewText(R.id.fs_emoji, c.emoji)
    setTextViewText(R.id.fs_title, c.title)
    setTextViewText(R.id.fs_line, c.line)
    c.clock?.let { setClock(this, R.id.fs_chrono_small, it) }
  }

  fun big(pkg: String, c: Card): RemoteViews = RemoteViews(pkg, R.layout.fs_notif_big).apply {
    setInt(R.id.fs_root, "setBackgroundResource", c.theme.bg)
    setTextViewText(R.id.fs_emoji, c.emoji)
    setTextViewText(R.id.fs_eyebrow, c.eyebrow)
    setTextViewText(R.id.fs_title, c.title)
    setTextViewText(R.id.fs_body, c.body)
    c.clock?.let { setClock(this, R.id.fs_chrono, it) }
    c.progress?.let { setViewVisibility(R.id.fs_progress, View.VISIBLE); setProgressBar(R.id.fs_progress, 100, it.coerceIn(0, 100), false) }
    c.caption?.let { setViewVisibility(R.id.fs_caption, View.VISIBLE); setTextViewText(R.id.fs_caption, it) }
    val ids = listOf(R.id.fs_btn1, R.id.fs_btn2, R.id.fs_btn3)
    if (c.buttons.isEmpty()) setViewVisibility(R.id.fs_buttons, View.GONE)
    c.buttons.take(3).forEachIndexed { i, b ->
      setViewVisibility(ids[i], View.VISIBLE); setTextViewText(ids[i], b.label); setOnClickPendingIntent(ids[i], b.tap)
    }
  }

  /** The pop-up version: title and timer on one row, the buttons under it. */
  fun heads(pkg: String, c: Card): RemoteViews = RemoteViews(pkg, R.layout.fs_notif_heads).apply {
    setInt(R.id.fs_root, "setBackgroundResource", c.theme.bg)
    setTextViewText(R.id.fs_emoji, c.emoji)
    setTextViewText(R.id.fs_title, c.title)
    setTextViewText(R.id.fs_line, c.line)
    c.clock?.let { setClock(this, R.id.fs_chrono_small, it) }
    val ids = listOf(R.id.fs_btn1, R.id.fs_btn2, R.id.fs_btn3)
    if (c.buttons.isEmpty()) setViewVisibility(R.id.fs_buttons, View.GONE)
    c.buttons.take(3).forEachIndexed { i, b -> setViewVisibility(ids[i], View.VISIBLE); setTextViewText(ids[i], b.label); setOnClickPendingIntent(ids[i], b.tap) }
  }

  /** Puts the card on a builder: small when folded, the full card when opened, and a compact card with buttons when it pops up. */
  fun apply(b: Notification.Builder, pkg: String, c: Card): Notification.Builder {
    // Its own group, so Android does not fold FITSMEN's cards together into one plain line.
    b.setContentTitle(c.title).setContentText(c.body).setGroup("fitsmen." + c.theme.name + "." + c.eyebrow)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      val big = big(pkg, c)
      b.setStyle(Notification.DecoratedCustomViewStyle())
        .setCustomContentView(small(pkg, c)).setCustomBigContentView(big).setCustomHeadsUpContentView(heads(pkg, c))
    }
    // Old phones without custom views still get working buttons.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) c.buttons.forEach { b.addAction(Notification.Action.Builder(null, it.label, it.tap).build()) }
    return b
  }
}
