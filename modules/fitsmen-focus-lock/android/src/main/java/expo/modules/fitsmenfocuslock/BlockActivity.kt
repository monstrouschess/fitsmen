package expo.modules.fitsmenfocuslock

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.text.DateFormat
import java.util.Date

/**
 * Full-screen "this app is locked" screen with a live countdown. Back goes to the home screen.
 * Bedtime locks cannot be ended early: everyone gets a warning 30 minutes before, and the apps open at the wake-up time.
 * A Distraction Lock the user started can be ended early, but only after a 60-second wait, so it is never an impulse tap.
 * Calls and emergency calls are never locked.
 */
class BlockActivity : Activity() {
  companion object { const val END_WAIT_MS = 60_000L }

  private lateinit var badge: TextView
  private lateinit var title: TextView
  private lateinit var countdown: TextView
  private lateinit var sub: TextView
  private lateinit var tries: TextView
  private lateinit var primary: Button
  private lateinit var endEarly: Button
  private val handler = Handler(Looper.getMainLooper())
  private var endWaitFrom = 0L
  private val tick = object : Runnable {
    override fun run() {
      if (!LockState.isActive(this@BlockActivity)) { finish(); return }
      refresh(); handler.postDelayed(this, 1000)
    }
  }

  private val tips = listOf(
    "Put the phone face down and take five slow breaths.",
    "Drink a glass of water. Your body will thank you.",
    "Ten push-ups beat ten minutes of scrolling.",
    "Stand up and stretch your neck and shoulders.",
    "The feed will still be there later. This moment won't.",
  )
  private val sleepTips = listOf(
    "Sleep is when your muscles recover. Tomorrow's workout starts tonight.",
    "Phone face down, lights off, slow breaths.",
    "Teens need 8 to 10 hours. Every hour counts.",
    "Nothing on there is worth being tired tomorrow.",
  )

