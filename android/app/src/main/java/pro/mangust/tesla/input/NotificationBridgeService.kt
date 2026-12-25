package pro.mangust.tesla.input

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.stream.StreamingService

/**
 * Bridges phone notifications & media playback info to the Tesla Web Player,
 * and watches Tesla App Phone-Key notifications for early hotspot automation.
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

        // Monitor Tesla Phone Key proximity notification for early automation
        if (pkg == "com.teslamotors.tesla" && settings.earlyHotspot) {
            val combined = "$title $text"
            if (settings.phoneKeyNearText.isNotBlank() && combined.contains(settings.phoneKeyNearText, ignoreCase = true)) {
                DiagnosticsLog.log("Automation", "Tesla Phone Key near detected: $combined")
            }
        }

        val service = StreamingService.instance ?: return

        // Detect Media notifications and update floating music player
        if (sbn.notification.category == Notification.CATEGORY_TRANSPORT) {
            service.sendJsonToClients(JSONObject().apply {
                put("type", "media")
                put("title", title)
                put("artist", text)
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
}
