package pro.mangust.tesla.adb

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import io.github.muntashirakon.adb.AbsAdbConnectionManager
import io.github.muntashirakon.adb.AdbStream
import pro.mangust.tesla.data.DiagnosticsLog
import java.io.ByteArrayOutputStream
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
        setTimeout(10, TimeUnit.SECONDS)
        isThrowOnUnauthorised = true
    }

    override fun getPrivateKey(): PrivateKey = identity.privateKey
    override fun getCertificate(): Certificate = identity.certificate
    override fun getDeviceName(): String = "MangustPro"
}

/**
 * Discovers local Android 12L–16 Wireless Debugging endpoints (_adb-tls-connect._tcp & _adb-tls-pairing._tcp),
 * performs official BoringSSL SPAKE2 pairing via 6-digit code OR 1-second ADB QR scanner (`WIFI:T:ADB;S:...;P:...;;`),
 * and manages an authenticated TLSv1.3 ADB session.
 */
class LocalAdbClient(context: Context) {
    companion object {
        @Volatile var sharedConnectHost: String = "127.0.0.1"
        @Volatile var sharedConnectPort: Int = -1
        @Volatile var sharedPairingHost: String = "127.0.0.1"
        @Volatile var sharedPairingPort: Int = -1
    }

    private val appContext = context.applicationContext
    private val nsd = appContext.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val adbManager = MangustAdbManager.getInstance(appContext)
    val identity: AdbIdentity get() = adbManager.identity

    val connectHost: String get() = sharedConnectHost
    val connectPort: Int get() = sharedConnectPort
    val pairingHost: String get() = sharedPairingHost
    val pairingPort: Int get() = sharedPairingPort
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

            // Automatic 1-second QR pairing intercept when Android scans `WIFI:T:ADB;S:<service>;P:<password>;;`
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

    /**
     * Registers an expected ADB QR session (`WIFI:T:ADB;S:<service>;P:<password>;;`) from Web Player
     * so when the phone's "Pair device with QR code" scanner activates adbd, MangustPro pairs automatically.
     */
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

    /** Pairs MangustPro's RSA identity with Android's wireless adbd using genuine BoringSSL libspake2. */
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
        DiagnosticsLog.log("LocalAdb", "ADB pairing SUCCEEDED on port $targetPort!")
        ensureConnected()
        return true to "Бездротове налагодження успішно спарено!"
    }

    /** Connects to local adbd over TLSv1.3 using the authorized RSA keypair. */
    fun ensureConnected(): Boolean {
        if (adbManager.isConnected) {
            adbAuthorized = true
            return true
        }
        val port = connectPort
        if (port > 0) {
            val hosts = listOf("127.0.0.1", connectHost).distinct()
            for (h in hosts) {
                try {
                    if (adbManager.connect(h, port)) {
                        adbAuthorized = true
                        return true
                    }
                } catch (e: Exception) {
                    DiagnosticsLog.log("LocalAdb", "Connect $h:$port failed: ${e.message}")
                }
            }
        }
        try {
            if (adbManager.connectTls(appContext, 3500L)) {
                adbAuthorized = true
                return true
            }
        } catch (e: Exception) {
            DiagnosticsLog.log("LocalAdb", "connectTls note: ${e.message}")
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
            lastSpawnError = "Не вдалося підключитися до Wireless ADB (перевірте, що «Бездротове налагодження» увімкнено)"
            return false
        }
        try { activeShellStream?.close() } catch (_: Exception) {}
        activeShellStream = null

        val apkPath = appContext.applicationInfo.sourceDir.replace("'", "'\"'\"'")
        val cmd = "CLASSPATH='$apkPath' exec app_process / pro.mangust.tesla.shell.ShellDisplayMain " +
            "$tcpPort $token $width $height $dpi ${if (hevc) 1 else 0} $bitrateMbps 2>&1"
        DiagnosticsLog.log("LocalAdb", "Spawning privileged ShellDisplayMain via libadb on UID 2000 (127.0.0.1:$tcpPort)")
        return try {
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
            true
        } catch (e: Exception) {
            lastSpawnError = "ADB shell spawn error: ${e.message}"
            DiagnosticsLog.log("LocalAdb", lastSpawnError)
            false
        }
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
