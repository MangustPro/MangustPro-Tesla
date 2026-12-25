package pro.mangust.tesla.stream

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.os.BatteryManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Base64
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import pro.mangust.tesla.R
import pro.mangust.tesla.adb.LocalAdbClient
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.drive.MockLocationBridge
import pro.mangust.tesla.input.RemoteKeyboardService
import pro.mangust.tesla.input.TouchService
import pro.mangust.tesla.shell.ShellDisplayClient
import pro.mangust.tesla.tesla.TeslaController
import pro.mangust.tesla.ui.MainActivity
import pro.mangust.tesla.voice.GeminiLiveActivity
import pro.mangust.tesla.voice.WakeWordEngine
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets

/**
 * Core Foreground Service for MangustPro — 100% Independent Virtual Display (ZERO phone screen mirroring!).
 *
 * Unlike screen-mirroring apps, MangustPro NEVER uses MediaProjection to record your phone screen.
 * It creates an isolated secondary Android VirtualDisplay via local Wireless ADB (`ShellDisplayMain`),
 * leaving your physical phone screen completely free while Tesla runs Waze, Maps, Spotify, YouTube,
 * Split-Screen pairs, widgets, notifications, GPS bridge, and Tesla BLE commands.
 */
class StreamingService : Service() {
    companion object {
        const val CHANNEL_ID = "mangust_streaming"
        const val ACTION_START = "pro.mangust.tesla.START_STREAM"
        const val ACTION_STOP = "pro.mangust.tesla.STOP_STREAM"

        @Volatile var instance: StreamingService? = null; private set
        @Volatile var isRunning: Boolean = false; private set
        @Volatile var independentDisplayActive: Boolean = false; private set
        @Volatile var statusMessage: String = "Зупинено"; private set
    }

    private lateinit var settings: SettingsStore
    private lateinit var server: UnifiedStreamServer
    private lateinit var directSignaling: DirectSignalingClient
    private lateinit var locationBridge: MockLocationBridge
    private lateinit var adbClient: LocalAdbClient
    private lateinit var shellClient: ShellDisplayClient
    private lateinit var teslaController: TeslaController
    private lateinit var wakeWord: WakeWordEngine

    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastClientDisconnectAt = 0L

    private val statusTicker = object : Runnable {
        override fun run() {
            if (!isRunning) return
            broadcastPhoneBattery()
            checkAutoStop()
            mainHandler.postDelayed(this, 10_000L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        settings = SettingsStore(this)
        locationBridge = MockLocationBridge(this)
        adbClient = LocalAdbClient(this)
        teslaController = TeslaController(this, settings)
        wakeWord = WakeWordEngine(this) {
            DiagnosticsLog.log("Voice", "Wake word 'Hey Mangust' triggered")
            launchVoiceAssistant()
        }

        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "MangustPro · Віртуальний дисплей", NotificationManager.IMPORTANCE_LOW)
        )

        server = UnifiedStreamServer(
            context = this,
            httpPort = settings.serverPort,
            tlsPort = 8443,
            onClientConnected = { client -> onClientConnected(client) },
            onClientDisconnected = { _ ->
                if (totalClientCount() == 0) lastClientDisconnectAt = System.currentTimeMillis()
                updateNotification("Очікування Tesla / браузера (QR або порт ${settings.serverPort})")
            },
            onBinaryMessage = { client, bytes -> handleClientPacket(client, bytes) }
        )

        directSignaling = DirectSignalingClient(
            context = this,
            settings = settings,
            onClientConnected = { client -> onClientConnected(client) },
            onClientDisconnected = { _ ->
                if (totalClientCount() == 0) lastClientDisconnectAt = System.currentTimeMillis()
                updateNotification("Очікування Tesla / браузера (QR або порт ${settings.serverPort})")
            },
            onBinaryMessage = { client, bytes -> handleClientPacket(client, bytes) }
        )

        shellClient = ShellDisplayClient(adbClient, settings) { pktFromShell ->
            broadcastBinaryPacket(pktFromShell)
        }
    }

    private fun totalClientCount(): Int = server.clientCount + directSignaling.clientCount

    private fun broadcastBinaryPacket(payload: ByteArray) {
        server.broadcastBinary(payload)
        directSignaling.broadcastBinary(payload)
    }

    fun getActiveSignaling(): DirectSignalingClient = directSignaling

    fun getP2pStatus(): String = if (::directSignaling.isInitialized) directSignaling.liveStatus else ""

    fun refreshPairedBrowsers() {
        if (::directSignaling.isInitialized) directSignaling.refreshSubscriptions()
    }

    fun retryShellDisplay() {
        if (!isRunning || shellClient.active) return
        adbClient.startDiscovery {
            startShellIfAdbReady()
        }
        startShellIfAdbReady()
    }

