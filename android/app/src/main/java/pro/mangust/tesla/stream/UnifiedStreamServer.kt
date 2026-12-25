package pro.mangust.tesla.stream

import android.content.Context
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import pro.mangust.tesla.adb.AdbIdentity
import pro.mangust.tesla.data.DiagnosticsLog
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.math.BigInteger
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import java.security.MessageDigest
import java.util.Base64
import java.util.Date
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

/**
 * Dual-Listener HTTP/WS (port 8080) + HTTPS/WSS TLS (port 8443) Server.
 * - Serves the embedded MangustPro Web Player (assets/player/) directly from the phone
 * - Upgrades /stream to a low-latency binary WebSocket (both ws:// and wss://)
 */
class UnifiedStreamServer(
    private val context: Context,
    private val httpPort: Int,
    private val tlsPort: Int = 8443,
    private val onClientConnected: (ClientSession) -> Unit,
    private val onClientDisconnected: (ClientSession) -> Unit,
    private val onBinaryMessage: (ClientSession, ByteArray) -> Unit,
) {
    private var httpSocket: ServerSocket? = null
    private var tlsSocket: ServerSocket? = null
    private val acceptExec = Executors.newFixedThreadPool(2)
    private val clientExec = Executors.newCachedThreadPool()
    private val clients = CopyOnWriteArrayList<ClientSession>()
    @Volatile private var running = false

    val clientCount: Int get() = clients.size

    fun start() {
        if (running) return
        running = true

        // 1. Plain HTTP + WS listener (instant laptop USB `adb forward` & local hotspot)
        acceptExec.execute {
            try {
                val ss = ServerSocket(httpPort)
                httpSocket = ss
                DiagnosticsLog.log("Server", "HTTP+WS server listening on port $httpPort")
                while (running) {
                    val s = ss.accept()
                    s.tcpNoDelay = true
                    clientExec.execute { handleSocket(s) }
                }
            } catch (e: Exception) {
                if (running) DiagnosticsLog.log("Server", "HTTP server error: ${e.message}")
            }
        }

        // 2. TLS HTTPS + WSS listener (for Tesla browser HTTPS/WSS mode)
        acceptExec.execute {
            try {
                val sslCtx = buildTlsContext()
                val ss = sslCtx.serverSocketFactory.createServerSocket(tlsPort)
                tlsSocket = ss
                DiagnosticsLog.log("Server", "HTTPS+WSS TLS server listening on port $tlsPort")
                while (running) {
                    val s = ss.accept()
                    s.tcpNoDelay = true
                    clientExec.execute { handleSocket(s) }
                }
            } catch (e: Exception) {
                if (running) DiagnosticsLog.log("Server", "TLS server note: ${e.message}")
            }
        }
    }

    private fun buildTlsContext(): SSLContext {
        val id = AdbIdentity(context)
        val now = System.currentTimeMillis()
        val subject = X500Name("CN=mangustpro.local, O=MangustPro")
        val builder = JcaX509v3CertificateBuilder(
            subject,
            BigInteger.valueOf(now),
            Date(now - 86_400_000L),
            Date(now + 5L * 365 * 86_400_000L),
            subject,
            id.keyPair.public
        )
        val sanList = mutableListOf(
            GeneralName(GeneralName.dNSName, "localhost"),
            GeneralName(GeneralName.dNSName, "mangustpro.local"),
            GeneralName(GeneralName.iPAddress, "127.0.0.1"),
            GeneralName(GeneralName.iPAddress, "192.168.43.1"),
            GeneralName(GeneralName.iPAddress, "192.168.137.1"),
        )
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces()
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val ip = addr.hostAddress ?: continue
                        sanList.add(GeneralName(GeneralName.iPAddress, ip))
                    }
                }
            }
        } catch (_: Exception) {}
        val sans = GeneralNames(sanList.toTypedArray())
        builder.addExtension(Extension.subjectAlternativeName, false, sans)
        val signer = JcaContentSignerBuilder("SHA256withRSA").build(id.privateKey)
        val cert = JcaX509CertificateConverter().getCertificate(builder.build(signer))

        val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null, null)
            setKeyEntry("server", id.privateKey, charArrayOf(), arrayOf(cert))
        }
        val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply {
            init(ks, charArrayOf())
        }
        return SSLContext.getInstance("TLS").apply {
            init(kmf.keyManagers, null, null)
        }
    }

    fun broadcastBinary(payload: ByteArray) {
        if (clients.isEmpty()) return
        val frame = buildWsBinaryFrame(payload)
        for (c in clients) c.sendRaw(frame)
    }

    fun stop() {
        running = false
        for (c in clients) c.close()
        clients.clear()
        try { httpSocket?.close() } catch (_: Exception) {}
        try { tlsSocket?.close() } catch (_: Exception) {}
        httpSocket = null
        tlsSocket = null
    }

    private fun handleSocket(socket: Socket) {
        try {
            val input = BufferedInputStream(socket.getInputStream())
            val output = BufferedOutputStream(socket.getOutputStream())
            val reqLine = readLine(input) ?: return
            val parts = reqLine.split(" ")
            if (parts.size < 2) return
            val rawPath = parts[1].substringBefore("?")

            val headers = mutableMapOf<String, String>()
            while (true) {
                val line = readLine(input) ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon > 0) {
                    headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
                }
            }

            val upgrade = headers["upgrade"]?.lowercase()
            val wsKey = headers["sec-websocket-key"]
            if (upgrade == "websocket" && !wsKey.isNullOrEmpty()) {
                handleWebSocket(socket, input, output, wsKey)
            } else {
                serveStaticAsset(output, rawPath)
                socket.close()
            }
        } catch (_: Exception) {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private fun handleWebSocket(
        socket: Socket,
        input: BufferedInputStream,
        output: BufferedOutputStream,
        wsKey: String,
    ) {
        val acceptHash = MessageDigest.getInstance("SHA-1")
            .digest((wsKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray(StandardCharsets.UTF_8))
        val accept = Base64.getEncoder().encodeToString(acceptHash)

        val handshake = "HTTP/1.1 101 Switching Protocols\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Accept: $accept\r\n\r\n"
        output.write(handshake.toByteArray(StandardCharsets.US_ASCII))
        output.flush()

        val session = ClientSession(socket, output)
        clients.add(session)
        DiagnosticsLog.log("Server", "WebSocket client connected (${socket.remoteSocketAddress})")
        onClientConnected(session)

        try {
            while (running && !socket.isClosed) {
                val b0 = input.read()
                if (b0 == -1) break
                val b1 = input.read()
                if (b1 == -1) break

                val opcode = b0 and 0x0F
                val masked = (b1 and 0x80) != 0
                var len = (b1 and 0x7F).toLong()
                if (len == 126L) {
                    len = ((input.read() and 0xFF) shl 8 or (input.read() and 0xFF)).toLong()
                } else if (len == 127L) {
                    len = 0
                    for (i in 0 until 8) len = (len shl 8) or (input.read().toLong() and 0xFF)
                }
                val mask = if (masked) ByteArray(4) { input.read().toByte() } else null
                if (len < 0 || len > 8 * 1024 * 1024) break
                val payload = readExact(input, len.toInt()) ?: break
                if (mask != null) {
                    for (i in payload.indices) {
                        payload[i] = (payload[i].toInt() xor mask[i and 3].toInt()).toByte()
                    }
                }

                when (opcode) {
                    0x8 -> break
                    0x9 -> session.sendRaw(buildWsFrame(0xA, payload))
                    0x1, 0x2 -> onBinaryMessage(session, payload)
                }
            }
        } catch (_: Exception) {
        } finally {
            clients.remove(session)
            session.close()
            onClientDisconnected(session)
            DiagnosticsLog.log("Server", "WebSocket client disconnected")
        }
    }

    private fun serveStaticAsset(output: OutputStream, rawPath: String) {
        val clean = when {
            rawPath == "/" || rawPath.isEmpty() -> "index.html"
            else -> rawPath.trimStart('/').replace("..", "")
        }
        val assetPath = "player/$clean"
        val bytes = try {
            context.assets.open(assetPath).use { it.readBytes() }
        } catch (_: Exception) {
            try {
                context.assets.open("player/index.html").use { it.readBytes() }
            } catch (_: Exception) {
                "<h1>MangustPro Server Active</h1>".toByteArray()
            }
        }
        val mime = when {
            clean.endsWith(".html") -> "text/html; charset=utf-8"
            clean.endsWith(".js") || clean.endsWith(".mjs") -> "application/javascript; charset=utf-8"
            clean.endsWith(".css") -> "text/css; charset=utf-8"
            clean.endsWith(".svg") -> "image/svg+xml"
            clean.endsWith(".png") -> "image/png"
            clean.endsWith(".json") -> "application/json"
            else -> "application/octet-stream"
        }
        val header = "HTTP/1.1 200 OK\r\n" +
            "Content-Type: $mime\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Cache-Control: no-cache\r\n" +
            "Connection: close\r\n\r\n"
        output.write(header.toByteArray(StandardCharsets.US_ASCII))
        output.write(bytes)
        output.flush()
    }

    private fun readLine(input: InputStream): String? {
        val baos = ByteArrayOutputStream()
        var prev = -1
        while (true) {
            val b = input.read()
            if (b == -1) return if (baos.size() == 0) null else baos.toString("UTF-8")
            if (b == '\n'.code) {
                val arr = baos.toByteArray()
                val end = if (arr.isNotEmpty() && prev == '\r'.code) arr.size - 1 else arr.size
                return String(arr, 0, end, StandardCharsets.UTF_8)
            }
            baos.write(b)
            prev = b
        }
    }

    private fun readExact(input: InputStream, size: Int): ByteArray? {
        val buf = ByteArray(size)
        var off = 0
        while (off < size) {
            val n = input.read(buf, off, size - off)
            if (n <= 0) return null
            off += n
        }
        return buf
    }

    private fun buildWsBinaryFrame(payload: ByteArray): ByteArray = buildWsFrame(0x2, payload)

    private fun buildWsFrame(opcode: Int, payload: ByteArray): ByteArray {
        val len = payload.size
        val headerSize = if (len < 126) 2 else if (len < 65536) 4 else 10
        val out = ByteArray(headerSize + len)
        out[0] = (0x80 or (opcode and 0x0F)).toByte()
        when {
            len < 126 -> out[1] = len.toByte()
            len < 65536 -> {
                out[1] = 126.toByte()
                out[2] = (len ushr 8).toByte()
                out[3] = (len and 0xFF).toByte()
            }
            else -> {
                out[1] = 127.toByte()
                val l = len.toLong()
                for (i in 0 until 8) out[2 + i] = ((l ushr (56 - i * 8)) and 0xFF).toByte()
            }
        }
        System.arraycopy(payload, 0, out, headerSize, len)
        return out
    }

    class ClientSession(
        private val socket: Socket,
        private val output: OutputStream,
    ) : StreamClient {
        override val id: String = "ws-" + Integer.toHexString(System.identityHashCode(this))
        private val sendExec = Executors.newSingleThreadExecutor()
        @Volatile private var closed = false

        override fun sendBinary(payload: ByteArray) {
            val len = payload.size
            val headerSize = if (len < 126) 2 else if (len < 65536) 4 else 10
            val frame = ByteArray(headerSize + len)
            frame[0] = 0x82.toByte()
            when {
                len < 126 -> frame[1] = len.toByte()
                len < 65536 -> {
                    frame[1] = 126.toByte()
                    frame[2] = (len ushr 8).toByte()
                    frame[3] = (len and 0xFF).toByte()
                }
                else -> {
                    frame[1] = 127.toByte()
                    val l = len.toLong()
                    for (i in 0 until 8) frame[2 + i] = ((l ushr (56 - i * 8)) and 0xFF).toByte()
                }
            }
            System.arraycopy(payload, 0, frame, headerSize, len)
            sendRaw(frame)
        }

        fun sendRaw(frame: ByteArray) {
            if (closed || socket.isClosed) return
            try {
                sendExec.execute {
                    if (closed || socket.isClosed) return@execute
                    try {
                        output.write(frame)
                        output.flush()
                    } catch (e: Exception) {
                        DiagnosticsLog.log("Server", "WS send error: ${e.javaClass.simpleName}: ${e.message}")
                        close()
                    }
                }
            } catch (_: Exception) {
            }
        }

        fun close() {
            if (closed) return
            closed = true
            try { sendExec.shutdownNow() } catch (_: Exception) {}
            try { socket.close() } catch (_: Exception) {}
        }
    }
}
