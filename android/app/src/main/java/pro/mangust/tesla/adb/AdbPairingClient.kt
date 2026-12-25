package pro.mangust.tesla.adb

import org.conscrypt.Conscrypt
import pro.mangust.tesla.data.DiagnosticsLog
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

/**
 * Full AOSP-compatible Wireless Debugging Pairing Client (Android 12L+):
 * 1. Connects to 127.0.0.1:<pairingPort> over TLS 1.3 (Conscrypt) with RSA client cert
 * 2. Exports TLS keying material ("adb-label\0", 64 bytes) and concatenates with 6-digit pairing code
 * 3. Performs SPAKE2 over Ed25519 key agreement
 * 4. Exchanges AES-128-GCM encrypted PeerInfo containing the ADB RSA Public Key
 */
class AdbPairingClient(private val identity: AdbIdentity) {
    companion object {
        private const val PROTOCOL_VERSION: Byte = 1
        private const val TYPE_SPAKE2_MSG: Byte = 0
        private const val TYPE_PEER_INFO: Byte = 1
        private const val PEER_INFO_SIZE = 8192
        private const val EXPORT_LABEL = "adb-label\u0000"
    }

    @Volatile var lastError: String = ""; private set

    fun pair(host: String, port: Int, pairingCode: String): Boolean {
        lastError = ""
        return try {
            val sslCtx = createConscryptSslContext()
            val socket = sslCtx.socketFactory.createSocket() as SSLSocket
            socket.connect(InetSocketAddress(host, port), 5000)
            socket.soTimeout = 10_000
            socket.startHandshake()

            val exported = Conscrypt.exportKeyingMaterial(socket, EXPORT_LABEL, null, 64)
                ?: throw IllegalStateException("Conscrypt exportKeyingMaterial returned null")
            val codeBytes = pairingCode.toByteArray(Charsets.UTF_8)
            val password = ByteArray(codeBytes.size + exported.size)
            System.arraycopy(codeBytes, 0, password, 0, codeBytes.size)
            System.arraycopy(exported, 0, password, codeBytes.size, exported.size)

            val input = DataInputStream(socket.inputStream)
            val output = DataOutputStream(socket.outputStream)

            // 1. Exchange SPAKE2 messages
            val spake = Spake2Ed25519(password = password)
            val ourMsg = spake.generateMessage()
            writePacket(output, TYPE_SPAKE2_MSG, ourMsg)

            val (srvType, theirMsg) = readPacket(input)
            require(srvType == TYPE_SPAKE2_MSG) { "Unexpected packet type $srvType" }
            val sharedSecret = spake.processMessage(theirMsg)

            // 2. Derive AES-128-GCM key via HKDF-SHA256 ("adb pairing_auth aes-128-gcm key")
            val aesKey = hkdfSha256(sharedSecret, null, "adb pairing_auth aes-128-gcm key".toByteArray(), 16)

            // 3. Build PeerInfo (type 0x00 = ADB_RSA_PUB_KEY + Android ADB pubkey string)
            val peerInfo = ByteArray(PEER_INFO_SIZE)
            peerInfo[0] = 0x00
            val adbPubKey = identity.encodeAdbPublicKey()
            System.arraycopy(adbPubKey, 0, peerInfo, 1, minOf(adbPubKey.size, PEER_INFO_SIZE - 1))

            // 4. Encrypt & send PeerInfo (nonce = 0 as uint64 LE padded to 12 bytes)
            val encryptedOurs = aesGcmEncrypt(aesKey, nonceFromSeq(0L), peerInfo)
            writePacket(output, TYPE_PEER_INFO, encryptedOurs)

            // 5. Read & decrypt server PeerInfo
            val (peerType, encryptedTheirs) = readPacket(input)
            require(peerType == TYPE_PEER_INFO) { "Expected PEER_INFO, got $peerType" }
            aesGcmDecrypt(aesKey, nonceFromSeq(0L), encryptedTheirs)

            socket.close()
            DiagnosticsLog.log("AdbPairing", "Wireless ADB pairing SUCCEEDED on $host:$port!")
            true
        } catch (e: Exception) {
            lastError = "${e.javaClass.simpleName}: ${e.message}"
            DiagnosticsLog.log("AdbPairing", "Pairing failed on $host:$port: $lastError")
            false
        }
    }

    private fun writePacket(out: DataOutputStream, type: Byte, payload: ByteArray) {
        val hdr = ByteBuffer.allocate(6).order(ByteOrder.BIG_ENDIAN)
        hdr.put(PROTOCOL_VERSION)
        hdr.put(type)
        hdr.putInt(payload.size)
        out.write(hdr.array())
        out.write(payload)
        out.flush()
    }

    private fun readPacket(input: DataInputStream): Pair<Byte, ByteArray> {
        val hdr = ByteArray(6)
        input.readFully(hdr)
        val buf = ByteBuffer.wrap(hdr).order(ByteOrder.BIG_ENDIAN)
        buf.get() // version
        val type = buf.get()
        val len = buf.int
        require(len in 0..65536) { "Invalid pairing payload size: $len" }
        val data = ByteArray(len)
        input.readFully(data)
        return type to data
    }

    private fun nonceFromSeq(seq: Long): ByteArray {
        val n = ByteArray(12)
        ByteBuffer.wrap(n).order(ByteOrder.LITTLE_ENDIAN).putLong(seq)
        return n
    }

    private fun aesGcmEncrypt(key: ByteArray, nonce: ByteArray, plain: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        return c.doFinal(plain)
    }

    private fun aesGcmDecrypt(key: ByteArray, nonce: ByteArray, cipherText: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        return c.doFinal(cipherText)
    }

    private fun hkdfSha256(ikm: ByteArray, salt: ByteArray?, info: ByteArray, outLen: Int): ByteArray {
        val actualSalt = salt ?: ByteArray(32)
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(actualSalt, "HmacSHA256"))
        val prk = mac.doFinal(ikm)
        mac.init(SecretKeySpec(prk, "HmacSHA256"))
        mac.update(info)
        mac.update(1.toByte())
        return mac.doFinal().copyOf(outLen)
    }

    private fun createConscryptSslContext(): SSLContext {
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
        return SSLContext.getInstance("TLSv1.3", Conscrypt.newProvider()).apply {
            init(kmf.keyManagers, trustAll, null)
        }
    }
}
