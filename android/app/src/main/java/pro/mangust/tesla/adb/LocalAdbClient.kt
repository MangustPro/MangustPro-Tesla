package pro.mangust.tesla.adb

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import io.github.muntashirakon.adb.AbsAdbConnectionManager
import io.github.muntashirakon.adb.AdbStream
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.security.PrivateKey
import java.security.cert.Certificate
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Process-wide ADB Connection Manager backed by MuntashirAkon's `libadb-android` (genuine BoringSSL `libspake2.so`).
 */
class MangustAdbManager private constructor(context: Context) : AbsAdbConnectionManager() {
    companion object {
        @Volatile private var instance: MangustAdbManager? = null

        fun getInstance(context: Context): MangustAdbManager =
            instance ?: synchronized(this) {
                instance ?: MangustAdbManager(context.applicationContext).also { instance = it }
            }
    }

    val identity = AdbIdentity(context.applicationContext)

    init {
        api = Build.VERSION.SDK_INT
        hostAddress = "127.0.0.1"
        setTimeout(8, TimeUnit.SECONDS)
        isThrowOnUnauthorised = true
    }

    override fun getPrivateKey(): PrivateKey = identity.privateKey
    override fun getCertificate(): Certificate = identity.certificate
    override fun getDeviceName(): String = "MangustPro"
}

/**
 * Persistent Local ADB Client (Catsla-grade architecture):
 * 1. Connects instantly (<50ms) to local `127.0.0.1:<tcpipPort>` — works on 4G AND Tesla Hotspot with Wi-Fi OFF!
 * 2. When on Wi-Fi, connects via Wireless Debugging TLSv1.3 (`_adb-tls-connect._tcp`), auto-grants
 *    `WRITE_SECURE_SETTINGS`, and upgrades to persistent loopback `tcpip:<port>` so it survives Wi-Fi OFF / 4G / Hotspot!
 * 3. Supports 1-second ADB QR scanner (`WIFI:T:ADB;S:...;P:...;;`) and 6-digit pairing via genuine BoringSSL `libspake2.so`.
 */
class LocalAdbClient(context: Context) {
    companion object {
        @Volatile var sharedConnectHost: String = "127.0.0.1"
        @Volatile var sharedConnectPort: Int = -1
        @Volatile var sharedPairingHost: String = "127.0.0.1"
        @Volatile var sharedPairingPort: Int = -1
        @Volatile var activeTcpipPort: Int = 0
        private val connectLock = Any()
    }

    private val appContext = context.applicationContext
    private val settings = SettingsStore(appContext)
    private val nsd = appContext.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val adbManager = MangustAdbManager.getInstance(appContext)
    val identity: AdbIdentity get() = adbManager.identity

    val connectHost: String get() = sharedConnectHost
    val connectPort: Int get() = sharedConnectPort
    val pairingHost: String get() = sharedPairingHost
    val pairingPort: Int get() = sharedPairingPort
    val hasPairedBefore: Boolean get() = settings.adbPairedOnce
    @Volatile var adbAuthorized: Boolean = false; private set
    @Volatile var lastPairError: String = ""; private set
    @Volatile var lastSpawnError: String = ""; private set

    @Volatile private var expectedQrService: String = ""
    @Volatile private var expectedQrPassword: String = ""
    @Volatile private var qrExpiresAt: Long = 0L
    @Volatile private var onQrResult: ((Boolean, String) -> Unit)? = null

    private var connectListener: NsdManager.DiscoveryListener? = null
    private var pairingListener: NsdManager.DiscoveryListener? = null
    private var discoveryCallback: (() -> Unit)? = null
    private var activeShellStream: AdbStream? = null

