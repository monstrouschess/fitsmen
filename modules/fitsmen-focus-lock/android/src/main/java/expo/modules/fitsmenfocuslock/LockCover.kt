package expo.modules.fitsmenfocuslock

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.os.Build
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Covers the whole screen, both halves of a split screen and any floating window, when a locked app is still showing
 * next to the block screen. Drawn over other apps (the permission the lock already needs). Never during a phone call.
 * It cannot trap anyone: it goes when the app is gone, and if a floating window will not close, "Let me close it"
 * steps aside for 5 seconds.
 */
object LockCover {
  private var view: View? = null
  private var title: TextView? = null
  private var close: Button? = null
  private var shownAt = 0L
  private var asideUntil = 0L

  /** A phone call is ringing or going on. */
  fun inCall(c: Context): Boolean {
    val mode = (c.getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.mode ?: return false
    return mode == AudioManager.MODE_RINGTONE || mode == AudioManager.MODE_IN_CALL
  }
  /** The 5 seconds after "Let me close it". */
  fun isAside() = System.currentTimeMillis() < asideUntil

  fun goHome(c: Context) {
    try { c.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
  }

  fun show(c: Context, pkg: String) {
    if (isAside() || inCall(c) || !FitsmenFocusLockModule.canOverlay(c)) return
    val app = c.applicationContext
    if (view == null) try {
      val v = build(app)
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
      val lp = WindowManager.LayoutParams(MATCH_PARENT, MATCH_PARENT, type,
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.OPAQUE)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) lp.setFitInsetsTypes(0)   // behind the navigation bar too, no strip left uncovered
      (app.getSystemService(Context.WINDOW_SERVICE) as WindowManager).addView(v, lp)
      view = v; shownAt = System.currentTimeMillis()
    } catch (_: Exception) { drop(app); return }
    val label = try { app.packageManager.getApplicationLabel(app.packageManager.getApplicationInfo(pkg, 0)).toString() } catch (_: Exception) { "This app" }
    title?.text = "$label is locked"
    // Still there after a few seconds (a floating window, say): offer the way to close it.
    close?.visibility = if (System.currentTimeMillis() - shownAt > 4_000) View.VISIBLE else View.GONE
  }

  /** The locked app is gone. Stays long enough to read why. */
  fun hide(c: Context) { if (view != null && System.currentTimeMillis() - shownAt > 3_500) drop(c) }
  fun drop(c: Context) {
    val v = view; view = null; title = null; close = null
    if (v != null) try { (c.applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeViewImmediate(v) } catch (_: Exception) { }
  }

  private fun build(c: Context): View {
    val dp = c.resources.displayMetrics.density
    val root = object : LinearLayout(c) {
      override fun dispatchKeyEvent(e: KeyEvent): Boolean {   // Back goes home, never into the locked app
        if (e.keyCode == KeyEvent.KEYCODE_BACK) { if (e.action == KeyEvent.ACTION_UP) goHome(c); return true }
        return super.dispatchKeyEvent(e)
      }
    }.apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; isFocusableInTouchMode = true; isClickable = true
      setPadding((28 * dp).toInt(), (48 * dp).toInt(), (28 * dp).toInt(), (40 * dp).toInt())
      background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#2A1A5E"), Color.parseColor("#0E0E14"), Color.parseColor("#0E0E14")))
    }
    fun text(size: Float, color: String, bold: Boolean, value: String, top: Int) {
      val t = TextView(c).apply { textSize = size; setTextColor(Color.parseColor(color)); gravity = Gravity.CENTER; text = value; if (bold) typeface = Typeface.DEFAULT_BOLD }
      if (title == null) title = t
      root.addView(t, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (top * dp).toInt() })
    }
    fun button(label: String, filled: Boolean, top: Int, tap: () -> Unit) = Button(c).apply {
      text = label; isAllCaps = false; textSize = 16f; stateListAnimator = null
      setTextColor(Color.parseColor(if (filled) "#0E0E14" else "#FFFFFF"))
      background = GradientDrawable().apply { cornerRadius = 999f; setColor(Color.parseColor(if (filled) "#FFFFFF" else "#22FFFFFF")) }
      setOnClickListener { tap() }
      root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, (52 * dp).toInt()).apply { topMargin = (top * dp).toInt() })
    }
    title = null
    text(26f, "#FFFFFF", true, "", 0)
    text(16f, "#C9C3E8", false, "Split screen and floating windows are locked too.", 10)
    button("Go to home screen", true, 32) { goHome(c) }
    close = button("Let me close it (5 seconds)", false, 12) { asideUntil = System.currentTimeMillis() + 5_000; drop(c) }.apply { visibility = View.GONE }
    text(13f, "#8A8794", false, "Calls and emergency calls always work.", 18)
    return root
  }
}
