package pro.mangust.tesla.stream

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.util.Base64
import org.java_websocket.client.WebSocketClient
import org.java_websocket.drafts.Draft_6455
import org.java_websocket.handshake.ServerHandshake
import org.java_websocket.protocols.IProtocol
import org.java_websocket.protocols.Protocol as WsProtocol
import org.json.JSONObject
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.URI
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Zero-Config E2E Encrypted WebRTC Signaling Client (100% free, zero paid servers).
 *
 * Uses redundant free public WSS MQTT brokers (HiveMQ + EMQX) solely to exchange tiny
 * AES-256-GCM encrypted WebRTC SDP Offer/Answer packets under SHA-256 derived topics.
 * Actual screen/audio/touch traffic streams directly over local Wi-Fi / Hotspot WebRTC UDP P2P
 * via Pion WebRTC v4 (`NativeRtcBridge`).
 */
class DirectSignalingClient(
    private val context: Context,
    private val settings: SettingsStore,
    private val onClientConnected: (StreamClient) -> Unit,
    private val onClientDisconnected: (StreamClient) -> Unit,
    private val onBinaryMessage: (StreamClient, ByteArray) -> Unit,
) {
    companion object {
        private val BROKERS = listOf(
            "wss://broker.hivemq.com:8884/mqtt",
            "wss://broker.emqx.io:8084/mqtt",
        )
        private val rng = SecureRandom()

        fun generateHexSecret(): String {
            val bytes = ByteArray(32)
            rng.nextBytes(bytes)
            return bytes.joinToString("") { "%02x".format(it) }
        }

        fun deriveTopic(secret: String, channel: String): String {
            val hash = MessageDigest.getInstance("SHA-256")
                .digest(("mangustpro-topic-v1:$secret").toByteArray(StandardCharsets.UTF_8))
            val hex32 = hash.take(16).joinToString("") { "%02x".format(it) }
            return "mangustpro/v1/$hex32/$channel"
        }

        private fun deriveAesKey(secret: String): SecretKeySpec {
            val hash = MessageDigest.getInstance("SHA-256")
                .digest(("mangustpro-aes-v1:$secret").toByteArray(StandardCharsets.UTF_8))
            return SecretKeySpec(hash, "AES")
        }

        fun encryptJson(secret: String, json: JSONObject): String {
            val iv = ByteArray(12)
            rng.nextBytes(iv)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, deriveAesKey(secret), GCMParameterSpec(128, iv))
            val plain = json.toString().toByteArray(StandardCharsets.UTF_8)
            val ct = cipher.doFinal(plain)
            val combined = ByteArray(iv.size + ct.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(ct, 0, combined, iv.size, ct.size)
            return Base64.encodeToString(combined, Base64.NO_WRAP)
        }

        fun decryptJson(secret: String, payloadText: String): JSONObject? = try {
            val raw = Base64.decode(payloadText.trim(), Base64.DEFAULT)
            if (raw.size <= 28) null else {
                val iv = raw.copyOfRange(0, 12)
                val ct = raw.copyOfRange(12, raw.size)
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.DECRYPT_MODE, deriveAesKey(secret), GCMParameterSpec(128, iv))
                val plain = cipher.doFinal(ct)
                JSONObject(String(plain, StandardCharsets.UTF_8))
            }
        } catch (_: Exception) {
            null
        }

        fun collectLocalIpv4Csv(): String {
            val ips = LinkedHashSet<String>()
            try {
                val ifaces = NetworkInterface.getNetworkInterfaces()
                while (ifaces.hasMoreElements()) {
                    val iface = ifaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    val addrs = iface.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            addr.hostAddress?.let { ips.add(it) }
                        }
                    }
                }
            } catch (_: Exception) {}
            return ips.joinToString(",")
        }

        /**
         * Pairs a 6-digit browser code once by generating a fresh 256-bit secret, persisting it,
         * and broadcasting an E2E-encrypted pairing reply on free public WSS MQTT brokers.
         */
        fun pairOneShot(
            settings: SettingsStore,
            rawCode: String,
            activeClient: DirectSignalingClient? = null,
            onResult: (Boolean, String) -> Unit,
        ) {
            val cleanCode = rawCode.filter { it.isDigit() }
            if (cleanCode.length != 6) {
                onResult(false, "Введіть рівно 6 цифр коду з браузера")
                return
            }

            val secret = generateHexSecret()
            settings.addPairedBrowser(secret)

            val pairKey = "pair:$cleanCode"
            val replyTopic = deriveTopic(pairKey, "reply")
            val encryptedReply = encryptJson(pairKey, JSONObject().apply {
                put("type", "paired")
                put("pairSecret", secret)
                put("deviceName", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
            })

            // Tell any running StreamingService to subscribe to the new secret's offers right away
            activeClient?.refreshSubscriptions()

            // If active service already has connected broker(s), publish immediately too
            val alreadyPublished = activeClient?.publishToConnected(replyTopic, encryptedReply) == true
            if (alreadyPublished && activeClient != null) {
                activeClient.scheduleRetryPublish(replyTopic, encryptedReply, 400L)
                DiagnosticsLog.log("Signaling", "Paired code=$cleanCode via active MQTT brokers")
                onResult(true, "Браузер підключено! Тепер можна керувати екраном.")
                return
            }

            // Otherwise spin up short-lived pairing MQTT connections on background threads
            val exec = Executors.newCachedThreadPool()
            exec.execute {
                val readyLatch = CountDownLatch(1)
                val tempSockets = Collections.synchronizedList(mutableListOf<MqttWsConnection>())
                for (url in BROKERS) {
                    val conn = MqttWsConnection(
                        brokerUrl = url,
                        onConnected = { c ->
                            c.publish(replyTopic, encryptedReply)
                            readyLatch.countDown()
                        },
                        onMessage = { _, _ -> },
                        onDisconnected = {},
                    )
                    tempSockets.add(conn)
                    conn.connectAsync()
                }

                val ok = readyLatch.await(6, TimeUnit.SECONDS)
                if (ok) {
                    Thread.sleep(450)
                    synchronized(tempSockets) {
                        tempSockets.forEach { if (it.mqttReady) it.publish(replyTopic, encryptedReply) }
                    }
                    Thread.sleep(600)
                }
                synchronized(tempSockets) {
                    tempSockets.forEach { it.closeQuietly() }
                }
                exec.shutdown()

                if (ok) {
                    DiagnosticsLog.log("Signaling", "Paired code=$cleanCode via one-shot MQTT")
                    onResult(true, "Браузер підключено! З’єднання запам’ятовано.")
                } else {
                    DiagnosticsLog.log("Signaling", "Pairing timeout on public brokers for code=$cleanCode")
                    onResult(false, "Немає зв’язку з інтернетом для первинного обміну кодом")
                }
            }
        }
    }

    inner class RtcPeerSession(override val id: String) : StreamClient {
        override fun sendBinary(payload: ByteArray) {
            if (!NativeRtcBridge.loaded) return
            NativeRtcBridge.nativeSendBinary(id, payload)
        }
    }

    @Volatile private var started = false
    @Volatile var liveStatus: String = "Очікування запуску"; private set
    @Volatile private var cachedStunCsv: String = ""
    @Volatile private var stunResolved = false
    private val connections = ConcurrentHashMap<String, MqttWsConnection>()
    private val peers = ConcurrentHashMap<String, RtcPeerSession>()
    private val topicToSecret = ConcurrentHashMap<String, String>()
    private val seenSessions = Collections.synchronizedSet(LinkedHashSet<String>())
    private var keepAliveTask: ScheduledFuture<*>? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private val scheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val offerExec = Executors.newCachedThreadPool()

    val clientCount: Int get() = peers.size

    private val rtcCallback = object : NativeRtcBridge.Callback {
        override fun onRtcOpen(peerId: String) {
            val session = RtcPeerSession(peerId)
            peers[peerId] = session
            liveStatus = "Підключено P2P (${peers.size})"
            DiagnosticsLog.log("DirectRtc", "P2P DataChannel opened for peer=$peerId")
            offerExec.execute { onClientConnected(session) }
        }

        override fun onRtcMessage(peerId: String, data: ByteArray) {
            val session = peers[peerId] ?: RtcPeerSession(peerId).also { peers[peerId] = it }
            onBinaryMessage(session, data)
        }

        override fun onRtcClose(peerId: String) {
            val removed = peers.remove(peerId)
            if (removed != null) {
                liveStatus = if (peers.isEmpty()) "P2P вимкнено · Очікування браузера" else "Підключено P2P (${peers.size})"
                DiagnosticsLog.log("DirectRtc", "P2P DataChannel closed for peer=$peerId")
                onClientDisconnected(removed)
            }
        }
    }

    fun scheduleRetryPublish(topic: String, payload: String, delayMs: Long) {
        if (!started) return
        scheduler.schedule({
            if (started) publishToConnected(topic, payload)
        }, delayMs, TimeUnit.MILLISECONDS)
    }

    fun start() {
        if (started) return
        started = true
        liveStatus = "Підключення сигналінгу P2P…"
        if (NativeRtcBridge.loaded) {
            NativeRtcBridge.nativeInit(rtcCallback)
        }
        offerExec.execute { resolveStunCsvOnce() }
        rebuildTopicMap()
        BROKERS.forEach { connectBroker(it, delayMs = 0) }
        registerNetworkWatcher()
        keepAliveTask = scheduler.scheduleAtFixedRate({
            if (!started) return@scheduleAtFixedRate
            connections.values.forEach { conn ->
                if (conn.mqttReady) conn.sendPing()
            }
        }, 15, 15, TimeUnit.SECONDS)
    }

    private fun registerNetworkWatcher() {
        try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val req = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (!started) return
                    stunResolved = false
                    offerExec.execute { resolveStunCsvOnce() }
                    BROKERS.forEach { url ->
                        val cur = connections[url]
                        if (cur == null || !cur.mqttReady) connectBroker(url, delayMs = 200)
                    }
                }
            }
            cm.registerNetworkCallback(req, cb)
            networkCallback = cb
        } catch (_: Exception) {}
    }

    private fun resolveStunCsvOnce(): String {
        if (stunResolved) return cachedStunCsv
        val resolved = mutableListOf<String>()
        for ((host, port) in listOf("stun.cloudflare.com" to 3478, "stun.l.google.com" to 19302)) {
            try {
                val addrs = InetAddress.getAllByName(host)
                val ip4 = addrs.firstOrNull { it is Inet4Address }?.hostAddress
                if (!ip4.isNullOrBlank()) resolved.add("stun:$ip4:$port")
            } catch (_: Exception) {}
        }
        cachedStunCsv = resolved.joinToString(",")
        stunResolved = true
        return cachedStunCsv
    }

    fun refreshSubscriptions() {
        rebuildTopicMap()
        val topics = topicToSecret.keys.toList()
        if (topics.isEmpty()) return
        connections.values.forEach { conn ->
            if (conn.mqttReady) conn.subscribe(topics)
        }
    }

    fun publishToConnected(topic: String, payload: String): Boolean {
        var sentAny = false
        connections.values.forEach { conn ->
            if (conn.mqttReady && conn.publish(topic, payload)) sentAny = true
        }
        return sentAny
    }

    fun broadcastBinary(payload: ByteArray) {
        if (!started || peers.isEmpty() || !NativeRtcBridge.loaded) return
        NativeRtcBridge.nativeSendBinary("*", payload)
    }

    fun stop() {
        started = false
        keepAliveTask?.cancel(false)
        keepAliveTask = null
        networkCallback?.let { cb ->
            try {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
                cm.unregisterNetworkCallback(cb)
            } catch (_: Exception) {}
        }
        networkCallback = null
        connections.values.forEach { it.closeQuietly() }
        connections.clear()
        peers.clear()
        if (NativeRtcBridge.loaded) {
            NativeRtcBridge.nativeCloseAll()
        }
    }

    private fun rebuildTopicMap() {
        topicToSecret.clear()
        for (secret in settings.getPairedBrowsers()) {
            topicToSecret[deriveTopic(secret, "offer")] = secret
        }
    }

    private fun connectBroker(brokerUrl: String, delayMs: Long) {
        if (!started) return
        scheduler.schedule({
            if (!started) return@schedule
            val old = connections.remove(brokerUrl)
            old?.closeQuietly()

            lateinit var conn: MqttWsConnection
            conn = MqttWsConnection(
                brokerUrl = brokerUrl,
                onConnected = { c ->
                    rebuildTopicMap()
                    val topics = topicToSecret.keys.toList()
                    if (topics.isNotEmpty()) c.subscribe(topics)
                    if (peers.isEmpty()) liveStatus = "Сигналінг готовий · Очікування браузера"
                },
                onMessage = { topic, payload -> handleIncomingOffer(topic, payload) },
                onDisconnected = {
                    if (started && connections[brokerUrl] === conn) {
                        connectBroker(brokerUrl, delayMs = 1500)
                    }
                },
            )
            connections[brokerUrl] = conn
            conn.connectAsync()
        }, delayMs, TimeUnit.MILLISECONDS)
    }

    private fun handleIncomingOffer(topic: String, payload: String) {
        val secret = topicToSecret[topic] ?: return
        val json = decryptJson(secret, payload) ?: return
        if (json.optString("type") != "offer") return
        val sessionId = json.optString("sessionId").trim()
        val offerSdp = json.optString("sdp")
        if (sessionId.isEmpty() || offerSdp.isEmpty()) return

        synchronized(seenSessions) {
            if (!seenSessions.add(sessionId)) return
            if (seenSessions.size > 120) {
                val it = seenSessions.iterator()
                if (it.hasNext()) { it.next(); it.remove() }
            }
        }

        if (!NativeRtcBridge.loaded) {
            liveStatus = "Помилка: NativeRtcBridge не завантажено"
            DiagnosticsLog.log("DirectRtc", "NativeRtcBridge not loaded; cannot answer offer")
            return
        }

        liveStatus = "Запит браузера · створення P2P…"
        offerExec.execute {
            val localIps = collectLocalIpv4Csv()
            val baseStun = if (stunResolved) cachedStunCsv else resolveStunCsvOnce()
            val turnUrl = settings.turnServerUrl.trim()
            val stunCsv = listOf(baseStun, turnUrl).filter { it.isNotBlank() }.joinToString(",")
            val respStr = NativeRtcBridge.nativeHandleOffer(sessionId, offerSdp, localIps, stunCsv)
            try {
                val resp = JSONObject(respStr)
                if (!resp.optBoolean("ok", false)) {
                    val err = resp.optString("error")
                    liveStatus = "Помилка P2P: $err"
                    DiagnosticsLog.log("DirectRtc", "GoRtcHandleOffer error: $err")
                    return@execute
                }
                val answerSdp = resp.optString("sdp")
                val candCount = resp.optInt("candidates", 0)
                val answerTopic = deriveTopic(secret, "answer")
                val encrypted = encryptJson(secret, JSONObject().apply {
                    put("type", "answer")
                    put("sessionId", sessionId)
                    put("sdp", answerSdp)
                })
                publishToConnected(answerTopic, encrypted)
                liveStatus = "Відповідь P2P надіслано ($candCount канд. · $localIps)"
                DiagnosticsLog.log("DirectRtc", "Sent E2E answer for session=$sessionId cands=$candCount localIps=$localIps stun=$stunCsv")
            } catch (e: Exception) {
                liveStatus = "Помилка відповіді P2P: ${e.message}"
                DiagnosticsLog.log("DirectRtc", "Answer dispatch failed: ${e.message}")
            }
        }
    }

    private class MqttWsConnection(
        private val brokerUrl: String,
        private val onConnected: (MqttWsConnection) -> Unit,
        private val onMessage: (String, String) -> Unit,
        private val onDisconnected: () -> Unit,
    ) {
        @Volatile var mqttReady: Boolean = false; private set
        private var ws: WebSocketClient? = null
        private var packetId = 1
        private val rxBuf = ByteArrayOutputStream()

        fun connectAsync() {
            try {
                val draft = Draft_6455(emptyList(), listOf<IProtocol>(WsProtocol("mqtt")))
                val client = object : WebSocketClient(URI(brokerUrl), draft) {
                    override fun onOpen(handshakedata: ServerHandshake?) {
                        sendMqttConnect()
                    }

                    override fun onMessage(message: String?) {}

                    override fun onMessage(bytes: ByteBuffer?) {
                        if (bytes == null) return
                        val arr = ByteArray(bytes.remaining())
                        bytes.get(arr)
                        feedMqttBytes(arr)
                    }

                    override fun onClose(code: Int, reason: String?, remote: Boolean) {
                        mqttReady = false
                        onDisconnected()
                    }

                    override fun onError(ex: Exception?) {
                        mqttReady = false
                    }
                }
                client.connectionLostTimeout = 35
                ws = client
                client.connect()
            } catch (_: Exception) {
                mqttReady = false
                onDisconnected()
            }
        }

        private fun sendMqttConnect() {
            val clientId = "mp_a_" + generateHexSecret().take(10)
            val body = ByteArrayOutputStream().apply {
                writeMqttStr(this, "MQTT")
                write(4) // MQTT 3.1.1
                write(2) // Clean Session
                write(0)
                write(30) // Keepalive 30s
                writeMqttStr(this, clientId)
            }.toByteArray()
            sendPacket(0x10, body)
        }

        @Synchronized
        fun subscribe(topics: List<String>) {
            val c = ws ?: return
            if (!c.isOpen || topics.isEmpty()) return
            val pid = packetId++
            if (packetId > 65000) packetId = 1
            val body = ByteArrayOutputStream().apply {
                write((pid ushr 8) and 0xFF)
                write(pid and 0xFF)
                for (t in topics) {
                    writeMqttStr(this, t)
                    write(0)
                }
            }.toByteArray()
            sendPacket(0x82, body)
        }

        @Synchronized
        fun publish(topic: String, payloadText: String): Boolean {
            val c = ws ?: return false
            if (!c.isOpen) return false
            val body = ByteArrayOutputStream().apply {
                writeMqttStr(this, topic)
                write(payloadText.toByteArray(StandardCharsets.UTF_8))
            }.toByteArray()
            return sendPacket(0x30, body)
        }

        @Synchronized
        fun sendPing() {
            val c = ws ?: return
            if (!c.isOpen) return
            try { c.send(byteArrayOf(0xC0.toByte(), 0x00)) } catch (_: Exception) {}
        }

        private fun sendPacket(headerByte: Int, body: ByteArray): Boolean = try {
            val pkt = ByteArrayOutputStream(5 + body.size)
            pkt.write(headerByte)
            var n = body.size
            do {
                var d = n % 128
                n /= 128
                if (n > 0) d = d or 0x80
                pkt.write(d)
            } while (n > 0)
            pkt.write(body)
            ws?.send(pkt.toByteArray())
            true
        } catch (_: Exception) {
            false
        }

        @Synchronized
        private fun feedMqttBytes(chunk: ByteArray) {
            rxBuf.write(chunk)
            val all = rxBuf.toByteArray()
            var offset = 0
            while (offset < all.size) {
                if (offset + 2 > all.size) break
                val b0 = all[offset].toInt() and 0xFF
                var remLen = 0
                var mult = 1
                var pos = offset + 1
                var lenComplete = false
                while (pos < all.size) {
                    val encoded = all[pos].toInt() and 0xFF
                    pos++
                    remLen += (encoded and 127) * mult
                    if ((encoded and 128) == 0) {
                        lenComplete = true
                        break
                    }
                    mult *= 128
                    if (mult > 128 * 128 * 128) { offset = all.size; break }
                }
                if (!lenComplete || pos + remLen > all.size) break

                val body = all.copyOfRange(pos, pos + remLen)
                handleMqttPacket(b0, body)
                offset = pos + remLen
            }
            if (offset > 0) {
                rxBuf.reset()
                if (offset < all.size) rxBuf.write(all, offset, all.size - offset)
            }
        }

        private fun handleMqttPacket(b0: Int, body: ByteArray) {
            val pktType = (b0 ushr 4) and 0x0F
            when (pktType) {
                2 -> { // CONNACK
                    if (body.size >= 2 && (body[1].toInt() and 0xFF) == 0) {
                        mqttReady = true
                        onConnected(this)
                    }
                }
                3 -> { // PUBLISH
                    if (body.size < 2) return
                    val qos = (b0 ushr 1) and 0x03
                    val tLen = ((body[0].toInt() and 0xFF) shl 8) or (body[1].toInt() and 0xFF)
                    var p = 2 + tLen
                    if (p > body.size) return
                    val topic = String(body, 2, tLen, StandardCharsets.UTF_8)
                    if (qos > 0) p += 2
                    if (p > body.size) return
                    val payload = String(body, p, body.size - p, StandardCharsets.UTF_8)
                    onMessage(topic, payload)
                }
            }
        }

        private fun writeMqttStr(out: ByteArrayOutputStream, s: String) {
            val b = s.toByteArray(StandardCharsets.UTF_8)
            out.write((b.size ushr 8) and 0xFF)
            out.write(b.size and 0xFF)
            out.write(b)
        }

        fun closeQuietly() {
            mqttReady = false
            try { ws?.close() } catch (_: Exception) {}
            ws = null
        }
    }
}
