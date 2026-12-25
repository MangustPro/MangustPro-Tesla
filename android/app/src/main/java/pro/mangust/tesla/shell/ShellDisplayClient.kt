package pro.mangust.tesla.shell

import org.json.JSONObject
import pro.mangust.tesla.adb.LocalAdbClient
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.stream.Protocol
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.security.SecureRandom
import kotlin.concurrent.thread

/**
 * Manages the SELinux-safe loopback TCP (`127.0.0.1`) IPC bridge between StreamingService
 * and the privileged ShellDisplayMain process running under UID 2000.
 */
class ShellDisplayClient(
    private val adbClient: LocalAdbClient,
    private val settings: SettingsStore,
    private val onPacketFromShell: (ByteArray) -> Unit,
    private val onBridgeEnded: ((String) -> Unit)? = null,
) {
    private var serverSocket: ServerSocket? = null
    private var clientSocket: Socket? = null
    private var outStream: DataOutputStream? = null
    private val outLock = Any()

    @Volatile var active: Boolean = false; private set
    @Volatile var displayId: Int = 0; private set
    @Volatile var lastError: String = ""; private set

    private fun randomToken(): String {
        val bytes = ByteArray(12)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun start(width: Int = 1280, height: Int = 720, onReady: (Boolean, String) -> Unit) {
        stop()
        lastError = ""
        thread(name = "MangustShellBridge", isDaemon = true) {
            var readySent = false
            fun finishReady(ok: Boolean, err: String = "") {
                if (!readySent) {
                    readySent = true
                    if (!ok && err.isNotBlank()) lastError = err
                    onReady(ok, err)
                }
            }

            try {
                val ss = ServerSocket(0, 2, InetAddress.getByName("127.0.0.1")).apply {
                    soTimeout = 15_000
                }
                serverSocket = ss
                val port = ss.localPort
                val token = randomToken()

                val spawned = adbClient.spawnShellDisplayProcess(
                    tcpPort = port,
                    token = token,
                    width = width,
                    height = height,
                    dpi = settings.densityDpi,
                    hevc = settings.hevc && !settings.legacyVideo,
                    bitrateMbps = settings.bitrateMbps,
                )
                if (!spawned) {
                    val err = adbClient.lastSpawnError.ifBlank { "Не вдалося підключитися до Wireless ADB" }
                    ss.close()
                    finishReady(false, err)
                    return@thread
                }

                val sock = ss.accept()
                sock.tcpNoDelay = true
                clientSocket = sock
                val inp = DataInputStream(sock.getInputStream())
                val out = DataOutputStream(sock.getOutputStream())
                outStream = out

                val gotToken = inp.readUTF()
                if (gotToken != token) {
                    sock.close()
                    finishReady(false, "Помилка автентифікації локального моста")
                    return@thread
                }

                // Wait for ShellDisplayMain's initial shell_ready confirmation BEFORE declaring active!
                val firstLen = inp.readInt()
                if (firstLen <= 0 || firstLen > 2 * 1024 * 1024) {
                    finishReady(false, "ShellDisplay закрив з’єднання без відповіді")
                    return@thread
                }
                val firstPkt = ByteArray(firstLen)
                inp.readFully(firstPkt)

                var initOk = false
                var initErr = ""
                if (firstPkt.isNotEmpty() && firstPkt[0] == Protocol.SERVER_JSON && firstPkt.size > 1) {
                    val j = JSONObject(String(firstPkt, 1, firstPkt.size - 1, StandardCharsets.UTF_8))
                    if (j.optString("type") == "shell_ready") {
                        initOk = j.optBoolean("ok", false) && j.optInt("displayId", 0) > 0
                        displayId = j.optInt("displayId", 0)
                        initErr = j.optString("error", "")
                    }
                }

                if (!initOk) {
                    val reason = initErr.ifBlank { "Не вдалося створити незалежний віртуальний дисплей" }
                    DiagnosticsLog.log("ShellBridge", "ShellDisplay init failed: $reason")
                    finishReady(false, reason)
                    return@thread
                }

                active = true
                DiagnosticsLog.log("ShellBridge", "Independent VirtualDisplay active (displayId=$displayId, 127.0.0.1:$port)")
                finishReady(true, "")

                while (active) {
                    val len = inp.readInt()
                    if (len <= 0 || len > 8 * 1024 * 1024) break
                    val data = ByteArray(len)
                    inp.readFully(data)
                    onPacketFromShell(data)
                }
            } catch (e: Exception) {
                val msg = e.message ?: e.javaClass.simpleName
                DiagnosticsLog.log("ShellBridge", "Shell bridge ended: $msg")
                finishReady(false, "Міст віртуального дисплея: $msg")
            } finally {
                val wasActive = active
                stop()
                if (wasActive) onBridgeEnded?.invoke(lastError)
            }
        }
    }

    fun sendToShell(payload: ByteArray): Boolean {
        if (!active) return false
        synchronized(outLock) {
            return try {
                val out = outStream ?: return false
                out.writeInt(payload.size)
                out.write(payload)
                out.flush()
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    fun stop() {
        active = false
        displayId = 0
        try { clientSocket?.close() } catch (_: Exception) {}
        clientSocket = null
        outStream = null
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
    }
}
