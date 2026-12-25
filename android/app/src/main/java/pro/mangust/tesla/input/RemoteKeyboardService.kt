package pro.mangust.tesla.input

import android.inputmethodservice.InputMethodService
import android.view.KeyEvent
import pro.mangust.tesla.data.DiagnosticsLog

/**
 * Custom InputMethodService that receives text and key events typed in the Tesla / Laptop browser
 * and commits them directly into the focused Android input field.
 */
class RemoteKeyboardService : InputMethodService() {
    companion object {
        @Volatile var instance: RemoteKeyboardService? = null; private set
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        DiagnosticsLog.log("RemoteKeyboard", "IME service started")
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    fun commitText(text: String) {
        currentInputConnection?.commitText(text, 1)
    }

    fun sendKey(action: Int, keyCode: Int) {
        val ic = currentInputConnection ?: return
        when (action) {
            0 -> ic.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
            1 -> ic.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
            else -> {
                ic.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
                ic.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
            }
        }
    }
}
