package pro.mangust.tesla.stream

import pro.mangust.tesla.data.DiagnosticsLog

/**
 * JNI Bridge to Pion WebRTC v4 compiled inside libmangust_tesla.so (ARM64).
 */
object NativeRtcBridge {
    @Volatile var loaded: Boolean = false; private set

    init {
        try {
            System.loadLibrary("mangust_tesla")
            loaded = true
        } catch (e: UnsatisfiedLinkError) {
            DiagnosticsLog.log("NativeRtc", "Failed to load libmangust_tesla: ${e.message}")
            loaded = false
        }
    }

    interface Callback {
        fun onRtcOpen(peerId: String)
        fun onRtcMessage(peerId: String, data: ByteArray)
        fun onRtcClose(peerId: String)
    }

    @JvmStatic external fun nativeInit(callback: Callback)
    @JvmStatic external fun nativeHandleOffer(peerId: String, offerSdp: String, localIpsCsv: String, stunUrlsCsv: String): String
    @JvmStatic external fun nativeSendBinary(peerId: String, data: ByteArray): Boolean
    @JvmStatic external fun nativeClosePeer(peerId: String)
    @JvmStatic external fun nativeCloseAll()
}
