package expo.modules.fitsmenfocuslock

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Outline
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout

/**
 * FITSMEN's own pop-up: the same card as the notification, drawn by the app over the screen (Display over other apps),
 * so there is no Android frame around it. Slides down from the top, buttons work, swipe it up or wait and it goes.
 * The notification in the shade stays as the record. Without the permission, the normal notification pop-up is used.
 */
object FsBanner {
  private var shown: View? = null
  private val main = Handler(Looper.getMainLooper())

  fun available(c: Context) = FitsmenFocusLockModule.canOverlay(c)

  @SuppressLint("ClickableViewAccessibility")
  fun show(c: Context, card: FsNotif.Card, stayMs: Long = 20_000L, onButton: () -> Unit = {}): Boolean {
    if (!available(c)) return false
    main.post {
      try {
        dismiss(c)
        val app = c.applicationContext
        val wm = app.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val dp = app.resources.displayMetrics.density
        val holder = FrameLayout(app)
        val view = FsNotif.big(app.packageName, card).apply(app, holder)
        view.outlineProvider = object : ViewOutlineProvider() { override fun getOutline(v: View, o: Outline) { o.setRoundRect(0, 0, v.width, v.height, 20 * dp) } }   // round shadow, round corners
        view.clipToOutline = true
        view.elevation = 14 * dp
        holder.addView(view)
        holder.setPadding((10 * dp).toInt(), 0, (10 * dp).toInt(), (16 * dp).toInt())   // room for the shadow
        val ids = listOf(R.id.fs_btn1, R.id.fs_btn2, R.id.fs_btn3)
        card.buttons.take(3).forEachIndexed { i, b ->
          val btn = view.findViewById<View>(ids[i])
          btn?.setOnClickListener { try { b.tap.send() } catch (_: Exception) { }; onButton(); dismiss(app) }
        }
        // Swipe up to put it away.
        var startY = 0f
        holder.setOnTouchListener { v, e ->
          when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { startY = e.rawY; false }
            MotionEvent.ACTION_MOVE -> { val dy = (e.rawY - startY).coerceAtMost(0f); v.translationY = dy; true }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { if (v.translationY < -60 * dp) dismiss(app) else v.animate().translationY(0f).setDuration(150).start(); true }
            else -> false
          }
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
        val lp = WindowManager.LayoutParams(
          WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT, type,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
          PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP; y = (36 * dp).toInt() }
        wm.addView(holder, lp)
        shown = holder
        holder.translationY = -260 * dp
        holder.alpha = 0f
        holder.animate().translationY(0f).alpha(1f).setDuration(380).setInterpolator(DecelerateInterpolator(2f)).start()
        main.postDelayed({ if (shown === holder) dismiss(app) }, stayMs)
      } catch (_: Exception) { shown = null }
    }
    return true
  }

  fun dismiss(c: Context) {
    val v = shown ?: return
    shown = null
    val wm = c.applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    v.animate().translationY(-v.height.toFloat() - 40f).alpha(0f).setDuration(220).withEndAction { try { wm.removeView(v) } catch (_: Exception) { } }.start()
  }
}