    fun isWifiConnected(): Boolean = try {
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork)
        caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    } catch (_: Exception) {
        false
    }

    private fun hasWriteSecureSettings(): Boolean =
        ContextCompat.checkSelfPermission(appContext, Manifest.permission.WRITE_SECURE_SETTINGS) ==
            PackageManager.PERMISSION_GRANTED

    private fun isUsbDebuggingEnabled(): Boolean = try {
        Settings.Global.getInt(appContext.contentResolver, Settings.Global.ADB_ENABLED, 0) != 0
    } catch (_: Exception) {
        false
    }

    private fun tryEnableDebuggingViaSecureSettings() {
        if (!hasWriteSecureSettings()) return
        try {
            if (!isUsbDebuggingEnabled()) {
                Settings.Global.putInt(appContext.contentResolver, Settings.Global.ADB_ENABLED, 1)
            }
            if (isWifiConnected() && Settings.Global.getInt(appContext.contentResolver, "adb_wifi_enabled", 0) == 0) {
                Settings.Global.putInt(appContext.contentResolver, "adb_wifi_enabled", 1)
                Thread.sleep(700)
            }
        } catch (e: Exception) {
            DiagnosticsLog.log("LocalAdb", "SecureSettings enable note: ${e.message}")
        }
    }

    @SuppressLint("PrivateApi")
    private fun getSystemPropInt(prop: String): Int = try {
        val cls = Class.forName("android.os.SystemProperties")
        val v = cls.getMethod("get", String::class.java, String::class.java).invoke(null, prop, "") as String
        v.trim().toIntOrNull() ?: 0
    } catch (_: Exception) {
        0
    }

    private fun awaitLoopbackPort(port: Int, timeoutMs: Long): Boolean {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress("127.0.0.1", port), 300)
                    return true
                }
            } catch (_: Exception) {
                try { Thread.sleep(150) } catch (_: InterruptedException) { return false }
            }
        }
        return false
    }

    private fun tryConnectLoopbackTcpip(): Boolean {
        val candidates = linkedSetOf<Int>()
        if (activeTcpipPort > 0) candidates.add(activeTcpipPort)
        val prop1 = getSystemPropInt("service.adb.tcp.port")
        if (prop1 > 0) candidates.add(prop1)
        val prop2 = getSystemPropInt("persist.adb.tcp.port")
        if (prop2 > 0) candidates.add(prop2)
        val saved = settings.adbTcpPort
        if (saved > 0) candidates.add(saved)
        // Standard loopback tcpip port (used by Redroid Cloud Android & adb tcpip 5555)
        candidates.add(5555)

        for (p in candidates) {
            if (!awaitLoopbackPort(p, 250)) continue
            try {
                if (adbManager.connect("127.0.0.1", p)) {
                    activeTcpipPort = p
                    settings.adbTcpPort = p
                    settings.adbPairedOnce = true
                    adbAuthorized = true
                    DiagnosticsLog.log("LocalAdb", "Connected via persistent loopback tcpip 127.0.0.1:$p (4G/Hotspot safe!)")
                    return true
                }
            } catch (e: Exception) {
                DiagnosticsLog.log("LocalAdb", "Loopback 127.0.0.1:$p connect note: ${e.message}")
                try { adbManager.disconnect() } catch (_: Exception) {}
            }
        }
        return false
    }

    /**
     * After connecting over Wi-Fi TLS ADB:
     * 1. Self-grants WRITE_SECURE_SETTINGS (persists across reboots).
     * 2. If USB debugging (`adb_enabled`) is ON, switches adbd to a persistent loopback `tcpip:<port>`
     *    so MangustPro keeps working on 4G and Tesla Hotspot even with Wi-Fi completely OFF!
     */
    private fun postTlsConnectedUpgrade() {
        settings.adbPairedOnce = true
        // 1. Grant WRITE_SECURE_SETTINGS once
        if (!hasWriteSecureSettings()) {
            try {
                val st = adbManager.openStream("shell:pm grant ${appContext.packageName} android.permission.WRITE_SECURE_SETTINGS")
                st.openInputStream().readBytes()
                st.close()
                DiagnosticsLog.log("LocalAdb", "Granted WRITE_SECURE_SETTINGS to ${appContext.packageName}")
            } catch (_: Exception) {}
        }

        // 2. Enable adb_enabled if we now hold WRITE_SECURE_SETTINGS
        if (!isUsbDebuggingEnabled() && hasWriteSecureSettings()) {
            try {
                Settings.Global.putInt(appContext.contentResolver, Settings.Global.ADB_ENABLED, 1)
                Thread.sleep(250)
            } catch (_: Exception) {}
        }

        // 3. Upgrade to persistent loopback tcpip:<port> when USB debugging is enabled (exact Catsla trick)
        if (!isUsbDebuggingEnabled()) return
        val existingProp = getSystemPropInt("service.adb.tcp.port")
        if (existingProp > 0 && awaitLoopbackPort(existingProp, 300)) {
            settings.adbTcpPort = existingProp
            activeTcpipPort = existingProp
            return
        }

        val freePort = try {
            ServerSocket(0).use { it.localPort }
        } catch (_: Exception) {
            0
        }
        if (freePort !in 1025..65534) return

        try {
            DiagnosticsLog.log("LocalAdb", "Activating persistent loopback ADB tcpip:$freePort (survives 4G/Hotspot)")
            val st = adbManager.openStream("tcpip:$freePort")
            try { st.openInputStream().read() } catch (_: Exception) {}
            try { st.close() } catch (_: Exception) {}
            try { adbManager.disconnect() } catch (_: Exception) {}

            if (awaitLoopbackPort(freePort, 4500) && adbManager.connect("127.0.0.1", freePort)) {
                activeTcpipPort = freePort
                settings.adbTcpPort = freePort
                adbAuthorized = true
                DiagnosticsLog.log("LocalAdb", "Persistent loopback ADB active on 127.0.0.1:$freePort!")
                return
            }
        } catch (e: Exception) {
            DiagnosticsLog.log("LocalAdb", "tcpip:$freePort handoff note: ${e.message}")
        }

        // Safe fallback: reconnect over TLS immediately so we never leave the session dropped
        try { adbManager.disconnect() } catch (_: Exception) {}
        try {
            if (adbManager.connectTls(appContext, 4500L)) {
                adbAuthorized = true
            }
        } catch (_: Exception) {}
    }

    fun startDiscovery(onUpdate: () -> Unit) {
        discoveryCallback = onUpdate
        stopDiscovery()
        connectListener = discover("_adb-tls-connect._tcp") { _, host, port ->
            sharedConnectHost = host
            sharedConnectPort = port
            DiagnosticsLog.log("LocalAdb", "Discovered ADB connect endpoint: $host:$port")
            onUpdate()
        }
        startPairingDiscovery(onUpdate)
    }

    private fun startPairingDiscovery(onUpdate: () -> Unit) {
        pairingListener?.let { try { nsd.stopServiceDiscovery(it) } catch (_: Exception) {} }
        pairingListener = discover("_adb-tls-pairing._tcp") { serviceName, host, port ->
            sharedPairingHost = host
            sharedPairingPort = port
            DiagnosticsLog.log("LocalAdb", "Discovered ADB pairing endpoint: $serviceName @ $host:$port")

            val wantSvc = expectedQrService
            val wantPwd = expectedQrPassword
            val cb = onQrResult
            if (wantSvc.isNotEmpty() && wantPwd.isNotEmpty() && System.currentTimeMillis() < qrExpiresAt) {
                if (serviceName == wantSvc || serviceName.contains(wantSvc)) {
                    expectedQrService = ""
                    expectedQrPassword = ""
                    onQrResult = null
                    thread(name = "MangustAdbQrPair", isDaemon = true) {
                        val (ok, msg) = pairManual(host, port, wantPwd)
                        cb?.invoke(ok, msg)
                        if (cb == null) onUpdate()
                    }
                    return@discover
                }
            }
            onUpdate()
        }
    }

    fun expectQrPairing(service: String, password: String, onPaired: (Boolean, String) -> Unit) {
        expectedQrService = service.trim()
        expectedQrPassword = password
        qrExpiresAt = System.currentTimeMillis() + 180_000L
        onQrResult = onPaired
        DiagnosticsLog.log("LocalAdb", "Armed ADB QR listener for service=$expectedQrService")
        startPairingDiscovery(discoveryCallback ?: {})
    }

    private fun discover(
        serviceType: String,
        onResolved: (String, String, Int) -> Unit,
    ): NsdManager.DiscoveryListener {
        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(regType: String) {}
            override fun onServiceFound(service: NsdServiceInfo) {
                @Suppress("DEPRECATION")
                nsd.resolveService(service, object : NsdManager.ResolveListener {
                    override fun onResolveFailed(info: NsdServiceInfo, code: Int) {
                        DiagnosticsLog.log("LocalAdb", "Resolve failed for $serviceType code=$code")
                    }

                    override fun onServiceResolved(info: NsdServiceInfo) {
                        val host = info.host?.hostAddress?.takeIf { it.isNotBlank() } ?: "127.0.0.1"
                        if (info.port > 0) onResolved(info.serviceName ?: "", host, info.port)
                    }
                })
            }
            override fun onServiceLost(service: NsdServiceInfo) {}
            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                DiagnosticsLog.log("LocalAdb", "Discovery start failed for $serviceType code=$errorCode")
            }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
        }
        try {
            nsd.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
        } catch (e: Exception) {
            DiagnosticsLog.log("LocalAdb", "NSD discovery error: ${e.message}")
        }
        return listener
    }

    fun pairWithCode(code: String): Boolean {
        val (ok, _) = pairManual(pairingHost, pairingPort, code)
        return ok
    }

    fun pairManual(host: String, port: Int, code: String): Pair<Boolean, String> {
        val cleanCode = code.trim()
        if (cleanCode.isEmpty()) {
            val msg = "Порожній код спарення"
            lastPairError = msg
            return false to msg
        }
        val targetPort = if (port > 0) port else pairingPort
        if (targetPort <= 0) {
            val msg = "Не знайдено порт спарення. Відкрийте «Бездротове налагодження» або зіскануйте QR із сайту."
            lastPairError = msg
            DiagnosticsLog.log("LocalAdb", msg)
            return false to msg
        }

        val hosts = listOf("127.0.0.1", host.ifBlank { pairingHost }, pairingHost)
            .filter { it.isNotBlank() }
            .distinct()
        var lastEx: Exception? = null
        var ok = false
        for (h in hosts) {
            try {
                DiagnosticsLog.log("LocalAdb", "Pairing via libadb-android (libspake2) on $h:$targetPort")
                if (adbManager.pair(h, targetPort, cleanCode)) {
                    ok = true
                    break
                }
            } catch (e: Exception) {
                lastEx = e
                DiagnosticsLog.log("LocalAdb", "Pair attempt failed on $h:$targetPort: ${e.javaClass.simpleName}: ${e.message}")
            }
        }

        if (!ok) {
            val reason = lastEx?.let { "${it.javaClass.simpleName}: ${it.message}" } ?: "Код не підійшов"
            lastPairError = "Помилка спарення (порт $targetPort): $reason"
            return false to lastPairError
        }

        lastPairError = ""
        settings.adbPairedOnce = true
        DiagnosticsLog.log("LocalAdb", "ADB pairing SUCCEEDED on port $targetPort!")
        ensureConnected(forceReconnect = true)
        return true to "Бездротове налагодження успішно спарено!"
    }

    /** Connects to local adbd: fast loopback tcpip first (works on 4G/Hotspot), then Wireless TLSv1.3. */
    fun ensureConnected(forceReconnect: Boolean = false): Boolean = synchronized(connectLock) {
        if (!forceReconnect && adbManager.isConnected) {
            adbAuthorized = true
            return true
        }
        if (forceReconnect) {
            try { adbManager.disconnect() } catch (_: Exception) {}
        }

        // 1. Instant loopback tcpip (works on 4G, Tesla Hotspot, and Wi-Fi OFF!)
        if (tryConnectLoopbackTcpip()) return true

        // 2. Auto re-enable Wireless Debugging if we hold WRITE_SECURE_SETTINGS and Wi-Fi is ON
        tryEnableDebuggingViaSecureSettings()

        // 3. Connect to discovered Wireless ADB TLS port
        val port = connectPort
        if (port > 0) {
            val hosts = listOf("127.0.0.1", connectHost).distinct()
            for (h in hosts) {
                try {
                    if (adbManager.connect(h, port)) {
                        adbAuthorized = true
                        postTlsConnectedUpgrade()
                        return true
                    }
                } catch (e: Exception) {
                    DiagnosticsLog.log("LocalAdb", "Connect $h:$port failed: ${e.message}")
                    try { adbManager.disconnect() } catch (_: Exception) {}
                }
            }
        }

        // 4. Built-in libadb TLS mDNS discovery (only when Wi-Fi is connected)
        if (isWifiConnected()) {
            try {
                if (adbManager.connectTls(appContext, 5000L)) {
                    adbAuthorized = true
                    postTlsConnectedUpgrade()
                    return true
                }
            } catch (e: Exception) {
                DiagnosticsLog.log("LocalAdb", "connectTls note: ${e.message}")
            }
        }

        adbAuthorized = false
        return false
    }

    fun execPrivilegedShell(command: String): String {
        if (!ensureConnected()) return ""
        return try {
            val stream = adbManager.openStream("shell:$command")
            val inp = stream.openInputStream()
            val baos = ByteArrayOutputStream()
            val buf = ByteArray(4096)
            while (true) {
                val n = inp.read(buf)
                if (n <= 0) break
                baos.write(buf, 0, n)
            }
            stream.close()
            String(baos.toByteArray(), StandardCharsets.UTF_8)
        } catch (e: Exception) {
            DiagnosticsLog.log("LocalAdb", "Shell exec failed: ${e.message}")
            ""
        }
    }

    fun spawnShellDisplayProcess(
        tcpPort: Int,
        token: String,
        width: Int,
        height: Int,
        dpi: Int,
        hevc: Boolean,
        bitrateMbps: Int,
    ): Boolean {
        lastSpawnError = ""
        if (!ensureConnected()) {
            lastSpawnError = if (!isWifiConnected() && hasPairedBefore) {
                "Телефон на 4G без Wi-Fi: увімкніть Wi-Fi на 3 с (або «Налагодження через USB» один раз для роботи на 4G/Hotspot)"
            } else {
                "Не вдалося підключитися до Wireless ADB (перевірте, що «Бездротове налагодження» увімкнено)"
            }
            return false
        }
        try { activeShellStream?.close() } catch (_: Exception) {}
        activeShellStream = null

        val apkPath = appContext.applicationInfo.sourceDir.replace("'", "'\"'\"'")
        val cmd = "pkill -f pro.mangust.tesla.shell.ShellDisplayMain 2>/dev/null || true; " +
            "CLASSPATH='$apkPath' exec app_process / pro.mangust.tesla.shell.ShellDisplayMain " +
            "$tcpPort $token $width $height $dpi ${if (hevc) 1 else 0} $bitrateMbps 2>&1"
        DiagnosticsLog.log("LocalAdb", "Spawning privileged ShellDisplayMain via libadb on UID 2000 (127.0.0.1:$tcpPort)")

        for (attempt in 0..1) {
            try {
                val stream = adbManager.openStream("shell:$cmd")
                activeShellStream = stream
                thread(name = "MangustAdbShellDrain", isDaemon = true) {
                    try {
                        val reader = stream.openInputStream().bufferedReader()
                        while (true) {
                            val line = reader.readLine() ?: break
                            if (line.isNotBlank()) DiagnosticsLog.log("ShellDisplay", line)
                        }
                    } catch (_: Exception) {}
                }
                return true
            } catch (e: Exception) {
                DiagnosticsLog.log("LocalAdb", "Spawn attempt $attempt failed: ${e.message}")
                if (attempt == 0 && ensureConnected(forceReconnect = true)) {
                    continue
                }
                lastSpawnError = "ADB shell spawn error: ${e.message}"
                return false
            }
        }
        return false
    }

    fun stopDiscovery() {
        connectListener?.let { try { nsd.stopServiceDiscovery(it) } catch (_: Exception) {} }
        pairingListener?.let { try { nsd.stopServiceDiscovery(it) } catch (_: Exception) {} }
        connectListener = null
        pairingListener = null
    }

    fun close() {
        stopDiscovery()
        try { activeShellStream?.close() } catch (_: Exception) {}
        activeShellStream = null
        try { adbManager.disconnect() } catch (_: Exception) {}
        adbAuthorized = false
    }
}
