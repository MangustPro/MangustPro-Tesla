package pro.mangust.tesla.adb

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput
import pro.mangust.tesla.R
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.stream.StreamingService
import kotlin.concurrent.thread

/**
 * Foreground helper service showing a Direct-Reply notification for entering Android's
 * 6-digit Wireless Debugging pairing code and executing real SPAKE2 Ed25519 pairing.
 */
class PairingService : Service() {
    companion object {
        const val CHANNEL_ID = "mangust_adb_pair"
        const val ACTION_PAIR_CODE = "pro.mangust.tesla.ACTION_PAIR_CODE"
        const val KEY_PAIR_CODE = "pair_code"
    }

    private lateinit var adbClient: LocalAdbClient

    override fun onCreate() {
        super.onCreate()
        adbClient = LocalAdbClient(this)
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Бездротове налагодження", NotificationManager.IMPORTANCE_HIGH)
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_PAIR_CODE) {
            val code = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(KEY_PAIR_CODE)?.toString()?.trim()
            if (!code.isNullOrEmpty()) {
                showNotification("Виконується криптографічне SPAKE2 спарення…")
                thread(isDaemon = true) {
                    val ok = adbClient.pairWithCode(code)
                    DiagnosticsLog.log("PairingService", "SPAKE2 pairing result=$ok")
                    if (ok) {
                        showNotification("Успішно спарено! Незалежний віртуальний дисплей готовий.")
                        StreamingService.instance?.retryShellDisplay()
                    } else {
                        showNotification("Помилка спарення (порт ${adbClient.pairingPort}). Відкрийте «Підключити за кодом» ще раз.")
                    }
                }
            }
            return START_NOT_STICKY
        }

        adbClient.startDiscovery {
            showNotification(
                if (adbClient.pairingPort > 0) "Знайдено порт спарення ${adbClient.pairingPort}. Введіть 6-значний код:"
                else "Відкрийте «Бездротове налагодження → Підключити за кодом»"
            )
        }
        startForeground(102, buildNotification("Пошук порту бездротового налагодження…"))
        return START_NOT_STICKY
    }

    private fun buildNotification(text: String) = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_launcher_mangust)
        .setContentTitle("MangustPro · SPAKE2 ADB")
        .setContentText(text)
        .setOngoing(true)
        .addAction(
            NotificationCompat.Action.Builder(
                R.drawable.ic_launcher_mangust,
                "Ввести 6-значний код",
                PendingIntent.getService(
                    this, 1,
                    Intent(this, PairingService::class.java).setAction(ACTION_PAIR_CODE),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
                )
            ).addRemoteInput(
                RemoteInput.Builder(KEY_PAIR_CODE).setLabel("6-значний код").build()
            ).build()
        )
        .build()

    private fun showNotification(text: String) {
        getSystemService(NotificationManager::class.java).notify(102, buildNotification(text))
    }

    override fun onDestroy() {
        adbClient.close()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
