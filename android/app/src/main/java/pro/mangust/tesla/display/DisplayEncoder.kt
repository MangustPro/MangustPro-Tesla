package pro.mangust.tesla.display

import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.projection.MediaProjection
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.stream.Protocol

/**
 * Hardware MediaCodec Video Encoder (H.264 / H.265 HEVC) feeding Annex-B NAL units
 * from a VirtualDisplay surface into the MangustPro WebSocket/WebRTC transport.
 */
class DisplayEncoder(
    private val settings: SettingsStore,
    private val onPacket: (ByteArray) -> Unit,
) {
    private var codec: MediaCodec? = null
    private var inputSurface: Surface? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var workerThread: HandlerThread? = null
    private var workerHandler: Handler? = null

    @Volatile var width: Int = 1280; private set
    @Volatile var height: Int = 720; private set
    @Volatile var displayId: Int = -1; private set
    @Volatile var running: Boolean = false; private set

    private var lastConfigPacket: ByteArray? = null
    private var currentBitrateBps: Int = 8_000_000

    fun startWithProjection(projection: MediaProjection, targetW: Int, targetH: Int) {
        stop()
        val scale = settings.videoScalePct / 100.0
        width = align16((targetW * scale).toInt().coerceIn(480, 2560))
        height = align16((targetH * scale).toInt().coerceIn(320, 1600))
        val fps = if (settings.dynamicFps) 60 else 30
        val useHevc = settings.hevc && !settings.legacyVideo
        val mime = if (useHevc) MediaFormat.MIMETYPE_VIDEO_HEVC else MediaFormat.MIMETYPE_VIDEO_AVC
        val codecId = if (useHevc) Protocol.CODEC_HEVC else Protocol.CODEC_H264
        currentBitrateBps = settings.bitrateMbps * 1_000_000

        workerThread = HandlerThread("MangustEncoder").apply { start() }
        workerHandler = Handler(workerThread!!.looper)

        val format = MediaFormat.createVideoFormat(mime, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, currentBitrateBps)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            setInteger(MediaFormat.KEY_LATENCY, 0)
            setInteger(MediaFormat.KEY_PRIORITY, 0)
            if (settings.legacyVideo && !useHevc) {
                setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline)
            }
        }

        val enc = MediaCodec.createEncoderByType(mime)
        enc.setCallback(object : MediaCodec.Callback() {
            override fun onInputBufferAvailable(mc: MediaCodec, index: Int) {}

            override fun onOutputBufferAvailable(mc: MediaCodec, index: Int, info: MediaCodec.BufferInfo) {
                try {
                    val buf = mc.getOutputBuffer(index) ?: return
                    if (info.size > 0) {
                        buf.position(info.offset)
                        buf.limit(info.offset + info.size)
                        val bytes = ByteArray(info.size)
                        buf.get(bytes)

                        val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
                        val isKey = (info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0
                        if (isConfig) {
                            val cfg = Protocol.encodeVideoConfig(codecId, width, height, fps, bytes)
                            lastConfigPacket = cfg
                            onPacket(cfg)
                        } else {
                            onPacket(Protocol.encodeVideoFrame(isKey, info.presentationTimeUs, bytes))
                        }
                    }
                } catch (e: Exception) {
                    DiagnosticsLog.log("Encoder", "Output error: ${e.message}")
                } finally {
                    try { mc.releaseOutputBuffer(index, false) } catch (_: Exception) {}
                }
            }

            override fun onError(mc: MediaCodec, e: MediaCodec.CodecException) {
                DiagnosticsLog.log("Encoder", "Codec error: ${e.diagnosticInfo}")
            }

            override fun onOutputFormatChanged(mc: MediaCodec, format: MediaFormat) {
                DiagnosticsLog.log("Encoder", "Format changed: $format")
            }
        }, workerHandler)

        enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val surface = enc.createInputSurface()
        enc.start()

        val vd = projection.createVirtualDisplay(
            "MangustProDisplay",
            width,
            height,
            settings.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            surface,
            null,
            workerHandler
        )

        codec = enc
        inputSurface = surface
        virtualDisplay = vd
        displayId = vd?.display?.displayId ?: -1
        running = true
        DiagnosticsLog.log("Encoder", "Started ${width}x${height} @${fps}fps ${mime} displayId=$displayId")
    }

    fun resendConfigAndKeyframe() {
        lastConfigPacket?.let(onPacket)
        requestKeyframe()
    }

    fun requestKeyframe() {
        try {
            val params = Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) }
            codec?.setParameters(params)
        } catch (_: Exception) {}
    }

    fun adjustBitrate(mbps: Int) {
        if (!settings.adaptiveBitrate) return
        val clamped = mbps.coerceIn(4, 12) * 1_000_000
        if (clamped == currentBitrateBps) return
        currentBitrateBps = clamped
        try {
            val params = Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, clamped) }
            codec?.setParameters(params)
        } catch (_: Exception) {}
    }

    fun stop() {
        running = false
        try { virtualDisplay?.release() } catch (_: Exception) {}
        virtualDisplay = null
        try { codec?.stop() } catch (_: Exception) {}
        try { codec?.release() } catch (_: Exception) {}
        codec = null
        try { inputSurface?.release() } catch (_: Exception) {}
        inputSurface = null
        workerThread?.quitSafely()
        workerThread = null
        workerHandler = null
        displayId = -1
    }

    private fun align16(v: Int): Int = (v + 15) and 15.inv()
}