    private fun startShellIfAdbReady() {
        if (!shellClient.active && isRunning && (adbClient.connectPort > 0 || adbClient.ensureConnected())) {
            statusMessage = "Підключення до Wireless ADB (порт ${adbClient.connectPort})…"
            shellClient.start(1280, 720) { ok ->
                independentDisplayActive = ok
                if (ok) {
                    statusMessage = "Окремий віртуальний дисплей активний (телефон вільний!)"
                    DiagnosticsLog.log("Streaming", "Independent VirtualDisplay active on shell UID 2000")
                    updateNotification("Віртуальний дисплей активний · P2P + HTTP:${settings.serverPort}")
                    if (settings.autoHotspot) {
                        shellClient.sendToShell(Protocol.encodeControlJson(JSONObject().put("cmd", "start_hotspot")))
                    }
                    sendJsonToClients(JSONObject().apply {
                        put("type", "shell_ready")
                        put("ok", true)
                        put("displayId", 1)
                    })
                } else {
                    statusMessage = "Увімкніть «Бездротове налагодження» і виконайте спарення в майстрі"
                    updateNotification("Потрібне спарення бездротового налагодження")
                    sendJsonToClients(JSONObject().apply {
                        put("type", "shell_ready")
                        put("ok", false)
                        put("displayId", 0)
                    })
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopEverything()
            stopSelf()
            return START_NOT_STICKY
        }

        startForeground(101, buildNotification("Запуск незалежного віртуального дисплея…"))
        isRunning = true
        lastClientDisconnectAt = System.currentTimeMillis()
        statusMessage = "Пошук локального Wireless ADB…"

        server.start()
        directSignaling.start()

        // Connect to local Wireless Debugging (ADB TLS) and launch TRUE Independent VirtualDisplay
        adbClient.startDiscovery {
            startShellIfAdbReady()
        }
        kotlin.concurrent.thread(isDaemon = true) {
            Thread.sleep(1500)
            if (isRunning && !shellClient.active) startShellIfAdbReady()
        }

        if (settings.wakeWordEnabled) wakeWord.start()
        mainHandler.removeCallbacks(statusTicker)
        mainHandler.post(statusTicker)
        return START_STICKY
    }

    private fun onClientConnected(client: StreamClient) {
        updateNotification("Підключено клієнтів: ${totalClientCount()}")
        client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
            put("type", "shell_ready")
            put("ok", shellClient.active)
            put("displayId", if (shellClient.active) 1 else 0)
        }))
        if (shellClient.active) {
            shellClient.sendToShell(Protocol.encodeControlJson(JSONObject().put("cmd", "request_keyframe")))
            shellClient.sendToShell(Protocol.encodeControlJson(JSONObject().put("cmd", "list_tasks")))
        }
        sendInstalledApps(client)
        broadcastPhoneBattery()
        if (settings.wallpaperDataUrl.isNotBlank()) {
            client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "wallpaper")
                put("dataUrl", settings.wallpaperDataUrl)
            }))
        }
        client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
            put("type", "vehicle")
            put("data", teslaController.getTelemetryJson())
        }))
    }

    fun sendJsonToClients(json: JSONObject) {
        if (!isRunning) return
        broadcastBinaryPacket(Protocol.encodeServerJson(json))
    }

    private fun handleClientPacket(client: StreamClient, data: ByteArray) {
        if (data.isEmpty()) return
        val type = data[0]
        val typeInt = type.toInt() and 0xFF
        val buf = ByteBuffer.wrap(data).order(ByteOrder.BIG_ENDIAN)

        // All display resize, multi-touch, and key events go straight to the Independent VirtualDisplay!
        if (shellClient.active && (
                type == Protocol.RESIZE ||
                (typeInt and 0xF0) == Protocol.TOUCH_DOWN_MASK ||
                (typeInt and 0xF0) == Protocol.TOUCH_UP_MASK ||
                type == Protocol.TOUCH_MOVE_MULTI ||
                type == Protocol.KEY_EVENT
            )
        ) {
            shellClient.sendToShell(data)
            return
        }

        when {
            type == Protocol.KEY_EVENT && data.size >= 4 -> {
                val action = data[1].toInt() and 0xFF
                val keyCode = buf.getShort(2).toInt() and 0xFFFF
                if (keyCode == 4) TouchService.instance?.performBack()
                else RemoteKeyboardService.instance?.sendKey(action, keyCode)
            }
            type == Protocol.TEXT_COMMIT && data.size > 1 -> {
                RemoteKeyboardService.instance?.commitText(String(data, 1, data.size - 1, StandardCharsets.UTF_8))
            }
            type == Protocol.LOCATION && data.size >= 41 && settings.locationBridge -> {
                locationBridge.push(
                    buf.getDouble(1), buf.getDouble(9), buf.getFloat(17),
                    buf.getFloat(21), buf.getFloat(25), buf.getDouble(29), settings.gpsGuard
                )
            }
            type == Protocol.CONTROL_JSON && data.size > 1 -> {
                handleControlJson(client, data, JSONObject(String(data, 1, data.size - 1, StandardCharsets.UTF_8)))
            }
        }
    }

    private fun handleControlJson(client: StreamClient, rawPacket: ByteArray, json: JSONObject) {
        val cmd = json.optString("cmd")
        if (cmd in setOf("request_keyframe", "launch_app", "launch_pair", "split_resize", "focus_task", "close_task", "close_all_tasks")) {
            if (shellClient.active) {
                shellClient.sendToShell(rawPacket)
                if (cmd == "launch_pair") {
                    sendJsonToClients(JSONObject().apply {
                        put("type", "split_state")
                        put("active", true)
                        put("ratio", json.optDouble("ratio", 0.55))
                    })
                }
            } else {
                client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
                    put("type", "shell_required")
                    put("message", "У MangustPro на телефоні натисніть «Спарити» (ADB), увімкніть «Бездротове налагодження» → «Підключити за кодом» і введіть 6 цифр із екрана телефона у сповіщенні MangustPro.")
                }))
            }
            return
        }

        when (cmd) {
            "expect_adb_qr" -> {
                val svc = json.optString("service")
                val pwd = json.optString("password")
                if (svc.isNotBlank() && pwd.isNotBlank()) {
                    adbClient.expectQrPairing(svc, pwd) { ok, msg ->
                        sendJsonToClients(JSONObject().apply {
                            put("type", "adb_pair_result")
                            put("ok", ok)
                            put("message", msg)
                        })
                        if (ok) retryShellDisplay()
                    }
                }
            }
            "launch_voice" -> launchVoiceAssistant()
            "vehicle_command" -> {
                teslaController.executeCommand(json.optString("action")) { ok, message ->
                    client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
                        put("type", "vehicle_result")
                        put("ok", ok)
                        put("message", message)
                    }))
                    client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
                        put("type", "vehicle")
                        put("data", teslaController.getTelemetryJson())
                    }))
                }
            }
        }
    }

    private fun launchVoiceAssistant() {
        startActivity(Intent(this, GeminiLiveActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        sendJsonToClients(JSONObject().apply {
            put("type", "voice_status")
            put("text", "Gemini Live запущено на телефоні")
        })
    }

    private fun sendInstalledApps(client: StreamClient) {
        val pm = packageManager
        val mainIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = pm.queryIntentActivities(mainIntent, PackageManager.MATCH_ALL)
        val seen = HashSet<String>()
        val items = resolved.mapNotNull { ri ->
            val pkg = ri.activityInfo.packageName
            if (pkg == packageName || !seen.add(pkg)) return@mapNotNull null
            val label = ri.loadLabel(pm)?.toString()?.trim().takeUnless { it.isNullOrEmpty() } ?: pkg
            Triple(pkg, label, ri)
        }.sortedBy { it.second.lowercase() }

        val arr = JSONArray()
        for ((pkg, label, ri) in items) {
            val iconB64 = drawableToWebpBase64(ri.loadIcon(pm))
            arr.put(JSONObject().apply {
                put("id", pkg)
                put("name", label)
                if (iconB64 != null) put("icon", iconB64)
            })
        }
        client.sendBinary(Protocol.encodeServerJson(JSONObject().apply {
            put("type", "apps")
            put("items", arr)
        }))
    }

    private fun drawableToWebpBase64(drawable: Drawable): String? = try {
        val size = 72
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        drawable.setBounds(0, 0, size, size)
        drawable.draw(canvas)
        val baos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.WEBP_LOSSY, 75, baos)
        bmp.recycle()
        Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    } catch (_: Exception) { null }

    private fun broadcastPhoneBattery() {
        val intent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
        val pct = (level * 100) / scale
        val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        sendJsonToClients(JSONObject().apply {
            put("type", "phone_status")
            put("battery", pct)
            put("charging", charging)
        })
    }

    private fun checkAutoStop() {
        val mins = settings.autoStopMinutes
        if (mins <= 0 || totalClientCount() > 0) return
        if (System.currentTimeMillis() - lastClientDisconnectAt > mins * 60_000L) {
            stopEverything()
            stopSelf()
        }
    }

    private fun buildNotification(statusText: String) = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_launcher_mangust)
        .setContentTitle("MangustPro")
        .setContentText(statusText)
        .setOngoing(true)
        .setContentIntent(
            PendingIntent.getActivity(
                this, 0, Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        )
        .addAction(
            R.drawable.ic_launcher_mangust,
            "Зупинити",
            PendingIntent.getService(
                this, 2, Intent(this, StreamingService::class.java).setAction(ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        )
        .build()

    private fun updateNotification(statusText: String) {
        getSystemService(NotificationManager::class.java).notify(101, buildNotification(statusText))
    }

    private fun stopEverything() {
        isRunning = false
        independentDisplayActive = false
        statusMessage = "Зупинено"
        mainHandler.removeCallbacks(statusTicker)
        wakeWord.stop()
        shellClient.stop()
        locationBridge.disable()
        adbClient.close()
        if (::directSignaling.isInitialized) directSignaling.stop()
        server.stop()
    }

    override fun onDestroy() {
        stopEverything()
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
