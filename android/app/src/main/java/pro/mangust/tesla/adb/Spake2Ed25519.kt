package pro.mangust.tesla.adb

import java.math.BigInteger
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Byte-for-byte BoringSSL-compatible SPAKE2 over Ed25519 (crypto/curve25519/spake25519.cc)
 * for Android 12L–15 Wireless Debugging self-pairing (zero root, zero external binaries).
 */
class Spake2Ed25519(
    private val clientName: ByteArray = "adb pair client".toByteArray(),
    private val serverName: ByteArray = "adb pair server".toByteArray(),
    password: ByteArray,
) {
    companion object {
        private val P = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19))
        private val L = BigInteger.ONE.shiftLeft(252)
            .add(BigInteger("27742317777372353535851937790883648493"))
        private val D = BigInteger.valueOf(-121665)
            .multiply(BigInteger.valueOf(121666).modInverse(P)).mod(P)
        private val TWO = BigInteger.valueOf(2)
        private val SQRT_M1 = TWO.modPow(P.subtract(BigInteger.ONE).divide(BigInteger.valueOf(4)), P)

        private val BASE_Y = BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)).mod(P)
        private val BASE_B: Point by lazy { decodePoint(encodeY(BASE_Y, false)) }

        // Exact BoringSSL Ed25519 SPAKE2 points (kSpakeM / kSpakeN)
        private val POINT_M: Point by lazy {
            decodePoint(hex("5ada7e4bf6ddd9adb6626d32131c6b5c51a1e347a3478f53cfcf441b88eed12e"))
        }
        private val POINT_N: Point by lazy {
            decodePoint(hex("10e3df0ae37d8e7a99b5fe74b44672103dbddcbd06af680d71329a11693bc778"))
        }

        private fun hex(s: String): ByteArray = ByteArray(s.length / 2) { i ->
            s.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }

        private fun encodeY(y: BigInteger, xOdd: Boolean): ByteArray {
            val out = ByteArray(32)
            val bytes = y.toByteArray()
            for (i in 0 until minOf(bytes.size, 32)) {
                out[i] = bytes[bytes.size - 1 - i]
            }
            if (xOdd) out[31] = (out[31].toInt() or 0x80).toByte()
            else out[31] = (out[31].toInt() and 0x7F).toByte()
            return out
        }

        private fun fromLittleEndian(bytes: ByteArray): BigInteger {
            val be = ByteArray(bytes.size + 1)
            for (i in bytes.indices) be[bytes.size - i] = bytes[i]
            return BigInteger(1, be)
        }

        fun decodePoint(encoded: ByteArray): Point {
            require(encoded.size == 32) { "Ed25519 point must be 32 bytes" }
            val copy = encoded.copyOf()
            val xSign = (copy[31].toInt() ushr 7) and 1
            copy[31] = (copy[31].toInt() and 0x7F).toByte()
            val y = fromLittleEndian(copy)
            require(y < P) { "Invalid y coordinate" }
            val y2 = y.multiply(y).mod(P)
            val u = y2.subtract(BigInteger.ONE).mod(P)
            val v = D.multiply(y2).add(BigInteger.ONE).mod(P)
            val v3 = v.modPow(BigInteger.valueOf(3), P)
            val v7 = v.modPow(BigInteger.valueOf(7), P)
            var x = u.multiply(v3).multiply(
                u.multiply(v7).modPow(P.subtract(BigInteger.valueOf(5)).divide(BigInteger.valueOf(8)), P)
            ).mod(P)
            val vx2 = v.multiply(x).multiply(x).mod(P)
            if (vx2 != u) {
                if (vx2 == u.negate().mod(P)) x = x.multiply(SQRT_M1).mod(P)
                else throw IllegalArgumentException("Not a valid Ed25519 point")
            }
            if (x.testBit(0) != (xSign == 1)) x = P.subtract(x).mod(P)
            return Point(x, y, BigInteger.ONE, x.multiply(y).mod(P))
        }
    }

    data class Point(val x: BigInteger, val y: BigInteger, val z: BigInteger, val t: BigInteger) {
        fun add(o: Point): Point {
            val a = y.subtract(x).multiply(o.y.subtract(o.x)).mod(P)
            val b = y.add(x).multiply(o.y.add(o.x)).mod(P)
            val c = TWO.multiply(D).multiply(t).multiply(o.t).mod(P)
            val d = TWO.multiply(z).multiply(o.z).mod(P)
            val e = b.subtract(a).mod(P)
            val f = d.subtract(c).mod(P)
            val g = d.add(c).mod(P)
            val h = b.add(a).mod(P)
            return Point(
                e.multiply(f).mod(P),
                g.multiply(h).mod(P),
                f.multiply(g).mod(P),
                e.multiply(h).mod(P)
            )
        }

        fun negate(): Point = Point(P.subtract(x).mod(P), y, z, P.subtract(t).mod(P))

        /** Exact scalar multiplication WITHOUT reducing mod L (preserves cofactor-8 clearing!). */
        fun scalarMulRaw(k: BigInteger): Point {
            var res = Point(BigInteger.ZERO, BigInteger.ONE, BigInteger.ONE, BigInteger.ZERO)
            var base = this
            val bits = k.bitLength()
            for (i in 0 until bits) {
                if (k.testBit(i)) res = res.add(base)
                base = base.add(base)
            }
            return res
        }

        fun encode(): ByteArray {
            val zInv = z.modInverse(P)
            return encodeY(y.multiply(zInv).mod(P), x.multiply(zInv).mod(P).testBit(0))
        }
    }

    private val passwordHash: ByteArray
    private val passwordScalar: BigInteger
    private val privateKey: BigInteger
    private var myMsg: ByteArray? = null

    init {
        // 1. Ephemeral private key = (64-byte random mod L) * 8 (BoringSSL left_shift_3)
        val rnd = ByteArray(64).also { SecureRandom().nextBytes(it) }
        privateKey = fromLittleEndian(rnd).mod(L).shiftLeft(3)

        // 2. Password hash (64-byte SHA-512) & BoringSSL cofactor-clearing password_scalar
        passwordHash = MessageDigest.getInstance("SHA-512").digest(password)
        var w = fromLittleEndian(passwordHash).mod(L)
        if (w.testBit(0)) w = w.add(L)
        if (w.testBit(1)) w = w.add(L.shiftLeft(1))
        if (w.testBit(2)) w = w.add(L.shiftLeft(2))
        passwordScalar = w
    }

    /** Client SPAKE2 message: P* = privateKey*B + passwordScalar*M (32 bytes). */
    fun generateMessage(): ByteArray {
        val p = BASE_B.scalarMulRaw(privateKey)
        val mask = POINT_M.scalarMulRaw(passwordScalar)
        val msg = p.add(mask).encode()
        myMsg = msg
        return msg
    }

    /** Processes server message Y and derives exact 64-byte BoringSSL SPAKE2 shared key. */
    fun processMessage(theirMsg: ByteArray): ByteArray {
        val mine = requireNotNull(myMsg) { "Call generateMessage() first" }
        val Y = decodePoint(theirMsg)
        val peersMask = POINT_N.scalarMulRaw(passwordScalar)
        val dhShared = Y.add(peersMask.negate()).scalarMulRaw(privateKey).encode()

        val md = MessageDigest.getInstance("SHA-512")
        fun updateWithLen(b: ByteArray) {
            val lenLe = ByteArray(8)
            var v = b.size.toLong()
            for (i in 0 until 8) { lenLe[i] = (v and 0xFF).toByte(); v = v ushr 8 }
            md.update(lenLe)
            md.update(b)
        }
        updateWithLen(clientName)
        updateWithLen(serverName)
        updateWithLen(mine)
        updateWithLen(theirMsg)
        updateWithLen(dhShared)
        updateWithLen(passwordHash) // Exact 64-byte SHA-512(password)
        return md.digest()
    }
}
