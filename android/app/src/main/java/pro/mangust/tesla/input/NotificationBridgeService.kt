package pro.mangust.tesla.input

import android.app.Notification
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Icon
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import androidx.core.content.ContextCompat
import org.json.JSONObject
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.stream.StreamingService
import java.io.ByteArrayOutputStream

/**
 * Bridges phone notifications & media playback info (including real album art!) to the Tesla Web Player,
 * and auto-starts MangustPro when Tesla Phone Key proximity notification appears.
 */
class NotificationBridgeService : NotificationListenerService() {
    companion object {
        @Volatile var connected: Boolean = false; private set
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        connected = true
        DiagnosticsLog.log("Notifications", "NotificationListenerService connected")
    }

    override fun onListenerDisconnected() {
        connected = false
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val pkg = sbn.packageName ?: return
        if (pkg == packageName) return
        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        if (title.isBlank() && text.isBlank()) return

        val settings = SettingsStore(this)

        // Monitor Tesla Phone Key proximity notification -> actually auto-start StreamingService!
        if (pkg == "com.teslamotors.tesla" && settings.earlyHotspot) {
            val combined = "$title $text"
            if (settings.phoneKeyNearText.isNotBlank() && combined.contains(settings.phoneKeyNearText, ignoreCase = true)) {
                DiagnosticsLog.log("Automation", "Tesla Phone Key near detected: $combined -> auto-starting MangustPro")
                if (!StreamingService.isRunning) {
                    try {
                        val svc = Intent(this, StreamingService::class.java).setAction(StreamingService.ACTION_START)
                        ContextCompat.startForegroundService(this, svc)
                    } catch (e: Exception) {
                        DiagnosticsLog.log("Automation", "Auto-start note: ${e.message}")
                    }
                }
            }
        }

        val service = StreamingService.instance ?: return

        // Detect Media notifications and forward title, artist, and real album art
        if (sbn.notification.category == Notification.CATEGORY_TRANSPORT) {
            val artDataUrl = extractArtDataUrl(sbn.notification)
            service.sendJsonToClients(JSONObject().apply {
                put("type", "media")
                put("title", title)
                put("artist", text)
                if (artDataUrl != null) put("art", artDataUrl)
                put("playing", true)
            })
            return
        }

        if (!settings.forwardNotifications) return
        val appLabel = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) { pkg }

        service.sendJsonToClients(JSONObject().apply {
            put("type", "notification")
            put("app", appLabel)
            put("title", title)
            put("text", text)
            put("muted", settings.muteAlertBanners)
        })
    }

    private fun extractArtDataUrl(n: Notification): String? = try {
        val icon: Icon? = n.getLargeIcon()
        val drawable = icon?.loadDrawable(this) ?: return null
        val size = 96
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        drawable.setBounds(0, 0, size, size)
        drawable.draw(canvas)
        val baos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.WEBP_LOSSY, 72, baos)
        bmp.recycle()
        "data:image/webp;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    } catch (_: Exception) {
        null
    }
}
