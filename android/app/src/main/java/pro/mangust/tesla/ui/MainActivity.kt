package pro.mangust.tesla.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import pro.mangust.tesla.adb.LocalAdbClient
import pro.mangust.tesla.adb.PairingService
import pro.mangust.tesla.dashboard.DashboardActivity
import pro.mangust.tesla.data.AppUpdater
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.input.NotificationBridgeService
import pro.mangust.tesla.input.RemoteKeyboardService
import pro.mangust.tesla.input.TouchService
import pro.mangust.tesla.stream.DirectSignalingClient
import pro.mangust.tesla.stream.StreamingService
import pro.mangust.tesla.tesla.TeslaController
import pro.mangust.tesla.voice.WakeWordEngine
import java.net.Inet4Address
import java.net.NetworkInterface
import kotlin.concurrent.thread

/**
 * MangustPro Phone App — Main Activity & Full Native Bridge.
 * Zero subscriptions, zero paywalls, 100% free & autonomous.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var settings: SettingsStore
    private lateinit var tesla: TeslaController
    private lateinit var adbClient: LocalAdbClient
    private val bridge = MangustBridge()
    @Volatile private var adbPairStatus: String = ""
    @Volatile private var browserPairStatus: String = ""

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ -> notifyUiRefresh() }

    private val wallpaperPicker = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            try {
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null && bytes.size < 4 * 1024 * 1024) {
                    val dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
                    settings.wallpaperDataUrl = dataUrl
                    StreamingService.instance?.sendJsonToClients(JSONObject().apply {
                        put("type", "wallpaper")
                        put("dataUrl", dataUrl)
                    })
                    Toast.makeText(this, "Шпалери збережено та синхронізовано!", Toast.LENGTH_SHORT).show()
                }
            } catch (e: Exception) {
                Toast.makeText(this, "Помилка читання фото: ${e.message}", Toast.LENGTH_SHORT).show()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#080A0F")
        window.navigationBarColor = Color.parseColor("#0C1018")
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        settings = SettingsStore(this)
        tesla = TeslaController(this, settings)
        adbClient = LocalAdbClient(this)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#080A0F"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = true
            addJavascriptInterface(bridge, "MangustNative")
            loadUrl("file:///android_asset/phone/index.html")
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#080A0F"))
            addView(
                webView,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val sys = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(sys.left, sys.top, sys.right, sys.bottom)
            insets
        }
        setContentView(root)
        ViewCompat.requestApplyInsets(root)

        requestRuntimePermissions()
        AppUpdater.checkLatest(this) { _, _ -> notifyUiRefresh() }
        handleDeepLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "mangustpro") return
        when (data.host) {
            "pair" -> {
                val code = data.getQueryParameter("code")?.filter { it.isDigit() } ?: ""
                if (code.length == 6) {
                    bridge.pairBrowserCode(code)
                }
            }
            "config" -> {
                val turn = data.getQueryParameter("turn")?.trim()
                if (!turn.isNullOrBlank()) {
                    settings.turnServerUrl = turn
                    DiagnosticsLog.log("Config", "Configured custom TURN server via deep link")
                }
                val start = data.getQueryParameter("autostart")
                if (start == "1" && !StreamingService.isRunning) {
                    bridge.startStreaming()
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        adbClient.startDiscovery { notifyUiRefresh() }
    }

    override fun onStop() {
        adbClient.stopDiscovery()
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        notifyUiRefresh()
    }

    private fun requestRuntimePermissions() {
        val perms = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.BLUETOOTH_SCAN,
        )
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        permissionLauncher.launch(perms.toTypedArray())
    }

    private fun notifyUiRefresh() {
        runOnUiThread {
            webView.evaluateJavascript("window.refreshState && window.refreshState();", null)
        }
    }

    private fun getLocalIpAddress(): String {
        return try {
            val ifaces = NetworkInterface.getNetworkInterfaces()
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val ip = addr.hostAddress ?: continue
                        if (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) return ip
                    }
                }
            }
            "192.168.43.1"
        } catch (_: Exception) { "192.168.43.1" }
    }

    inner class MangustBridge {
        @JavascriptInterface
        fun getState(): String {
            val ip = getLocalIpAddress()
            return JSONObject().apply {
                put("running", StreamingService.isRunning)
                put("independentDisplay", StreamingService.independentDisplayActive)
                put("statusMessage", StreamingService.statusMessage)
                put("pairingPort", adbClient.pairingPort)
                put("connectPort", adbClient.connectPort)
                put("adbPairStatus", adbPairStatus.ifBlank { adbClient.lastPairError })
                put("browserPairStatus", browserPairStatus)
                put("p2pStatus", StreamingService.instance?.getP2pStatus() ?: "")
                put("pairedCount", settings.getPairedBrowsers().size)
                put("port", settings.serverPort)
                put("localIp", ip)
                put("playerUrl", "http://$ip:${settings.serverPort}")
                put("tlsUrl", "https://$ip:8443")
                put("usbCmd", "adb forward tcp:${settings.serverPort} tcp:${settings.serverPort}")
                put("accessibilityReady", TouchService.instance != null)
                put("imeReady", RemoteKeyboardService.instance != null)
                put("notifReady", NotificationBridgeService.connected)
                put("voskModelReady", WakeWordEngine.hasOfflineModel(this@MainActivity))
                put("versionName", AppUpdater.currentVersionName(this@MainActivity))
                put("update", JSONObject().apply {
                    put("downloading", AppUpdater.downloading)
                    put("progress", AppUpdater.progressPct)
                    put("status", AppUpdater.statusText)
                    AppUpdater.lastInfo?.let { put("info", it.toJson()) }
                })
                put("settings", settings.toJson())
                put("tesla", tesla.getTelemetryJson())
                put("batteryHistory", tesla.batteryDb.recentSamples(40))
            }.toString()
        }

        @JavascriptInterface
        fun startStreaming() = runOnUiThread {
            // ZERO MediaProjection screen mirroring! Starts pure Independent Virtual Display via Wireless ADB.
            val svc = Intent(this@MainActivity, StreamingService::class.java)
                .setAction(StreamingService.ACTION_START)
            ContextCompat.startForegroundService(this@MainActivity, svc)
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun stopStreaming() = runOnUiThread {
            startService(Intent(this@MainActivity, StreamingService::class.java).setAction(StreamingService.ACTION_STOP))
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun saveSettings(jsonStr: String) {
            try { settings.applyJson(JSONObject(jsonStr)) } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun resetSettings() = runOnUiThread {
            settings.resetAll()
            Toast.makeText(this@MainActivity, "Налаштування скинуто", Toast.LENGTH_SHORT).show()
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun startAdbPairing() = runOnUiThread {
            ContextCompat.startForegroundService(this@MainActivity, Intent(this@MainActivity, PairingService::class.java))
            openDevOptions()
        }

        @JavascriptInterface
        fun pairBrowserCode(code: String) {
            val clean = code.filter { it.isDigit() }
            if (clean.length != 6) {
                browserPairStatus = "Введіть рівно 6 цифр коду з браузера"
                runOnUiThread {
                    Toast.makeText(this@MainActivity, browserPairStatus, Toast.LENGTH_SHORT).show()
                    notifyUiRefresh()
                }
                return
            }
            if (!StreamingService.isRunning) startStreaming()
            browserPairStatus = "Підключення браузера ($clean)…"
            notifyUiRefresh()
            DirectSignalingClient.pairOneShot(
                settings = settings,
                rawCode = clean,
                activeClient = StreamingService.instance?.getActiveSignaling(),
            ) { ok, msg ->
                browserPairStatus = msg
                runOnUiThread {
                    StreamingService.instance?.refreshPairedBrowsers()
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun clearPairedBrowsers() = runOnUiThread {
            settings.clearPairedBrowsers()
            StreamingService.instance?.refreshPairedBrowsers()
            browserPairStatus = "Збережені браузери скинуто"
            Toast.makeText(this@MainActivity, browserPairStatus, Toast.LENGTH_SHORT).show()
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun pairAdbManual(portStr: String, code: String) {
            val cleanCode = code.trim()
            val port = portStr.trim().toIntOrNull() ?: 0
            if (cleanCode.length != 6) {
                adbPairStatus = "Введіть рівно 6 цифр коду спарення"
                runOnUiThread {
                    Toast.makeText(this@MainActivity, adbPairStatus, Toast.LENGTH_SHORT).show()
                    notifyUiRefresh()
                }
                return
            }
            adbPairStatus = "Виконується криптографічне SPAKE2 спарення…"
            notifyUiRefresh()
            thread(isDaemon = true) {
                val (ok, msg) = adbClient.pairManual(adbClient.pairingHost, port, cleanCode)
                adbPairStatus = msg
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                    if (ok && StreamingService.isRunning) {
                        StreamingService.instance?.retryShellDisplay() ?: run {
                            val svc = Intent(this@MainActivity, StreamingService::class.java)
                                .setAction(StreamingService.ACTION_START)
                            ContextCompat.startForegroundService(this@MainActivity, svc)
                        }
                    }
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun openDevOptions() = runOnUiThread {
            try { startActivity(Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)) }
            catch (_: Exception) { startActivity(Intent(Settings.ACTION_SETTINGS)) }
        }

        @JavascriptInterface fun openAccessibility() = runOnUiThread { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        @JavascriptInterface fun openImeSettings() = runOnUiThread { startActivity(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)) }
        @JavascriptInterface fun openNotificationAccess() = runOnUiThread { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        @JavascriptInterface fun openHotspotSettings() = runOnUiThread {
            try { startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS)) } catch (_: Exception) { startActivity(Intent(Settings.ACTION_SETTINGS)) }
        }
        @JavascriptInterface fun pickWallpaper() = runOnUiThread { wallpaperPicker.launch("image/*") }
        @JavascriptInterface fun openDashboard() = runOnUiThread { startActivity(Intent(this@MainActivity, DashboardActivity::class.java)) }
        @JavascriptInterface fun openSaver() = runOnUiThread { startActivity(Intent(this@MainActivity, IdleScreenActivity::class.java)) }

        @JavascriptInterface
        fun scanTeslaBle() = runOnUiThread {
            tesla.scanAndConnectBle { msg ->
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun enrollTeslaPhoneKey() = runOnUiThread {
            tesla.enrollPhoneKeyWithNfc { msg ->
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun deleteTeslaKey() = runOnUiThread {
            tesla.deleteKey()
            Toast.makeText(this@MainActivity, "Ключ Tesla видалено з телефона", Toast.LENGTH_SHORT).show()
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun sendTeslaCommand(action: String) {
            tesla.executeCommand(action) { _, msg ->
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun clearBatteryHistory() = runOnUiThread {
            tesla.batteryDb.clearAll()
            Toast.makeText(this@MainActivity, "Історію батареї очищено", Toast.LENGTH_SHORT).show()
            notifyUiRefresh()
        }

        @JavascriptInterface
        fun downloadVoskModel(lang: String) {
            WakeWordEngine.downloadOfflineModel(this@MainActivity, lang) { msg ->
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun checkForUpdates() {
            AppUpdater.checkLatest(this@MainActivity) { info, err ->
                runOnUiThread {
                    val msg = err ?: if (info?.available == true) "Доступне оновлення v${info.latestVersion}!" else "У вас остання версія v${info?.currentVersion ?: "1.0.0"}"
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
                    notifyUiRefresh()
                }
            }
        }

        @JavascriptInterface
        fun installUpdate() {
            AppUpdater.downloadAndInstall(
                context = this@MainActivity,
                onProgress = { _, _ -> notifyUiRefresh() },
                onError = { msg ->
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
                        notifyUiRefresh()
                    }
                }
            )
        }

        @JavascriptInterface
        fun exportDiagnostics() = runOnUiThread {
            val zip = DiagnosticsLog.exportZip(this@MainActivity, settings.toJson().toString(2))
            val uri = FileProvider.getUriForFile(this@MainActivity, "pro.mangust.tesla.exports", zip)
            val share = Intent(Intent.ACTION_SEND).apply {
                type = "application/zip"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(share, "Зберегти діагностику MangustPro"))
        }
    }
}
