package expo.modules.fitsmenfocuslock

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.text.DateFormat
import java.util.Date

/** Full-screen "this app is locked" screen. Back goes to the home screen; emergency unlock is always one tap away. */
class BlockActivity : Activity() {
  private lateinit var title: TextView
  private lateinit var sub: TextView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (!LockState.isActive(this)) { finish(); return }
    val dp = resources.displayMetrics.density
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
      setPadding((28 * dp).toInt(), (48 * dp).toInt(), (28 * dp).toInt(), (48 * dp).toInt())
      background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#2A1A5E"), Color.parseColor("#0E0E14"), Color.parseColor("#0E0E14")))
    }
    fun text(size: Float, color: String, bold: Boolean = false) = TextView(this).apply {
      textSize = size; setTextColor(Color.parseColor(color)); gravity = Gravity.CENTER
      if (bold) typeface = Typeface.DEFAULT_BOLD
    }
    root.addView(text(14f, "#B58CFF", true).apply { this.text = if (LockState.kind(this@BlockActivity) == "bedtime") "BEDTIME" else "DISTRACTION LOCK" })
    title = text(28f, "#FFFFFF", true).also { root.addView(it, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (12 * dp).toInt() }) }
    sub = text(16f, "#A2A3AD").also { root.addView(it, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (10 * dp).toInt() }) }
    fun button(label: String, filled: Boolean, onTap: () -> Unit) = Button(this).apply {
      this.text = label; isAllCaps = false; textSize = 16f
      setTextColor(Color.parseColor(if (filled) "#0E0E14" else "#FFFFFF"))
      background = GradientDrawable().apply { cornerRadius = 999f; setColor(Color.parseColor(if (filled) "#FFFFFF" else "#22FFFFFF")) }
      setOnClickListener { onTap() }
    }
    val lp = { LinearLayout.LayoutParams(MATCH_PARENT, (52 * dp).toInt()).apply { topMargin = (14 * dp).toInt() } }
    root.addView(button("Open FITSMEN", true) { packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }; finish() }, lp().apply { topMargin = (36 * dp).toInt() })
    root.addView(button("Go to home screen", false) { goHome() }, lp())
    root.addView(button("Emergency unlock", false) { confirmUnlock() }, lp())
    root.addView(text(13f, "#8A8794").apply { this.text = "Calls and emergency services are never locked." }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = (22 * dp).toInt() })
    setContentView(root)
    refresh()
  }

  override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); refresh() }
  override fun onResume() { super.onResume(); if (!LockState.isActive(this)) finish() else refresh() }

  private fun refresh() {
    val pkg = intent.getStringExtra("app") ?: ""
    val label = try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() } catch (_: Exception) { "This app" }
    val until = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(LockState.endsAt(this)))
    if (LockState.kind(this) == "bedtime") {
      title.text = "Get some sleep"
      sub.text = "$label opens again at $until. Sleep is when your muscles recover, so tomorrow's workout starts tonight."
    } else {
      title.text = "$label is locked"
      sub.text = "until $until. Take a breath. Your workout is waiting."
    }
  }

  private fun goHome() {
    startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    finish()
  }

  private fun confirmUnlock() {
    AlertDialog.Builder(this)
      .setTitle("End the lock now?")
      .setMessage("All locked apps open again straight away. You can always start a new lock later.")
      .setPositiveButton("End lock") { _, _ -> FocusLockService.stop(this); finish() }
      .setNegativeButton("Keep it on", null)
      .show()
  }

  @Deprecated("Back goes to the home screen, never into the locked app")
  override fun onBackPressed() { goHome() }
}
