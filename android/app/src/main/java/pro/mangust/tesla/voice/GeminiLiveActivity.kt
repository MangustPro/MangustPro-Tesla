package pro.mangust.tesla.voice

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Toast

/**
 * Launches installed Gemini Live (com.google.android.apps.bard) or falls back to system Voice Assistant.
 */
class GeminiLiveActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val geminiIntent = packageManager.getLaunchIntentForPackage("com.google.android.apps.bard")
        if (geminiIntent != null) {
            geminiIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(geminiIntent)
        } else {
            val assist = Intent(Intent.ACTION_VOICE_COMMAND).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                startActivity(assist)
            } catch (_: Exception) {
                Toast.makeText(this, "Встановіть Google Gemini для голосового асистента", Toast.LENGTH_SHORT).show()
            }
        }
        finish()
    }
}
