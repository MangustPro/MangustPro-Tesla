package pro.mangust.tesla.stream

import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets

/**
 * MangustPro Binary Wire Protocol (byte-compatible with web-player/src/player/protocol.js).
 */
object Protocol {
    // Client -> Phone
    const val RESIZE: Byte = 0x10
    const val TOUCH_MOVE_MULTI: Byte = 0x11
    const val TOUCH_DOWN_MASK: Int = 0x20
    const val TOUCH_UP_MASK: Int = 0x30
    const val KEY_EVENT: Byte = 0x40
    const val LOCATION: Byte = 0x50
    const val PROCESSOR_INFO_MASK: Int = 0x60
    const val TEXT_COMMIT: Byte = 0x70
    const val CONTROL_JSON: Byte = 0x7F

    // Phone -> Client
    const val VIDEO_CONFIG: Byte = 0x01
    const val VIDEO_KEYFRAME: Byte = 0x02
    const val VIDEO_DELTA: Byte = 0x03
    const val AUDIO_PCM: Byte = 0x04
    const val AUDIO_OPUS: Byte = 0x05
    const val SERVER_JSON: Byte = 0x0F

    const val CODEC_H264: Byte = 1
    const val CODEC_HEVC: Byte = 2

    fun encodeVideoConfig(codec: Byte, width: Int, height: Int, fps: Int, csd: ByteArray): ByteArray {
        val buf = ByteBuffer.allocate(10 + csd.size).order(ByteOrder.BIG_ENDIAN)
        buf.put(VIDEO_CONFIG)
        buf.put(codec)
        buf.putShort(width.toShort())
        buf.putShort(height.toShort())
        buf.put(fps.coerceIn(1, 120).toByte())
        buf.put(0)
        buf.put(0)
        buf.put(0)
        buf.put(csd)
        return buf.array()
    }

    fun encodeVideoFrame(isKey: Boolean, timestampUs: Long, payload: ByteArray): ByteArray {
        val buf = ByteBuffer.allocate(9 + payload.size).order(ByteOrder.BIG_ENDIAN)
        buf.put(if (isKey) VIDEO_KEYFRAME else VIDEO_DELTA)
        buf.putLong(timestampUs)
        buf.put(payload)
        return buf.array()
    }

    fun encodeAudioFrame(isOpus: Boolean, timestampUs: Long, payload: ByteArray): ByteArray {
        val buf = ByteBuffer.allocate(9 + payload.size).order(ByteOrder.BIG_ENDIAN)
        buf.put(if (isOpus) AUDIO_OPUS else AUDIO_PCM)
        buf.putLong(timestampUs)
        buf.put(payload)
        return buf.array()
    }

    fun encodeServerJson(json: JSONObject): ByteArray {
        val bytes = json.toString().toByteArray(StandardCharsets.UTF_8)
        val out = ByteArray(1 + bytes.size)
        out[0] = SERVER_JSON
        System.arraycopy(bytes, 0, out, 1, bytes.size)
        return out
    }

    fun encodeControlJson(json: JSONObject): ByteArray {
        val bytes = json.toString().toByteArray(StandardCharsets.UTF_8)
        val out = ByteArray(1 + bytes.size)
        out[0] = CONTROL_JSON
        System.arraycopy(bytes, 0, out, 1, bytes.size)
        return out
    }
}