  private val isBedtime get() = LockState.kind(this) == "bedtime"

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (!LockState.isActive(this)) { finish(); return }
    val dp = resources.displayMetrics.density
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
      setPadding((28 * dp).toInt(), (48 * dp).toInt(), (28 * dp).toInt(), (40 * dp).toInt())
      background = GradientDrawable(GradientDrawable.Orientation.TL_BR,
        if (isBedtime) intArrayOf(Color.parseColor("#1B2550"), Color.parseColor("#0B0E1F"), Color.parseColor("#07080F"))
        else intArrayOf(Color.parseColor("#2A1A5E"), Color.parseColor("#0E0E14"), Color.parseColor("#0E0E14")))
    }
    fun text(size: Float, color: String, bold: Boolean = false) = TextView(this).apply {
      textSize = size; setTextColor(Color.parseColor(color)); gravity = Gravity.CENTER
      if (bold) typeface = Typeface.DEFAULT_BOLD
    }
    fun wrap(top: Int) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (top * dp).toInt() }
    badge = text(13f, if (isBedtime) "#8FB4FF" else "#B58CFF", true).apply {
      letterSpacing = 0.08f; setPadding((14 * dp).toInt(), (6 * dp).toInt(), (14 * dp).toInt(), (6 * dp).toInt())
      background = GradientDrawable().apply { cornerRadius = 999f; setColor(Color.parseColor("#1FFFFFFF")) }
    }
    root.addView(badge, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
    title = text(26f, "#FFFFFF", true).also { root.addView(it, wrap(18)) }
    countdown = text(54f, "#FFFFFF", true).apply { fontFeatureSettings = "tnum"; letterSpacing = -0.02f }.also { root.addView(it, wrap(10)) }
    sub = text(15f, "#A2A3AD").also { root.addView(it, wrap(4)) }
    tries = text(14f, "#FFC857").also { root.addView(it, wrap(16)) }
    fun button(label: String, filled: Boolean, onTap: () -> Unit) = Button(this).apply {
      this.text = label; isAllCaps = false; textSize = 16f; stateListAnimator = null
      setTextColor(Color.parseColor(if (filled) "#0E0E14" else "#FFFFFF"))
      background = GradientDrawable().apply { cornerRadius = 999f; setColor(Color.parseColor(if (filled) "#FFFFFF" else "#22FFFFFF")) }
      setOnClickListener { onTap() }
    }
    val lp = { LinearLayout.LayoutParams(MATCH_PARENT, (52 * dp).toInt()).apply { topMargin = (12 * dp).toInt() } }
    primary = button(if (isBedtime) "Open FITSMEN" else "Do 10 push-ups instead", true) { openFitsmen() }
    root.addView(primary, lp().apply { topMargin = (32 * dp).toInt() })
    root.addView(button("Go to home screen", false) { goHome() }, lp())
    endEarly = button("End lock early", false) { onEndEarly() }.apply { setTextColor(Color.parseColor("#A2A3AD")); background = null }
    root.addView(endEarly, lp())
    root.addView(text(13f, "#8A8794").apply { this.text = "Calls and emergency calls always work." }, wrap(18))
    setContentView(root)
    refresh()
  }

  override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); refresh() }
  override fun onResume() { super.onResume(); if (!LockState.isActive(this)) finish() else { handler.removeCallbacks(tick); handler.post(tick) } }
  override fun onPause() { super.onPause(); handler.removeCallbacks(tick) }

  private fun left(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0); val h = s / 3600; val m = (s % 3600) / 60; val sec = s % 60
    return if (h > 0) String.format("%d:%02d:%02d", h, m, sec) else String.format("%d:%02d", m, sec)
  }

  private fun refresh() {
    val pkg = intent.getStringExtra("app") ?: ""
    val label = try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() } catch (_: Exception) { "This app" }
    val end = LockState.endsAt(this); val now = System.currentTimeMillis()
    val until = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(end))
    countdown.text = left(end - now)
    val tipIndex = ((now / 60_000L) % 4).toInt()
    if (isBedtime) {
      badge.text = "BEDTIME"
      title.text = "Get some sleep"
      sub.text = "$label opens at $until.\n${sleepTips[tipIndex % sleepTips.size]}"
      val (_, n) = LockState.lastTries(this)
      tries.text = if (n >= 2) "You've tried $n times tonight. Put the phone down, you've got this." else ""
      tries.visibility = if (n >= 2) View.VISIBLE else View.GONE
      endEarly.visibility = View.GONE
    } else {
      badge.text = "DISTRACTION LOCK"
      title.text = "$label is locked"
      sub.text = "Opens at $until.\n${tips[tipIndex % tips.size]}"
      tries.visibility = View.GONE
      endEarly.visibility = View.VISIBLE
      if (endWaitFrom > 0) {
        val wait = END_WAIT_MS - (now - endWaitFrom)
        if (wait <= 0) { endWaitFrom = 0; confirmEnd() }
        else endEarly.text = "Ending in ${left(wait)}. Tap to keep the lock."
      } else endEarly.text = "End lock early"
    }
  }

  private fun onEndEarly() {
    if (isBedtime) return
    if (endWaitFrom > 0) { endWaitFrom = 0; refresh(); return }   // changed their mind
    endWaitFrom = System.currentTimeMillis(); refresh()
  }

  private fun confirmEnd() {
    AlertDialog.Builder(this)
      .setTitle("End the lock now?")
      .setMessage("You waited a minute. If you still want the apps back, they open straight away.")
      .setPositiveButton("End lock") { _, _ -> FocusLockService.endEarly(this); finish() }
      .setNegativeButton("Keep it on") { _, _ -> refresh() }
      .show()
  }

  private fun openFitsmen() {
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    finish()
  }

  private fun goHome() {
    startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    finish()
  }

  override fun onDestroy() { handler.removeCallbacks(tick); super.onDestroy() }

  @Deprecated("Back goes to the home screen, never into the locked app")
  override fun onBackPressed() { goHome() }
}
