package pro.mangust.tesla.adb

import android.content.Context
import android.util.Base64
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import java.io.File
import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Date

/**
 * Generates and persists the RSA-2048 identity, X.509 certificate, and AOSP-formatted
 * RSAPublicKey blob required for Android 12L+ Wireless Debugging (SPAKE2 + TLSv1.3 ADB).
 */
class AdbIdentity(context: Context) {
    private val keyFile = File(context.filesDir, "mangust_adb_rsa.pkcs8")
    private val pubFile = File(context.filesDir, "mangust_adb_rsa.x509")
    private val cerFile = File(context.filesDir, "mangust_adb_rsa.cer")

    val keyPair: KeyPair by lazy { loadOrGenerate() }

    val certificate: X509Certificate by lazy {
        if (cerFile.exists()) {
            try {
                cerFile.inputStream().use { inp ->
                    return@lazy CertificateFactory.getInstance("X.509")
                        .generateCertificate(inp) as X509Certificate
                }
            } catch (_: Exception) {}
        }
        val now = System.currentTimeMillis()
        val subject = X500Name("CN=MangustPro, O=MangustPro")
        val builder = JcaX509v3CertificateBuilder(
            subject,
            BigInteger.valueOf(now),
            Date(now - 86_400_000L),
            Date(now + 10L * 365 * 86_400_000L),
            subject,
            keyPair.public
        )
        val signer = JcaContentSignerBuilder("SHA256withRSA").build(keyPair.private)
        val cert = JcaX509CertificateConverter().getCertificate(builder.build(signer))
        try { cerFile.writeBytes(cert.encoded) } catch (_: Exception) {}
        cert
    }

    val privateKey: PrivateKey get() = keyPair.private

    /**
     * Encodes the RSA-2048 public key in Android adbd's exact struct RSAPublicKey format:
     * uint32 len(64), uint32 n0inv, uint32[64] n (LE), uint32[64] rr (LE), uint32 exponent
     * Base64-encoded followed by " mangustpro@android\0".
     */
    fun encodeAdbPublicKey(): ByteArray {
        val rsaPub = keyPair.public as RSAPublicKey
        val n = rsaPub.modulus
        val keySizeWords = 64 // 2048 bits / 32
        val r32 = BigInteger.ONE.shiftLeft(32)
        val r = BigInteger.ONE.shiftLeft(2048)
        val rr = r.modPow(BigInteger.valueOf(2), n)
        val n0inv = r32.subtract(n.mod(r32).modInverse(r32)).mod(r32)

        val buf = ByteBuffer.allocate(4 + 4 + 256 + 256 + 4).order(ByteOrder.LITTLE_ENDIAN)
        buf.putInt(keySizeWords)
        buf.putInt(n0inv.toInt())
        buf.put(toLittleEndian256(n))
        buf.put(toLittleEndian256(rr))
        buf.putInt(rsaPub.publicExponent.toInt())

        val b64 = Base64.encodeToString(buf.array(), Base64.NO_WRAP)
        return "$b64 mangustpro@android\u0000".toByteArray(Charsets.UTF_8)
    }

    private fun toLittleEndian256(v: BigInteger): ByteArray {
        val be = v.toByteArray()
        val out = ByteArray(256)
        var src = be.size - 1
        var dst = 0
        while (src >= 0 && dst < 256) {
            out[dst++] = be[src--]
        }
        return out
    }

    private fun loadOrGenerate(): KeyPair {
        if (keyFile.exists() && pubFile.exists()) {
            try {
                val kf = KeyFactory.getInstance("RSA")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(keyFile.readBytes()))
                val pub = kf.generatePublic(X509EncodedKeySpec(pubFile.readBytes()))
                return KeyPair(pub, priv)
            } catch (_: Exception) {}
        }
        val gen = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }
        val kp = gen.generateKeyPair()
        keyFile.writeBytes(kp.private.encoded)
        pubFile.writeBytes(kp.public.encoded)
        return kp
    }
}
