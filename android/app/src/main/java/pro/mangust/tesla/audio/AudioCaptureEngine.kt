package pro.mangust.tesla.audio

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaFormat
import android.media.projection.MediaProjection
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.stream.Protocol
import kotlin.concurrent.thread

/**
 * Captures Android application playback audio (48kHz stereo) and streams either:
 * - Low-latency Opus (96 kbps) via MediaCodec `audio/opus`
 * - Uncompressed PCM16 (48kHz stereo)
 */
class AudioCaptureEngine(
    private val onPacket: (ByteArray) -> Unit,
) {
    private var recorder: AudioRecord? = null
    private var opusCodec: MediaCodec? = null
    private var captureThread: Thread? = null
    @Volatile private var running = false

    @SuppressLint("MissingPermission")
    fun start(projection: MediaProjection, useOpus: Boolean) {
        stop()
        val sampleRate = 48_000
        val channelMask = AudioFormat.CHANNEL_IN_STEREO
        val encoding = AudioFormat.ENCODING_PCM_16BIT
        val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelMask, encoding)
        val frameBytes = 3840 // 20ms of 48kHz 16-bit stereo

        val config = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .build()

        val format = AudioFormat.Builder()
            .setEncoding(encoding)
            .setSampleRate(sampleRate)
            .setChannelMask(channelMask)
            .build()

        try {
            val rec = AudioRecord.Builder()
                .setAudioFormat(format)
                .setBufferSizeInBytes(maxOf(minBuf * 2, frameBytes * 4))
                .setAudioPlaybackCaptureConfig(config)
                .build()

            var encoder: MediaCodec? = null
            if (useOpus) {
                try {
                    val opusFmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, sampleRate, 2).apply {
                        setInteger(MediaFormat.KEY_BIT_RATE, 96_000)
                        setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, frameBytes * 2)
                    }
                    encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS).apply {
                        configure(opusFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                        start()
                    }
                    opusCodec = encoder
                    DiagnosticsLog.log("Audio", "Opus 96 kbps encoder started")
                } catch (e: Exception) {
                    DiagnosticsLog.log("Audio", "Opus encoder unavailable, falling back to PCM16: ${e.message}")
                    encoder = null
                }
            }

            recorder = rec
            running = true
            rec.startRecording()

            captureThread = thread(name = "MangustAudio", isDaemon = true) {
                val buf = ByteArray(frameBytes)
                val outInfo = MediaCodec.BufferInfo()
                while (running) {
                    val read = rec.read(buf, 0, buf.size)
                    if (read <= 0) continue
                    val tsUs = System.nanoTime() / 1000L

                    if (encoder != null) {
                        try {
                            val inIdx = encoder.dequeueInputBuffer(5000L)
                            if (inIdx >= 0) {
                                encoder.getInputBuffer(inIdx)?.apply {
                                    clear()
                                    put(buf, 0, read)
                                }
                                encoder.queueInputBuffer(inIdx, 0, read, tsUs, 0)
                            }
                            while (true) {
                                val outIdx = encoder.dequeueOutputBuffer(outInfo, 0L)
                                if (outIdx < 0) break
                                val outBuf = encoder.getOutputBuffer(outIdx)
                                if (outBuf != null && outInfo.size > 0 && (outInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                                    outBuf.position(outInfo.offset)
                                    outBuf.limit(outInfo.offset + outInfo.size)
                                    val encoded = ByteArray(outInfo.size)
                                    outBuf.get(encoded)
                                    onPacket(Protocol.encodeAudioFrame(isOpus = true, outInfo.presentationTimeUs, encoded))
                                }
                                encoder.releaseOutputBuffer(outIdx, false)
                            }
                        } catch (_: Exception) {}
                    } else {
                        val slice = if (read == buf.size) buf.copyOf() else buf.copyOf(read)
                        onPacket(Protocol.encodeAudioFrame(isOpus = false, tsUs, slice))
                    }
                }
            }
            DiagnosticsLog.log("Audio", "AudioPlaybackCapture running (mode=${if (encoder != null) "Opus 96kbps" else "PCM16"})")
        } catch (e: Exception) {
            DiagnosticsLog.log("Audio", "Failed to start audio capture: ${e.message}")
        }
    }

    fun stop() {
        running = false
        try { recorder?.stop() } catch (_: Exception) {}
        try { recorder?.release() } catch (_: Exception) {}
        recorder = null
        try { opusCodec?.stop() } catch (_: Exception) {}
        try { opusCodec?.release() } catch (_: Exception) {}
        opusCodec = null
        captureThread = null
    }
}
