package pro.mangust.tesla.adb

import org.conscrypt.Conscrypt
import pro.mangust.tesla.data.DiagnosticsLog
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyStore
import java.security.cert.X509Certificate
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

/**
 * Native ADB-over-TLSv1.3 wire protocol client (A_CNXN / A_OPEN / A_OKAY / A_WRTE / A_CLSE).
 * Connects directly to Android's local adbd wireless debugging port (127.0.0.1:<connectPort>)
 * and executes privileged UID 2000 (shell) commands without root.
 */
class AdbProtocol(private val identity: AdbIdentity) {
    companion object {
        private const val A_CNXN = 0x4E584E43 // "CNXN"
        private const val A_OPEN = 0x4E45504F // "OPEN"
        private const val A_OKAY = 0x59414B4F // "OKAY"
        private const val A_CLSE = 0x45534C43 // "CLSE"
        private const val A_WRTE = 0x45545257 // "WRTE"
        private const val A_VERSION = 0x01000001
        private const val MAX_DATA = 256 * 1024
    }

    private var socket: SSLSocket? = null
    private var input: DataInputStream? = null
    private var output: DataOutputStream? = null
    private val nextLocalId = AtomicInteger(1)
    private val ioLock = Any()

    val isConnected: Boolean get() = socket?.isConnected == true && socket?.isClosed == false

    fun connect(host: String, port: Int): Boolean {
        close()
        return try {
            val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
                load(null, null)
                setKeyEntry("adb", identity.privateKey, charArrayOf(), arrayOf(identity.certificate))
            }
            val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply {
                init(ks, charArrayOf())
            }
            val trustAll = arrayOf<TrustManager>(object : X509TrustManager {
                override fun checkClientTrusted(c: Array<X509Certificate>, a: String) {}
                override fun checkServerTrusted(c: Array<X509Certificate>, a: String) {}
                override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            })
            val sslCtx = SSLContext.getInstance("TLSv1.3", Conscrypt.newProvider()).apply {
                init(kmf.keyManagers, trustAll, null)
            }
            val s = sslCtx.socketFactory.createSocket() as SSLSocket
            s.connect(InetSocketAddress(host, port), 4000)
            s.soTimeout = 10_000
            s.startHandshake()

            val inp = DataInputStream(s.inputStream)
            val out = DataOutputStream(s.outputStream)
            socket = s
            input = inp
            output = out

            // Send CNXN banner
            val banner = "host::features=shell_v2,cmd\u0000".toByteArray(Charsets.UTF_8)
            writePacket(out, A_CNXN, A_VERSION, MAX_DATA, banner)
            val reply = readPacket(inp)
            val ok = reply.cmd == A_CNXN
            DiagnosticsLog.log("AdbProto", "CNXN on $host:$port -> ok=$ok (${String(reply.data)})")
            if (!ok) close()
            ok
        } catch (e: Exception) {
            DiagnosticsLog.log("AdbProto", "Connect failed on $host:$port: ${e.message}")
            close()
            false
        }
    }

    /** Runs a privileged shell command synchronously and returns stdout. */
    fun shell(command: String): String = synchronized(ioLock) {
        val inp = input ?: return ""
        val out = output ?: return ""
        val localId = nextLocalId.getAndIncrement()
        val dest = "shell:$command\u0000".toByteArray(Charsets.UTF_8)
        writePacket(out, A_OPEN, localId, 0, dest)

        var remoteId = 0
        val baos = ByteArrayOutputStream()
        while (true) {
            val pkt = readPacket(inp)
            when (pkt.cmd) {
                A_OKAY -> if (pkt.arg1 == localId) remoteId = pkt.arg0
                A_WRTE -> {
                    if (pkt.arg1 == localId) {
                        baos.write(pkt.data)
                        writePacket(out, A_OKAY, localId, pkt.arg0, ByteArray(0))
                    }
                }
                A_CLSE -> {
                    if (pkt.arg1 == localId) {
                        if (remoteId != 0) writePacket(out, A_CLSE, localId, remoteId, ByteArray(0))
                        break
                    }
                }
            }
        }
        baos.toString("UTF-8").trim()
    }

    /** Launches a long-running background shell command (e.g. app_process ShellDisplayMain) without blocking. */
    fun spawnShell(command: String): Boolean = synchronized(ioLock) {
        val inp = input ?: return false
        val out = output ?: return false
        return try {
            val localId = nextLocalId.getAndIncrement()
            val dest = "shell:$command\u0000".toByteArray(Charsets.UTF_8)
            writePacket(out, A_OPEN, localId, 0, dest)
            val pkt = readPacket(inp)
            pkt.cmd == A_OKAY
        } catch (e: Exception) {
            DiagnosticsLog.log("AdbProto", "spawnShell error: ${e.message}")
            false
        }
    }

    private data class Packet(val cmd: Int, val arg0: Int, val arg1: Int, val data: ByteArray)

    private fun writePacket(out: DataOutputStream, cmd: Int, arg0: Int, arg1: Int, data: ByteArray) {
        var crc = 0
        for (b in data) crc += (b.toInt() and 0xFF)
        val hdr = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
        hdr.putInt(cmd)
        hdr.putInt(arg0)
        hdr.putInt(arg1)
        hdr.putInt(data.size)
        hdr.putInt(crc)
        hdr.putInt(cmd xor -1)
        out.write(hdr.array())
        if (data.isNotEmpty()) out.write(data)
        out.flush()
    }

    private fun readPacket(inp: DataInputStream): Packet {
        val hdr = ByteArray(24)
        inp.readFully(hdr)
        val buf = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN)
        val cmd = buf.int
        val arg0 = buf.int
        val arg1 = buf.int
        val len = buf.int
        buf.int // crc
        buf.int // magic
        val data = if (len > 0) ByteArray(len).also { inp.readFully(it) } else ByteArray(0)
        return Packet(cmd, arg0, arg1, data)
    }

    fun close() {
        try { socket?.close() } catch (_: Exception) {}
        socket = null
        input = null
        output = null
    }
}
