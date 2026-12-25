package pro.mangust.tesla.stream

/**
 * Common binary transport session shared by local WebSocket clients and direct WebRTC P2P peers.
 */
interface StreamClient {
    val id: String
    fun sendBinary(payload: ByteArray)
}
