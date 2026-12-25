package pro.mangust.tesla.input

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.view.accessibility.AccessibilityEvent
import pro.mangust.tesla.data.DiagnosticsLog

/**
 * AccessibilityService that dispatches single/multi-touch taps, drags, and system navigation
 * gestures from the Tesla / Laptop Web Player onto the Android screen.
 */
class TouchService : AccessibilityService() {
    companion object {
        @Volatile var instance: TouchService? = null; private set
    }

    private data class ActiveStroke(var x: Float, var y: Float, var startX: Float, var startY: Float, var downAt: Long)
    private val pointers = HashMap<Int, ActiveStroke>()

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        DiagnosticsLog.log("TouchService", "Accessibility touch bridge connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    fun onTouchDown(slot: Int, x: Float, y: Float) {
        pointers[slot] = ActiveStroke(x, y, x, y, System.currentTimeMillis())
    }

    fun onTouchMove(slot: Int, x: Float, y: Float) {
        pointers[slot]?.apply {
            this.x = x
            this.y = y
        }
    }

    fun onTouchUp(slot: Int, x: Float, y: Float) {
        val st = pointers.remove(slot) ?: return
        val duration = (System.currentTimeMillis() - st.downAt).coerceIn(25L, 800L)
        val path = Path().apply {
            moveTo(st.startX, st.startY)
            if (kotlin.math.hypot((x - st.startX).toDouble(), (y - st.startY).toDouble()) > 6.0) {
                lineTo(x, y)
            }
        }
        val gesture = GestureDescription.Builder()
            .addStroke(GestureDescription.StrokeDescription(path, 0, duration))
            .build()
        dispatchGesture(gesture, null, null)
    }

    fun performBack() { performGlobalAction(GLOBAL_ACTION_BACK) }
    fun performHome() { performGlobalAction(GLOBAL_ACTION_HOME) }
    fun performRecents() { performGlobalAction(GLOBAL_ACTION_RECENTS) }
}
