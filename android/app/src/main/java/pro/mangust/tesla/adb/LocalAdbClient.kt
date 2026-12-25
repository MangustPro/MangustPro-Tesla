package pro.mangust.tesla.adb

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import pro.mangust.tesla.data.DiagnosticsLog

/**
 * Discovers local Android 12L+ Wireless Debugging ports (_adb-tls-connect._tcp & _adb-tls-pairing._tcp),
 * executes real SPAKE2 Ed25519 pairing, and manages an authenticated ADB-over-TLSv1.3 session.
 */
class LocalAdbClient(private val context: Context) {
    private val nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
    val identity = AdbIdentity(context)
    private val pairingClient = AdbPairingClient(identity)
    private val adbProto = AdbProtocol(identity)

    @Volatile var connectHost: String = "127.0.0.1"; private set
    @Volatile var connectPort: Int = -1; private set
    @Volatile var pairingHost: String = "127.0.0.1"; private set
    @Volatile var pairingPort: Int = -1; private set
    @Volatile var adbAuthorized: Boolean = false; private set
    @Volatile var lastPairError: String = ""; private set

    private var connectListener: NsdManager.DiscoveryListener? = null
    private var pairingListener: NsdManager.DiscoveryListener? = null

    fun startDiscovery(onUpdate: () -> Unit) {
        stopDiscovery()
        connectListener = discover("_adb-tls-connect._tcp") { host, port ->
            connectHost = host
            connectPort = port
            DiagnosticsLog.log("LocalAdb", "Discovered ADB connect endpoint: $host:$port")
            onUpdate()
        }
        pairingListener = discover("_adb-tls-pairing._tcp") { host, port ->
            pairingHost = host
            pairingPort = port
            DiagnosticsLog.log("LocalAdb", "Discovered ADB pairing endpoint: $host:$port")
            onUpdate()
        }
    }

    private fun discover(serviceType: String, onResolved: (String, Int) -> Unit): NsdManager.DiscoveryListener {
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
                        if (info.port > 0) onResolved(host, info.port)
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

    /** Pairs MangustPro's RSA key with Android's wireless adbd using the 6-digit code via SPAKE2. */
    fun pairWithCode(code: String): Boolean {
        val (ok, _) = pairManual(pairingHost, pairingPort, code)
        return ok
    }

    /** Manual or NSD-assisted pairing that returns detailed (success, message) for in-app feedback. */
    fun pairManual(host: String, port: Int, code: String): Pair<Boolean, String> {
        val targetPort = if (port > 0) port else pairingPort
        if (targetPort <= 0) {
            val msg = "Не знайдено порт спарення. Вкажіть порт вручну або відкрийте «Підключити за кодом»."
            lastPairError = msg
            DiagnosticsLog.log("LocalAdb", msg)
            return false to msg
        }
        val hosts = listOf(host.ifBlank { pairingHost }, pairingHost, "127.0.0.1").filter { it.isNotBlank() }.distinct()
        var ok = false
        for (h in hosts) {
            DiagnosticsLog.log("LocalAdb", "Attempting SPAKE2 pairing on $h:$targetPort")
            if (pairingClient.pair(h, targetPort, code)) {
                ok = true
                break
            }
        }
        if (!ok) {
            lastPairError = pairingClient.lastError.ifBlank { "Помилка SPAKE2 ($hosts:$targetPort)" }
            DiagnosticsLog.log("LocalAdb", "SPAKE2 pairing failed across hosts=$hosts port=$targetPort: $lastPairError")
            return false to lastPairError
        }
        lastPairError = ""
        if (connectPort > 0) ensureConnected()
        return true to "Успішно спарено! Бездротовий ADB готовий."
    }

    /** Connects to local adbd over TLSv1.3 using the authorized RSA keypair. */
    fun ensureConnected(): Boolean {
        if (adbProto.isConnected) {
            adbAuthorized = true
            return true
        }
        val port = connectPort
        if (port <= 0) {
            DiagnosticsLog.log("LocalAdb", "No ADB connect port discovered yet")
            return false
        }
        val hosts = listOf(connectHost, "127.0.0.1").distinct()
        for (h in hosts) {
            if (adbProto.connect(h, port)) {
                adbAuthorized = true
                return true
            }
        }
        DiagnosticsLog.log("LocalAdb", "ADB TLS connect failed on hosts=$hosts port=$port")
        adbAuthorized = false
        return false
    }

    fun execPrivilegedShell(command: String): String {
        if (!ensureConnected()) return ""
        return adbProto.shell(command)
    }

    fun spawnShellDisplayProcess(
        socketName: String,
        width: Int,
        height: Int,
        dpi: Int,
        hevc: Boolean,
        bitrateMbps: Int,
    ): Boolean {
        if (!ensureConnected()) return false
        val apkPath = context.applicationInfo.sourceDir
        val cmd = "CLASSPATH='$apkPath' app_process / pro.mangust.tesla.shell.ShellDisplayMain " +
            "$socketName $width $height $dpi ${if (hevc) 1 else 0} $bitrateMbps"
        DiagnosticsLog.log("LocalAdb", "Spawning privileged ShellDisplayMain on UID 2000")
        return adbProto.spawnShell(cmd)
    }

    fun stopDiscovery() {
        connectListener?.let { try { nsd.stopServiceDiscovery(it) } catch (_: Exception) {} }
        pairingListener?.let { try { nsd.stopServiceDiscovery(it) } catch (_: Exception) {} }
        connectListener = null
        pairingListener = null
    }

    fun close() {
        stopDiscovery()
        adbProto.close()
        adbAuthorized = false
    }
}
