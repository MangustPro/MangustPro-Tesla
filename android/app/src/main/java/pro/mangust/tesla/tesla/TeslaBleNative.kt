package pro.mangust.tesla.tesla

/**
 * JNI Bridge to libmangust_tesla.so (Go + official Apache-2.0 teslamotors/vehicle-command v0.4.1).
 */
object TeslaBleNative {
    @Volatile var loaded: Boolean = false; private set

    init {
        try {
            System.loadLibrary("mangust_tesla")
            loaded = true
        } catch (_: UnsatisfiedLinkError) {
            loaded = false
        }
    }

    interface TxCallback {
        fun onBleTx(data: ByteArray)
    }

    @JvmStatic external fun nativeGenerateKeyPem(): String
    @JvmStatic external fun nativeOpenSession(vin: String, keyPem: String, callback: TxCallback): Boolean
    @JvmStatic external fun nativeFeedBleRx(data: ByteArray)
    @JvmStatic external fun nativeConnectAndHandshake(): String
    @JvmStatic external fun nativeEnrollPhoneKey(): String
    @JvmStatic external fun nativeExecuteCommand(action: String): String
    @JvmStatic external fun nativeReadTelemetry(): String
    @JvmStatic external fun nativeCloseSession()
}
