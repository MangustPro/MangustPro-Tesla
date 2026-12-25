package pro.mangust.tesla.shell

import android.net.LocalServerSocket
import android.net.LocalSocket
import pro.mangust.tesla.adb.LocalAdbClient
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import java.io.DataInputStream
import java.io.DataOutputStream
import kotlin.concurrent.thread

/**
 * Manages the LocalServerSocket IPC bridge between StreamingService and the privileged
 * ShellDisplayMain process running under UID 2000 (independent VirtualDisplay + Input + Split-Screen).
 */
class ShellDisplayClient(
    private val adbClient: LocalAdbClient,
    private val settings: SettingsStore,
    private val onPacketFromShell: (ByteArray) -> Unit,
) {
    private var serverSocket: LocalServerSocket? = null
    private var clientSocket: LocalSocket? = null
    private var outStream: DataOutputStream? = null
    private val outLock = Any()

    @Volatile var active: Boolean = false; private set

    fun start(width: Int = 1280, height: Int = 720, onReady: (Boolean) -> Unit) {
        stop()
        thread(name = "MangustShellBridge", isDaemon = true) {
            val socketName = "mangustpro_vd_${System.currentTimeMillis() % 100000}"
            try {
                val ss = LocalServerSocket(socketName)
                serverSocket = ss

                val spawned = adbClient.spawnShellDisplayProcess(
                    socketName = socketName,
                    width = width,
                    height = height,
                    dpi = settings.densityDpi,
                    hevc = settings.hevc && !settings.legacyVideo,
                    bitrateMbps = settings.bitrateMbps,
                )
                if (!spawned) {
                    ss.close()
                    onReady(false)
                    return@thread
                }

                val sock = ss.accept()
                clientSocket = sock
                val inp = DataInputStream(sock.inputStream)
                outStream = DataOutputStream(sock.outputStream)
                active = true
                DiagnosticsLog.log("ShellBridge", "Independent VirtualDisplay shell process connected!")
                onReady(true)

                while (active) {
                    val len = inp.readInt()
                    if (len <= 0 || len > 8 * 1024 * 1024) break
                    val data = ByteArray(len)
                    inp.readFully(data)
                    onPacketFromShell(data)
                }
            } catch (e: Exception) {
                DiagnosticsLog.log("ShellBridge", "Shell bridge ended: ${e.message}")
                if (!active) onReady(false)
            } finally {
                stop()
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
        try { clientSocket?.close() } catch (_: Exception) {}
        clientSocket = null
        outStream = null
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
    }
}
