package pro.mangust.tesla.shell

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.ActivityOptions
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.ContextWrapper
import android.content.AttributionSource
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.InputEvent
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import pro.mangust.tesla.stream.Protocol
import java.io.DataInputStream
import java.io.DataOutputStream
import java.lang.reflect.InvocationTargetException
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
import kotlin.concurrent.thread

/**
 * MangustPro Privileged Independent Virtual Display Server (UID 2000 / shell, ZERO root, ZERO screen mirroring!).
 *
 * Uses TCP loopback (`127.0.0.1`) IPC to StreamingService (100% SELinux-safe across Android 12L–16 / OxygenOS)
 * and creates a TRUE secondary Android VirtualDisplay attributed to `com.android.shell`:
 * - Physical phone screen stays 100% FREE
 * - Hardware H.264 / H.265 MediaCodec stream of ONLY the secondary virtual display (with cached SPS/PPS replay)
 * - Direct multi-touch (4 pointers) & KeyEvent injection targeted strictly to `displayId`
 * - Native app launch (`--display <id>`), Split-Screen pair bounds resizing, and Task Manager
 */
object ShellDisplayMain {
    // Verified Android 12L–16 com.android.shell VirtualDisplay flag ladders (no 0x0200 SHOULD_SHOW_SYSTEM_DECORATIONS!)
    private const val FLAGS_API34 = 0x0000FDC9
    private const val FLAGS_API33 = 0x00003DC9
    private const val FLAGS_TRUSTED_BASIC = 0x000005C9
    private const val FLAGS_MINIMAL = 0x000001C9

    @Volatile private var running = true
    private var virtualDisplay: VirtualDisplay? = null
    private var codec: MediaCodec? = null
    private var inputSurface: Surface? = null
    @Volatile private var cachedShellContext: Context? = null
    @Volatile private var displayId: Int = -1
    @Volatile private var width: Int = 1280
    @Volatile private var height: Int = 720
    @Volatile private var dpi: Int = 200
    @Volatile private var activeDpi: Int = 200
    @Volatile private var useHevc: Boolean = false
    @Volatile private var bitrateMbps: Int = 8
    @Volatile private var audioStreaming: Boolean = false
    private var audioRecord: AudioRecord? = null
    private var audioOpus: MediaCodec? = null
    @Volatile private var lastError: String = ""
    @Volatile private var lastCodecConfigPacket: ByteArray? = null
    @Volatile private var hadActiveTaskOnDisplay: Boolean = false
    @Volatile private var consecutiveEmptyChecks: Int = 0
    @Volatile private var lastLaunchAtMs: Long = 0L
    @Volatile private var cachedAtm: Any? = null
    @Volatile private var multiLayout: Int = 1 // 1 = fullscreen, 2 = 1+1, 3 = 1+2, 4 = 2x2
    private val multiPackages = mutableListOf<String>()
    private val multiTaskIds = mutableListOf<Int>()
    @Volatile private var splitRatioX: Double = 0.55
    @Volatile private var splitRatioY: Double = 0.50

    private var outStream: DataOutputStream? = null
    private val outLock = Any()
    private val activeCoords = arrayOfNulls<Pair<Float, Float>>(4)
    private var downTimeMs = 0L

    @JvmStatic
    fun main(args: Array<String>) {
        // IMPORTANT: Use Looper.prepare() (NOT prepareMainLooper()) because ActivityThread.systemMain()
        // prepares the main looper itself and throws IllegalStateException if it was already prepared!
        if (Looper.myLooper() == null) {
            try { Looper.prepare() } catch (_: Exception) {}
        }

        val port = args.getOrNull(0)?.toIntOrNull() ?: 0
        val token = args.getOrNull(1) ?: ""
        width = args.getOrNull(2)?.toIntOrNull() ?: 1280
        height = args.getOrNull(3)?.toIntOrNull() ?: 720
        dpi = args.getOrNull(4)?.toIntOrNull() ?: 200
        activeDpi = dpi
        useHevc = args.getOrNull(5) == "1"
        bitrateMbps = args.getOrNull(6)?.toIntOrNull() ?: 8

        if (port <= 0) {
            System.err.println("MangustShell: invalid TCP port arg")
            return
        }

        var socket: Socket? = null
        try {
            socket = Socket("127.0.0.1", port).apply {
                tcpNoDelay = true
            }
            val inp = DataInputStream(socket.getInputStream())
            val out = DataOutputStream(socket.getOutputStream())
            outStream = out

            // Authenticate loopback connection with per-session token
            out.writeUTF(token)
            out.flush()

            val ok = startIndependentDisplay()
            sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "shell_ready")
                put("ok", ok)
                put("displayId", displayId)
                put("width", width)
                put("height", height)
                if (!ok) put("error", lastError.ifBlank { "Не вдалося створити віртуальний дисплей" })
            }))
            if (!ok) return

            System.out.println("MangustShell READY displayId=$displayId ${width}x$height @ ${dpi}dpi")
            startDisplayTaskWatchdog()
            while (running) {
                val len = inp.readInt()
                if (len <= 0 || len > 4 * 1024 * 1024) break
                val data = ByteArray(len)
                inp.readFully(data)
                handleIncoming(data)
            }
        } catch (e: Exception) {
            val real = unwrap(e)
            System.err.println("MangustShell error: ${real.javaClass.simpleName}: ${real.message}")
        } finally {
            stopEncoderAndDisplay()
            try { socket?.close() } catch (_: Exception) {}
        }
    }

    private fun unwrap(t: Throwable): Throwable =
        if (t is InvocationTargetException && t.targetException != null) t.targetException else t

    @SuppressLint("PrivateApi", "DiscouragedPrivateApi")
    private fun getShellContext(): Context {
        cachedShellContext?.let { return it }
        val atCls = Class.forName("android.app.ActivityThread")
        val existing = try { atCls.getMethod("currentActivityThread").invoke(null) } catch (_: Throwable) { null }
        val threadObj = existing ?: atCls.getMethod("systemMain").invoke(null)
        val sysCtx = atCls.getMethod("getSystemContext").invoke(threadObj) as Context
        val shellCtx = sysCtx.createPackageContext("com.android.shell", 0)
        cachedShellContext = shellCtx
        return shellCtx
    }

    private fun sendFrame(payload: ByteArray) {
        synchronized(outLock) {
            try {
                val out = outStream ?: return
                out.writeInt(payload.size)
                out.write(payload)
                out.flush()
            } catch (_: Exception) {
                running = false
            }
        }
    }

    private fun configureEncoder(mime: String, w: Int, h: Int): Pair<MediaCodec, Surface> {
        val enc = MediaCodec.createEncoderByType(mime)
        val primary = MediaFormat.createVideoFormat(mime, w, h).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrateMbps * 1_000_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, 60)
            setInteger(MediaFormat.KEY_OPERATING_RATE, 60)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            setInteger(MediaFormat.KEY_PRIORITY, 0)
            setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
            setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L)
        }
        try {
            enc.configure(primary, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        } catch (e: Exception) {
            System.err.println("MangustShell primary encoder config fallback ($mime): ${e.message}")
            enc.reset()
            val fallback = MediaFormat.createVideoFormat(mime, w, h).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, bitrateMbps * 1_000_000)
                setInteger(MediaFormat.KEY_FRAME_RATE, 30)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            }
            enc.configure(fallback, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        }
        val surface = enc.createInputSurface()
        enc.start()
        return enc to surface
    }

    private fun startIndependentDisplay(): Boolean {
        stopEncoderAndDisplay()
        lastError = ""
        lastCodecConfigPacket = null
        val w = (width + 15) and 15.inv()
        val h = (height + 15) and 15.inv()

        var activeMime = if (useHevc) MediaFormat.MIMETYPE_VIDEO_HEVC else MediaFormat.MIMETYPE_VIDEO_AVC
        val pair = try {
            configureEncoder(activeMime, w, h)
        } catch (e: Exception) {
            if (useHevc) {
                System.err.println("MangustShell HEVC failed, falling back to H.264: ${e.message}")
                activeMime = MediaFormat.MIMETYPE_VIDEO_AVC
                configureEncoder(activeMime, w, h)
            } else {
                lastError = "MediaCodec error: ${unwrap(e).message}"
                System.err.println("MangustShell encoder failed: $lastError")
                return false
            }
        }

        val enc = pair.first
        val surface = pair.second
        val codecId = if (activeMime == MediaFormat.MIMETYPE_VIDEO_HEVC) Protocol.CODEC_HEVC else Protocol.CODEC_H264
        codec = enc
        inputSurface = surface

        val created = createShellVirtualDisplay(surface, w, h, dpi)
        if (!created) {
            System.err.println("MangustShell: failed to create independent VirtualDisplay: $lastError")
            stopEncoderAndDisplay()
            return false
        }

        startEncoderDrain(enc, codecId, w, h)
        return true
    }

    private fun startEncoderDrain(enc: MediaCodec, codecId: Byte, w: Int, h: Int) {
        thread(name = "ShellEncoderDrain", isDaemon = true) {
            val info = MediaCodec.BufferInfo()
            while (running && codec === enc) {
                try {
                    val idx = enc.dequeueOutputBuffer(info, 15_000L)
                    if (idx >= 0) {
                        val buf = enc.getOutputBuffer(idx)
                        if (buf != null && info.size > 0) {
                            buf.position(info.offset)
                            buf.limit(info.offset + info.size)
                            val bytes = ByteArray(info.size)
                            buf.get(bytes)
                            val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
                            val isKey = (info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0
                            if (isConfig) {
                                val pkt = Protocol.encodeVideoConfig(codecId, w, h, 60, bytes)
                                lastCodecConfigPacket = pkt
                                sendFrame(pkt)
                            } else {
                                sendFrame(Protocol.encodeVideoFrame(isKey, info.presentationTimeUs, bytes))
                            }
                        }
                        enc.releaseOutputBuffer(idx, false)
                    }
                } catch (_: Exception) { break }
            }
        }
    }

    /**
     * Seamless in-place resize (Catsla / scrcpy technique):
     * NEVER destroys VirtualDisplay or kills running apps! Swaps only the MediaCodec encoder surface
     * and calls VirtualDisplay.resize(w, h, dpi) + setSurface(newSurface).
     */
    private fun resizeDisplayInPlace(newW: Int, newH: Int, forceDpiUpdate: Boolean = false) {
        val w = (newW + 15) and 15.inv()
        val h = (newH + 15) and 15.inv()
        val curW = (width + 15) and 15.inv()
        val curH = (height + 15) and 15.inv()
        if (!forceDpiUpdate && w == curW && h == curH) return
        val vd = virtualDisplay
        if (vd == null || displayId <= 0) {
            width = w; height = h
            startIndependentDisplay()
            return
        }

        width = w
        height = h
        var activeMime = if (useHevc) MediaFormat.MIMETYPE_VIDEO_HEVC else MediaFormat.MIMETYPE_VIDEO_AVC
        val pair = try {
            configureEncoder(activeMime, w, h)
        } catch (e: Exception) {
            if (useHevc) {
                activeMime = MediaFormat.MIMETYPE_VIDEO_AVC
                configureEncoder(activeMime, w, h)
            } else {
                System.err.println("MangustShell resize encoder failed: ${unwrap(e).message}")
                return
            }
        }

        val oldCodec = codec
        val oldSurface = inputSurface
        val newEnc = pair.first
        val newSurface = pair.second
        val codecId = if (activeMime == MediaFormat.MIMETYPE_VIDEO_HEVC) Protocol.CODEC_HEVC else Protocol.CODEC_H264

        lastCodecConfigPacket = null
        codec = newEnc
        inputSurface = newSurface

        try {
            vd.resize(w, h, activeDpi)
            vd.setSurface(newSurface)
        } catch (e: Exception) {
            System.err.println("MangustShell in-place vd.resize failed: ${unwrap(e).message}")
        }

        startEncoderDrain(newEnc, codecId, w, h)

        try { oldCodec?.stop() } catch (_: Exception) {}
        try { oldCodec?.release() } catch (_: Exception) {}
        try { oldSurface?.release() } catch (_: Exception) {}
        scheduleKeyframes()
    }

    private fun scheduleKeyframes() {
        pushConfigAndKeyframe()
        thread(name = "MangustKeyPulse", isDaemon = true) {
            try {
                for (delayMs in longArrayOf(200L, 450L, 750L, 1100L)) {
                    Thread.sleep(delayMs)
                    if (!running) break
                    pushConfigAndKeyframe()
                }
            } catch (_: Exception) {}
        }
    }

    /**
     * Creates a TRUE independent secondary VirtualDisplay under `com.android.shell` (UID 2000)
     * across Android 12L (API 32) through Android 16 (API 36) including OxygenOS / OneUI / HyperOS.
     */
    @SuppressLint("PrivateApi", "DiscouragedPrivateApi")
    private fun createShellVirtualDisplay(surface: Surface, w: Int, h: Int, density: Int): Boolean {
        val dm = try {
            getShellContext().getSystemService(DisplayManager::class.java)
        } catch (t: Throwable) {
            val real = unwrap(t)
            lastError = "ShellContext failed: ${real.javaClass.simpleName}: ${real.message}"
            System.err.println("MangustShell $lastError")
            return false
        }
        if (dm == null) {
            lastError = "DisplayManager service is null"
            return false
        }

        val flagCandidates = buildList {
            if (Build.VERSION.SDK_INT >= 34) add(FLAGS_API34)
            if (Build.VERSION.SDK_INT >= 33) add(FLAGS_API33)
            add(FLAGS_TRUSTED_BASIC)
            add(FLAGS_MINIMAL)
        }.distinct()

        for (flags in flagCandidates) {
            // Strategy A: Android 13+ VirtualDisplayConfig.Builder
            if (Build.VERSION.SDK_INT >= 33) {
                try {
                    val cfgBuilderCls = Class.forName("android.hardware.display.VirtualDisplayConfig\$Builder")
                    val builder = cfgBuilderCls.getConstructor(
                        String::class.java,
                        Int::class.javaPrimitiveType,
                        Int::class.javaPrimitiveType,
                        Int::class.javaPrimitiveType
                    ).newInstance("MangustProDisplay", w, h, density)
                    cfgBuilderCls.getMethod("setFlags", Int::class.javaPrimitiveType).invoke(builder, flags)
                    cfgBuilderCls.getMethod("setSurface", Surface::class.java).invoke(builder, surface)
                    try {
                        cfgBuilderCls.getMethod("setRequestedRefreshRate", Float::class.javaPrimitiveType)
                            .invoke(builder, 60f)
                    } catch (_: Throwable) {}
                    val cfg = cfgBuilderCls.getMethod("build").invoke(builder)

                    val cfgCls = Class.forName("android.hardware.display.VirtualDisplayConfig")
                    val vd = DisplayManager::class.java
                        .getMethod("createVirtualDisplay", cfgCls)
                        .invoke(dm, cfg) as VirtualDisplay
                    virtualDisplay = vd
                    displayId = vd.display.displayId
                    if (displayId > 0) {
                        System.out.println("MangustShell VirtualDisplay created (Builder) flags=0x${flags.toString(16)} id=$displayId")
                        return true
                    }
                } catch (t: Throwable) {
                    val real = unwrap(t)
                    lastError = "VD(Builder,0x${flags.toString(16)}): ${real.javaClass.simpleName}: ${real.message}"
                    System.err.println("MangustShell $lastError")
                }
            }

            // Strategy B: Classic DisplayManager.createVirtualDisplay(...)
            try {
                val vd = dm.createVirtualDisplay("MangustProDisplay", w, h, density, surface, flags)
                virtualDisplay = vd
                displayId = vd.display.displayId
                if (displayId > 0) {
                    System.out.println("MangustShell VirtualDisplay created (Classic) flags=0x${flags.toString(16)} id=$displayId")
                    return true
                }
            } catch (t: Throwable) {
                val real = unwrap(t)
                lastError = "VD(Classic,0x${flags.toString(16)}): ${real.javaClass.simpleName}: ${real.message}"
                System.err.println("MangustShell $lastError")
            }
        }
        return false
    }

    private fun pushConfigAndKeyframe() {
        lastCodecConfigPacket?.let { sendFrame(it) }
        try {
            codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) })
        } catch (_: Exception) {}
    }

    private fun handleIncoming(data: ByteArray) {
        if (data.isEmpty()) return
        val type = data[0]
        val typeInt = type.toInt() and 0xFF
        val buf = ByteBuffer.wrap(data).order(ByteOrder.BIG_ENDIAN)

        when {
            type == Protocol.RESIZE && data.size >= 5 -> {
                val newW = (buf.getShort(1).toInt() and 0xFFFF).coerceIn(480, 2560)
                val newH = (buf.getShort(3).toInt() and 0xFFFF).coerceIn(320, 1600)
                resizeDisplayInPlace(newW, newH)
            }
            (typeInt and 0xF0) == Protocol.TOUCH_DOWN_MASK && data.size >= 7 -> {
                val slot = typeInt and 0x03
                val x = (buf.getShort(1).toInt() and 0xFFFF).toFloat()
                val y = (buf.getShort(3).toInt() and 0xFFFF).toFloat()
                val hadAny = activeCoords.any { it != null }
                activeCoords[slot] = x to y
                val now = SystemClock.uptimeMillis()
                if (!hadAny) downTimeMs = now
                injectMultiTouch(if (!hadAny) MotionEvent.ACTION_DOWN else MotionEvent.ACTION_POINTER_DOWN, slot, now)
            }
            (typeInt and 0xF0) == Protocol.TOUCH_UP_MASK && data.size >= 7 -> {
                val slot = typeInt and 0x03
                val x = (buf.getShort(1).toInt() and 0xFFFF).toFloat()
                val y = (buf.getShort(3).toInt() and 0xFFFF).toFloat()
                activeCoords[slot] = x to y
                val count = activeCoords.count { it != null }
                val now = SystemClock.uptimeMillis()
                injectMultiTouch(if (count <= 1) MotionEvent.ACTION_UP else MotionEvent.ACTION_POINTER_UP, slot, now)
                activeCoords[slot] = null
                if (count <= 1) scheduleEmptyDisplayCheck()
            }
            type == Protocol.TOUCH_MOVE_MULTI && data.size >= 19 -> {
                val activeMask = data[2].toInt() and 0x0F
                for (slot in 0 until 4) {
                    if ((activeMask and (1 shl slot)) != 0) {
                        val x = (buf.getShort(3 + slot * 4).toInt() and 0xFFFF).toFloat()
                        val y = (buf.getShort(5 + slot * 4).toInt() and 0xFFFF).toFloat()
                        activeCoords[slot] = x to y
                    }
                }
                injectMultiTouch(MotionEvent.ACTION_MOVE, 0, SystemClock.uptimeMillis())
            }
            type == Protocol.KEY_EVENT && data.size >= 4 -> {
                val action = data[1].toInt() and 0xFF
                val kc = buf.getShort(2).toInt() and 0xFFFF
                val now = SystemClock.uptimeMillis()
                when (action) {
                    0 -> injectKey(KeyEvent(now, now, KeyEvent.ACTION_DOWN, kc, 0))
                    1 -> injectKey(KeyEvent(now, now, KeyEvent.ACTION_UP, kc, 0))
                    else -> {
                        injectKey(KeyEvent(now, now, KeyEvent.ACTION_DOWN, kc, 0))
                        injectKey(KeyEvent(now, now, KeyEvent.ACTION_UP, kc, 0))
                    }
                }
                if (kc == KeyEvent.KEYCODE_BACK || kc == KeyEvent.KEYCODE_HOME) {
                    scheduleEmptyDisplayCheck()
                }
            }
            type == Protocol.TEXT_COMMIT && data.size > 1 -> {
                val text = String(data, 1, data.size - 1, StandardCharsets.UTF_8)
                injectUnicodeText(text)
            }
            type == Protocol.CONTROL_JSON && data.size > 1 -> {
                handleShellCommand(JSONObject(String(data, 1, data.size - 1, StandardCharsets.UTF_8)))
            }
        }
    }

    private fun handleShellCommand(json: JSONObject) {
        when (json.optString("cmd")) {
            "request_keyframe" -> pushConfigAndKeyframe()
            "launch_app" -> {
                val pkg = json.optString("package")
                if (pkg.isNotBlank() && displayId > 0) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    consecutiveEmptyChecks = 0
                    clearMultiState()
                    launchOrMoveAppToDisplay(pkg, freeform = false)
                    lastLaunchAtMs = System.currentTimeMillis()
                    hadActiveTaskOnDisplay = true
                    sendMultiState()
                    scheduleKeyframes()
                    pushTasksList()
                }
            }
            "launch_pair" -> {
                val first = json.optString("first")
                val second = json.optString("second")
                val ratio = json.optDouble("ratio", 0.55).coerceIn(0.25, 0.75)
                if (displayId > 0 && first.isNotBlank() && second.isNotBlank()) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    launchMultiGrid(listOf(first, second), ratio, 0.5)
                }
            }
            "launch_multi" -> {
                val arr = json.optJSONArray("packages")
                val pkgs = mutableListOf<String>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val p = arr.optString(i).trim()
                        if (p.isNotBlank() && p !in pkgs) pkgs.add(p)
                    }
                }
                val rx = json.optDouble("ratioX", 0.55).coerceIn(0.25, 0.75)
                val ry = json.optDouble("ratioY", 0.50).coerceIn(0.25, 0.75)
                if (displayId > 0 && pkgs.isNotEmpty()) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    if (pkgs.size == 1) {
                        clearMultiState()
                        launchOrMoveAppToDisplay(pkgs[0], freeform = false)
                        hadActiveTaskOnDisplay = true
                        sendMultiState()
                        scheduleKeyframes()
                        pushTasksList()
                    } else {
                        launchMultiGrid(pkgs.take(4), rx, ry)
                    }
                }
            }
            "add_split_right", "add_window" -> {
                val nextPkg = json.optString("package").trim()
                val rx = json.optDouble("ratioX", splitRatioX).coerceIn(0.25, 0.75)
                val ry = json.optDouble("ratioY", splitRatioY).coerceIn(0.25, 0.75)
                if (displayId > 0 && nextPkg.isNotBlank()) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    val current = buildList {
                        if (multiLayout >= 2 && multiPackages.isNotEmpty()) {
                            addAll(multiPackages)
                        } else {
                            queryTasks(ourDisplayOnly = true).firstOrNull()?.packageName?.let { add(it) }
                        }
                    }.filter { it != nextPkg }.toMutableList()
                    if (current.size >= 4) current[3] = nextPkg else current.add(nextPkg)
                    if (current.size == 1) {
                        clearMultiState()
                        launchOrMoveAppToDisplay(current[0], freeform = false)
                        hadActiveTaskOnDisplay = true
                        sendMultiState()
                        scheduleKeyframes()
                        pushTasksList()
                    } else {
                        launchMultiGrid(current.take(4), rx, ry)
                    }
                }
            }
            "swap_split" -> {
                if (multiLayout >= 2 && multiPackages.size >= 2 && displayId > 0) {
                    val tmpPkg = multiPackages[0]; multiPackages[0] = multiPackages[1]; multiPackages[1] = tmpPkg
                    if (multiTaskIds.size >= 2) {
                        val tmpId = multiTaskIds[0]; multiTaskIds[0] = multiTaskIds[1]; multiTaskIds[1] = tmpId
                    }
                    applyMultiLayout(splitRatioX, splitRatioY, changeModes = true)
                    scheduleKeyframes()
                }
            }
            "expand_main" -> {
                val mainPkg = multiPackages.firstOrNull()
                    ?: queryTasks(ourDisplayOnly = true).firstOrNull()?.packageName
                if (!mainPkg.isNullOrBlank() && displayId > 0) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    clearMultiState()
                    launchOrMoveAppToDisplay(mainPkg, freeform = false)
                    hadActiveTaskOnDisplay = true
                    sendMultiState()
                    scheduleKeyframes()
                    pushTasksList()
                }
            }
            "set_audio" -> {
                val enable = json.optBoolean("enabled", false)
                val opus = json.optBoolean("opus", true)
                if (enable) startRemoteSubmixAudio(opus) else stopRemoteSubmixAudio(notify = true)
            }
            "set_quality" -> {
                val newMbps = json.optInt("bitrateMbps", bitrateMbps).coerceIn(2, 16)
                val newDpi = json.optInt("dpi", dpi).coerceIn(120, 320)
                if (newMbps != bitrateMbps) {
                    bitrateMbps = newMbps
                    try {
                        codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, bitrateMbps * 1_000_000) })
                    } catch (_: Exception) {}
                }
                if (newDpi != dpi) {
                    dpi = newDpi
                    updateAdaptiveDensity(multiLayout)
                }
                scheduleKeyframes()
            }
            "split_resize", "multi_resize" -> {
                val rx = json.optDouble("ratioX", json.optDouble("ratio", splitRatioX)).coerceIn(0.25, 0.75)
                val ry = json.optDouble("ratioY", splitRatioY).coerceIn(0.25, 0.75)
                splitRatioX = rx
                splitRatioY = ry
                applyMultiLayout(rx, ry, changeModes = true)
                scheduleKeyframes()
            }
            "list_tasks" -> pushTasksList()
            "focus_task" -> {
                val tid = json.optInt("taskId", -1)
                if (tid > 0) {
                    lastLaunchAtMs = System.currentTimeMillis()
                    clearMultiState()
                    bringTaskToDisplayFront(tid, freeform = false)
                    val task = queryTasks(ourDisplayOnly = true).firstOrNull { it.taskId == tid }
                    if (task != null) applyWindowBounds(listOf(Triple(task.rawTask, 1, Rect())), changeModes = true)
                    hadActiveTaskOnDisplay = true
                    sendMultiState()
                }
                scheduleKeyframes()
                pushTasksList()
            }
            "close_task" -> {
                val tid = json.optInt("taskId", -1)
                if (tid > 0) removeTaskById(tid)
                scheduleEmptyDisplayCheck()
                pushTasksList()
            }
            "close_all_tasks" -> {
                for (t in queryTasks(ourDisplayOnly = true)) removeTaskById(t.taskId)
                hadActiveTaskOnDisplay = false
                pushTasksList()
                sendFrame(Protocol.encodeServerJson(JSONObject().put("type", "display_empty")))
            }
            "start_hotspot" -> toggleHotspot(true)
            "stop_hotspot" -> toggleHotspot(false)
            "stop" -> running = false
        }
    }

    @SuppressLint("PrivateApi", "WrongConstant")
    private fun toggleHotspot(enable: Boolean) {
        try {
            val tethering = getShellContext().getSystemService("tethering") ?: return
            val tmCls = Class.forName("android.net.TetheringManager")
            if (!enable) {
                tmCls.getMethod("stopTethering", Int::class.javaPrimitiveType).invoke(tethering, 0)
                return
            }
            val reqBuilderCls = Class.forName("android.net.TetheringManager\$TetheringRequest\$Builder")
            val builder = reqBuilderCls.getConstructor(Int::class.javaPrimitiveType).newInstance(0)
            val req = reqBuilderCls.getMethod("build").invoke(builder)
            val reqCls = Class.forName("android.net.TetheringManager\$TetheringRequest")
            val cbCls = Class.forName("android.net.TetheringManager\$StartTetheringCallback")
            val cb = java.lang.reflect.Proxy.newProxyInstance(
                cbCls.classLoader, arrayOf(cbCls)
            ) { _, _, _ -> null }
            val execDirect = java.util.concurrent.Executor { it.run() }
            tmCls.getMethod("startTethering", reqCls, java.util.concurrent.Executor::class.java, cbCls)
                .invoke(tethering, req, execDirect, cb)
        } catch (t: Throwable) {
            System.err.println("MangustShell hotspot note: ${unwrap(t).message}")
        }
    }

    private data class ShellTaskInfo(
        val taskId: Int,
        val packageName: String,
        val taskDisplayId: Int,
        val isVisible: Boolean,
        val rawTask: ActivityManager.RunningTaskInfo,
    )

    @SuppressLint("PrivateApi")
    private fun getAtm(): Any? {
        cachedAtm?.let { return it }
        return try {
            val cls = Class.forName("android.app.ActivityTaskManager")
            cls.getMethod("getService").invoke(null).also { cachedAtm = it }
        } catch (_: Throwable) {
            null
        }
    }

    @SuppressLint("PrivateApi")
    private fun queryTasks(ourDisplayOnly: Boolean): List<ShellTaskInfo> {
        val atm = getAtm() ?: return emptyList()
        val rawList: List<*> = try {
            val atmCls = Class.forName("android.app.IActivityTaskManager")
            val m4 = atmCls.methods.firstOrNull { it.name == "getTasks" && it.parameterTypes.size == 4 }
            val m3 = atmCls.methods.firstOrNull { it.name == "getTasks" && it.parameterTypes.size == 3 }
            val m1 = atmCls.methods.firstOrNull { it.name == "getTasks" && it.parameterTypes.size == 1 }
            val res = when {
                m4 != null && ourDisplayOnly -> m4.invoke(atm, 40, false, false, displayId)
                m4 != null -> m4.invoke(atm, 40, false, false, -1)
                m3 != null -> m3.invoke(atm, 40, false, false)
                m1 != null -> m1.invoke(atm, 40)
                else -> null
            }
            (res as? List<*>) ?: emptyList<Any>()
        } catch (_: Throwable) {
            emptyList<Any>()
        }

        val out = mutableListOf<ShellTaskInfo>()
        for (item in rawList) {
            if (item !is ActivityManager.RunningTaskInfo) continue
            val tDisplay = try { item.javaClass.getField("displayId").getInt(item) } catch (_: Throwable) { -1 }
            if (ourDisplayOnly && tDisplay != displayId) continue
            val topType = try { item.javaClass.getField("topActivityType").getInt(item) } catch (_: Throwable) { 1 }
            if (topType != 1) continue // ACTIVITY_TYPE_STANDARD only (exclude launcher/recents)
            val pkg = item.topActivity?.packageName ?: item.baseActivity?.packageName ?: continue
            if (pkg == "com.android.systemui" || pkg == "pro.mangust.tesla") continue
            val vis = try {
                item.javaClass.getField("isVisible").getBoolean(item)
            } catch (_: Throwable) {
                try { item.javaClass.getField("isRunning").getBoolean(item) } catch (_: Throwable) { true }
            }
            out.add(ShellTaskInfo(item.taskId, pkg, tDisplay, vis, item))
        }
        return out
    }

    @SuppressLint("PrivateApi")
    private fun setTaskResizeable(taskId: Int) {
        val atm = getAtm() ?: return
        try {
            val atmCls = Class.forName("android.app.IActivityTaskManager")
            // 4 = RESIZE_MODE_FORCE_RESIZEABLE (Catsla-verified on Android 12L-16)
            atmCls.getMethod("setTaskResizeable", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
                .invoke(atm, taskId, 4)
        } catch (_: Throwable) {}
    }

    /**
     * Catsla-exact Android 14/15 WM Shell transaction engine:
     * - `changeModes = true`: sets windowingMode + bounds + 3-arg reorder(token, true, true) and commits
     *   via `WindowOrganizer.startNewTransition(TRANSIT_CHANGE = 6, wct)` so Android 14/15 WM Shell
     *   actually executes mode transitions (Fullscreen <-> 2/3/4-window freeform & swaps)!
     * - `changeModes = false`: live divider resize via `setBounds` + `setBoundsChangeTransaction(token, rect)`
     *   + `applyTransaction(wct)` (followed by `startNewTransition(6, wct)` fallback if bounds didn't stick).
     */
    @SuppressLint("PrivateApi")
    private fun applyWindowBounds(
        targets: List<Triple<ActivityManager.RunningTaskInfo, Int, Rect>>,
        changeModes: Boolean = true,
    ) {
        if (targets.isEmpty()) return
        for ((task, mode, _) in targets) {
            if (mode == 5) setTaskResizeable(task.taskId)
        }
        var applied = false
        try {
            val wctCls = Class.forName("android.window.WindowContainerTransaction")
            val tokenCls = Class.forName("android.window.WindowContainerToken")
            val orgCls = Class.forName("android.window.WindowOrganizer")
            val wct = wctCls.getConstructor().newInstance()
            val organizer = orgCls.getConstructor().newInstance()
            val tokenField = ActivityManager.RunningTaskInfo::class.java.getField("token")
            val setBounds = wctCls.getMethod("setBounds", tokenCls, Rect::class.java)

            if (!changeModes) {
                val setBoundsChange = try {
                    wctCls.getMethod("setBoundsChangeTransaction", tokenCls, Rect::class.java)
                } catch (_: Throwable) { null }
                for ((task, _, rect) in targets) {
                    val token = tokenField.get(task) ?: continue
                    setBounds.invoke(wct, token, rect)
                    setBoundsChange?.invoke(wct, token, rect)
                }
                orgCls.getMethod("applyTransaction", wctCls).invoke(organizer, wct)
                applied = true
            } else {
                val setMode = wctCls.getMethod("setWindowingMode", tokenCls, Int::class.javaPrimitiveType)
                val reorder3 = try {
                    wctCls.getMethod("reorder", tokenCls, Boolean::class.javaPrimitiveType, Boolean::class.javaPrimitiveType)
                } catch (_: Throwable) { null }
                val reorder2 = try {
                    wctCls.getMethod("reorder", tokenCls, Boolean::class.javaPrimitiveType)
                } catch (_: Throwable) { null }

                for ((task, mode, rect) in targets) {
                    val token = tokenField.get(task) ?: continue
                    setMode.invoke(wct, token, mode)
                    setBounds.invoke(wct, token, if (mode == 1) Rect() else rect)
                    if (reorder3 != null) reorder3.invoke(wct, token, true, true)
                    else reorder2?.invoke(wct, token, true)
                }

                val startTrans = try {
                    orgCls.getMethod("startNewTransition", Int::class.javaPrimitiveType, wctCls)
                } catch (_: Throwable) { null }
                if (startTrans != null) {
                    startTrans.invoke(organizer, 6 /* TRANSIT_CHANGE */, wct)
                } else {
                    orgCls.getMethod("applyTransaction", wctCls).invoke(organizer, wct)
                }
                applied = true
            }
        } catch (t: Throwable) {
            System.err.println("MangustShell WindowOrganizer note: ${unwrap(t).message}")
        }

        // Also mirror via IActivityTaskManager.resizeTask for immediate WM bounds consistency on OxygenOS
        if (!applied || !changeModes) {
            val atm = getAtm()
            if (atm != null) {
                try {
                    val atmCls = Class.forName("android.app.IActivityTaskManager")
                    val resizeM = atmCls.getMethod("resizeTask", Int::class.javaPrimitiveType, Rect::class.java, Int::class.javaPrimitiveType)
                    for ((task, _, rect) in targets) {
                        if (!rect.isEmpty) resizeM.invoke(atm, task.taskId, rect, 2)
                    }
                    applied = true
                } catch (_: Throwable) {}
            }
        }
        if (!applied) {
            for ((task, _, rect) in targets) {
                if (!rect.isEmpty) {
                    execArgs("am", "task", "resize", "${task.taskId}", "${rect.left}", "${rect.top}", "${rect.right}", "${rect.bottom}")
                }
            }
        }
    }

    @SuppressLint("PrivateApi")
    private fun bringTaskToDisplayFront(taskId: Int, freeform: Boolean = false, bounds: Rect? = null): Boolean {
        val atm = getAtm() ?: return false
        return try {
            val atmCls = Class.forName("android.app.IActivityTaskManager")
            val optsObj = ActivityOptions.makeBasic().apply {
                launchDisplayId = displayId
            }
            if (freeform) {
                try {
                    ActivityOptions::class.java.getMethod("setLaunchWindowingMode", Int::class.javaPrimitiveType)
                        .invoke(optsObj, 5)
                } catch (_: Throwable) {}
                if (bounds != null && !bounds.isEmpty) {
                    try { optsObj.setLaunchBounds(bounds) } catch (_: Throwable) {}
                }
            } else {
                try {
                    ActivityOptions::class.java.getMethod("setLaunchWindowingMode", Int::class.javaPrimitiveType)
                        .invoke(optsObj, 1)
                } catch (_: Throwable) {}
            }
            val res = atmCls.getMethod("startActivityFromRecents", Int::class.javaPrimitiveType, Bundle::class.java)
                .invoke(atm, taskId, optsObj.toBundle()) as? Int ?: 0
            try {
                atmCls.getMethod("setFocusedTask", Int::class.javaPrimitiveType).invoke(atm, taskId)
            } catch (_: Throwable) {}
            res >= 0
        } catch (t: Throwable) {
            System.err.println("MangustShell bringTaskToDisplayFront note: ${unwrap(t).message}")
            false
        }
    }

    @SuppressLint("PrivateApi")
    private fun removeTaskById(taskId: Int) {
        val atm = getAtm()
        if (atm != null) {
            try {
                val atmCls = Class.forName("android.app.IActivityTaskManager")
                atmCls.getMethod("removeTask", Int::class.javaPrimitiveType).invoke(atm, taskId)
                return
            } catch (_: Throwable) {}
        }
        execArgs("cmd", "activity", "remove-task", "$taskId")
    }

    /**
     * Catsla-grade app launch:
     * 1. Uses ProcessBuilder directly (ZERO sh -c, so `$HomeActivity` in YouTube/etc. is NEVER corrupted!).
     * 2. Transfers existing tasks (even on display 0) via IActivityTaskManager.startActivityFromRecents,
     *    verifying the task actually landed on `displayId` and falling back to direct `am start` if not.
     * 3. Resets single apps cleanly to fullscreen (`windowingMode = 1`, empty Rect) after Split-Screen.
     */
    private fun launchOrMoveAppToDisplay(pkg: String, freeform: Boolean = false, bounds: Rect? = null): ShellTaskInfo? {
        val winMode = if (freeform) 5 else 1
        val allTasks = queryTasks(ourDisplayOnly = false)
        val existing = allTasks.firstOrNull { it.packageName == pkg && it.taskDisplayId == displayId }
            ?: allTasks.firstOrNull { it.packageName == pkg }

        if (existing != null) {
            if (existing.taskDisplayId != displayId) {
                try {
                    val atm = getAtm()
                    val atmCls = Class.forName("android.app.IActivityTaskManager")
                    atmCls.getMethod("moveRootTaskToDisplay", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
                        .invoke(atm, existing.taskId, displayId)
                } catch (_: Throwable) {}
            }
            bringTaskToDisplayFront(existing.taskId, freeform = freeform, bounds = bounds)
            Thread.sleep(220)
            val moved = queryTasks(ourDisplayOnly = true).firstOrNull { it.packageName == pkg }
            if (moved != null) {
                if (!freeform) {
                    applyWindowBounds(listOf(Triple(moved.rawTask, 1, Rect())), changeModes = true)
                } else if (bounds != null) {
                    applyWindowBounds(listOf(Triple(moved.rawTask, 5, bounds)), changeModes = true)
                }
                return moved
            }
        }

        val comp = resolveLauncherActivity(pkg)
        if (comp.isNotBlank()) {
            execArgs(
                "am", "start",
                "--display", "$displayId",
                "--windowingMode", "$winMode",
                "--activity-bring-to-front",
                "-a", "android.intent.action.MAIN",
                "-c", "android.intent.category.LAUNCHER",
                "-f", "0x10200000",
                "-n", comp
            )
        } else {
            execArgs(
                "cmd", "activity", "start-activity",
                "--display", "$displayId",
                "--windowingMode", "$winMode",
                "-a", "android.intent.action.MAIN",
                "-c", "android.intent.category.LAUNCHER",
                "-f", "0x10200000",
                pkg
            )
        }

        // Wait up to 2.2s for cold-starting apps (Waze/YouTube/Maps) to attach to displayId
        for (i in 0 until 22) {
            val found = queryTasks(ourDisplayOnly = true).firstOrNull { it.packageName == pkg }
            if (found != null) {
                if (!freeform) {
                    applyWindowBounds(listOf(Triple(found.rawTask, 1, Rect())), changeModes = true)
                } else if (bounds != null) {
                    applyWindowBounds(listOf(Triple(found.rawTask, 5, bounds)), changeModes = true)
                }
                return found
            }
            Thread.sleep(100)
        }
        return null
    }

    private fun updateAdaptiveDensity(windowCount: Int) {
        val target = when {
            windowCount >= 4 -> (dpi * 0.70f).toInt().coerceIn(120, 150)
            windowCount == 3 -> (dpi * 0.80f).toInt().coerceIn(130, 175)
            windowCount == 2 -> (dpi * 0.92f).toInt().coerceIn(140, 210)
            else -> dpi
        }
        if (target == activeDpi) return
        activeDpi = target
        if (virtualDisplay != null && displayId > 0) {
            resizeDisplayInPlace(width, height, forceDpiUpdate = true)
        }
    }

    private fun clearMultiState() {
        multiLayout = 1
        multiPackages.clear()
        multiTaskIds.clear()
        updateAdaptiveDensity(1)
    }

    private fun sendMultiState() {
        sendFrame(Protocol.encodeServerJson(JSONObject().apply {
            put("type", "split_state")
            put("active", multiLayout >= 2)
            put("layout", multiLayout)
            put("ratio", splitRatioX)
            put("ratioX", splitRatioX)
            put("ratioY", splitRatioY)
        }))
    }

    private fun computeMultiRects(count: Int, rx: Double, ry: Double): List<Rect> {
        val sx = (width * rx).toInt().coerceIn(200, width - 200)
        val sy = (height * ry).toInt().coerceIn(180, height - 180)
        return when (count) {
            2 -> listOf(
                Rect(0, 0, sx, height),
                Rect(sx, 0, width, height),
            )
            3 -> listOf(
                Rect(0, 0, sx, height),     // Left large (e.g. Waze)
                Rect(sx, 0, width, sy),     // Top-Right (e.g. YouTube)
                Rect(sx, sy, width, height) // Bottom-Right (e.g. Spotify/Telegram)
            )
            else -> listOf(
                Rect(0, 0, sx, sy),         // Top-Left
                Rect(sx, 0, width, sy),     // Top-Right
                Rect(0, sy, sx, height),    // Bottom-Left
                Rect(sx, sy, width, height) // Bottom-Right
            )
        }
    }

    private fun launchMultiGrid(pkgs: List<String>, rx: Double, ry: Double) {
        val clean = pkgs.distinct().take(4)
        if (clean.size < 2) return
        execArgs("settings", "put", "global", "enable_freeform_support", "1")
        execArgs("settings", "put", "global", "force_resizable_activities", "1")

        multiLayout = clean.size
        multiPackages.clear()
        multiPackages.addAll(clean)
        multiTaskIds.clear()
        splitRatioX = rx
        splitRatioY = ry
        hadActiveTaskOnDisplay = true
        updateAdaptiveDensity(clean.size)

        val rects = computeMultiRects(clean.size, rx, ry)
        for (i in clean.indices) {
            val t = launchOrMoveAppToDisplay(clean[i], freeform = true, bounds = rects[i])
            multiTaskIds.add(t?.taskId ?: -1)
        }

        sendMultiState()
        applyMultiLayout(rx, ry, changeModes = true)
        thread(name = "MangustMultiSettle", isDaemon = true) {
            try {
                Thread.sleep(350)
                if (running && multiLayout == clean.size) applyMultiLayout(splitRatioX, splitRatioY, changeModes = true)
                Thread.sleep(550)
                if (running && multiLayout == clean.size) applyMultiLayout(splitRatioX, splitRatioY, changeModes = true)
            } catch (_: Exception) {}
        }
        scheduleKeyframes()
        pushTasksList()
    }

    private fun applyMultiLayout(rx: Double, ry: Double, changeModes: Boolean) {
        if (displayId <= 0 || multiLayout < 2) return
        val rects = computeMultiRects(multiLayout, rx, ry)
        val onOurs = queryTasks(ourDisplayOnly = true)
        val usedIds = HashSet<Int>()
        val batch = mutableListOf<Triple<ActivityManager.RunningTaskInfo, Int, Rect>>()

        for (i in 0 until multiLayout) {
            val wantId = multiTaskIds.getOrNull(i) ?: -1
            val wantPkg = multiPackages.getOrNull(i) ?: ""
            val found = onOurs.firstOrNull { it.taskId == wantId && it.taskId !in usedIds }
                ?: onOurs.firstOrNull { wantPkg.isNotBlank() && it.packageName == wantPkg && it.taskId !in usedIds }
                ?: onOurs.firstOrNull { it.taskId !in usedIds }
            if (found != null) {
                usedIds.add(found.taskId)
                while (multiTaskIds.size <= i) multiTaskIds.add(-1)
                multiTaskIds[i] = found.taskId
                batch.add(Triple(found.rawTask, 5, rects[i]))
            }
        }
        if (batch.isNotEmpty()) {
            applyWindowBounds(batch, changeModes = changeModes)
        }
    }

    private fun checkEmptyDisplayNow() {
        if (!running || displayId <= 0 || !hadActiveTaskOnDisplay) return
        if (System.currentTimeMillis() - lastLaunchAtMs < 6500L) return
        val onOurs = queryTasks(ourDisplayOnly = true)
        val anyVisible = onOurs.any { it.isVisible }
        if (onOurs.isEmpty() || !anyVisible) {
            consecutiveEmptyChecks++
            if (consecutiveEmptyChecks < 2) return
            consecutiveEmptyChecks = 0
            hadActiveTaskOnDisplay = false
            clearMultiState()
            pushTasksList()
            sendFrame(Protocol.encodeServerJson(JSONObject().put("type", "display_empty")))
        } else {
            consecutiveEmptyChecks = 0
        }
    }

    private fun scheduleEmptyDisplayCheck() {
        if (!hadActiveTaskOnDisplay) return
        thread(name = "MangustEmptyCheck", isDaemon = true) {
            try {
                Thread.sleep(280)
                checkEmptyDisplayNow()
                if (hadActiveTaskOnDisplay) {
                    Thread.sleep(500)
                    checkEmptyDisplayNow()
                }
            } catch (_: Exception) {}
        }
    }

    private fun startDisplayTaskWatchdog() {
        thread(name = "MangustTaskWatchdog", isDaemon = true) {
            while (running) {
                try {
                    Thread.sleep(1100)
                    if (hadActiveTaskOnDisplay) checkEmptyDisplayNow()
                } catch (_: Exception) {}
            }
        }
    }

    private fun resolveLauncherActivity(pkg: String): String {
        val out = execArgs("cmd", "package", "resolve-activity", "--brief", "-c", "android.intent.category.LAUNCHER", pkg)
        return out.lines().lastOrNull { it.contains("/") }?.trim() ?: ""
    }

    private fun resizeTopTwoTasks(splitX: Int) {
        val ids = listTaskIdsOnDisplay()
        if (ids.size >= 2) {
            exec("am task resize ${ids[0]} 0 0 $splitX $height")
            exec("am task resize ${ids[1]} $splitX 0 $width $height")
        }
    }

    private fun listTaskIdsOnDisplay(): List<Int> {
        val direct = queryTasks(ourDisplayOnly = true).map { it.taskId }
        if (direct.isNotEmpty()) return direct
        return emptyList()
    }

    private fun pushTasksList() {
        val tasks = queryTasks(ourDisplayOnly = true)
        val arr = JSONArray()
        val seen = HashSet<Int>()
        for (t in tasks) {
            if (!seen.add(t.taskId)) continue
            arr.put(JSONObject().apply {
                put("taskId", t.taskId)
                put("package", t.packageName)
                put("label", t.packageName.substringAfterLast('.'))
            })
        }
        sendFrame(Protocol.encodeServerJson(JSONObject().apply { put("type", "tasks"); put("items", arr) }))
    }

    private fun injectKey(ev: KeyEvent) {
        setDisplayId(ev, displayId)
        injectEvent(ev)
    }

    private fun injectMultiTouch(actionBase: Int, changedSlot: Int, eventTime: Long) {
        val entries = mutableListOf<Pair<Int, Pair<Float, Float>>>()
        for (i in 0 until 4) activeCoords[i]?.let { entries.add(i to it) }
        if (entries.isEmpty()) return

        val props = Array(entries.size) { idx ->
            MotionEvent.PointerProperties().apply { id = entries[idx].first; toolType = MotionEvent.TOOL_TYPE_FINGER }
        }
        val coords = Array(entries.size) { idx ->
            MotionEvent.PointerCoords().apply {
                x = entries[idx].second.first; y = entries[idx].second.second
                pressure = 1.0f; size = 1.0f
            }
        }
        val ptrIndex = entries.indexOfFirst { it.first == changedSlot }.coerceAtLeast(0)
        val action = if (actionBase == MotionEvent.ACTION_POINTER_DOWN || actionBase == MotionEvent.ACTION_POINTER_UP) {
            actionBase or (ptrIndex shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)
        } else actionBase

        val ev = MotionEvent.obtain(
            downTimeMs, eventTime, action, entries.size, props, coords,
            0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0
        )
        setDisplayId(ev, displayId)
        injectEvent(ev)
        ev.recycle()
    }

    @SuppressLint("PrivateApi")
    private fun setDisplayId(event: InputEvent, id: Int) {
        if (id < 0) return
        try { InputEvent::class.java.getMethod("setDisplayId", Int::class.javaPrimitiveType).invoke(event, id) } catch (_: Exception) {}
    }

    @SuppressLint("PrivateApi")
    private fun injectEvent(event: InputEvent) {
        try {
            val cls = Class.forName("android.hardware.input.InputManagerGlobal")
            val im = cls.getMethod("getInstance").invoke(null)
            cls.getMethod("injectInputEvent", InputEvent::class.java, Int::class.javaPrimitiveType).invoke(im, event, 0)
        } catch (_: Exception) {
            try {
                val cls = Class.forName("android.hardware.input.InputManager")
                val im = cls.getMethod("getInstance").invoke(null)
                cls.getMethod("injectInputEvent", InputEvent::class.java, Int::class.javaPrimitiveType).invoke(im, event, 0)
            } catch (_: Exception) {}
        }
    }

    private fun execArgs(vararg args: String): String = try {
        val p = ProcessBuilder(*args).redirectErrorStream(true).start()
        val text = p.inputStream.bufferedReader().readText()
        p.waitFor()
        text
    } catch (_: Exception) { "" }

    private fun exec(cmd: String): String = try {
        val p = Runtime.getRuntime().exec(arrayOf("sh", "-c", cmd))
        val text = p.inputStream.bufferedReader().readText()
        p.waitFor()
        text
    } catch (_: Exception) { "" }

    @SuppressLint("NewApi")
    private fun createAttributedShellContext(): Context {
        val base = getShellContext()
        return object : ContextWrapper(base) {
            override fun getPackageName(): String = "com.android.shell"
            override fun getOpPackageName(): String = "com.android.shell"
            override fun getAttributionSource(): AttributionSource {
                return if (Build.VERSION.SDK_INT >= 31) {
                    AttributionSource.Builder(android.os.Process.myUid())
                        .setPackageName("com.android.shell")
                        .build()
                } else {
                    super.getAttributionSource()
                }
            }
        }
    }

    /**
     * Injects full Unicode text (including Ukrainian Cyrillic like "Київ Хрещатик") directly onto
     * `displayId` without requiring a custom IME on the phone (scrcpy clipboard + KEYCODE_PASTE method).
     */
    private fun injectUnicodeText(text: String) {
        if (text.isEmpty() || displayId <= 0) return
        val isSimpleAscii = text.all { it.code in 0x21..0x7E && it !in "'\"\\`$;&|<>()[]{}" }
        if (isSimpleAscii) {
            execArgs("input", "-d", "$displayId", "text", text)
            return
        }
        var copied = false
        try {
            val ctx = createAttributedShellContext()
            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("mangust", text))
                copied = true
            }
        } catch (t: Throwable) {
            System.err.println("MangustShell clipboard note: ${unwrap(t).message}")
        }
        if (!copied) {
            try {
                val cmCls = Class.forName("android.content.IClipboard\$Stub")
                val smCls = Class.forName("android.os.ServiceManager")
                val binder = smCls.getMethod("getService", String::class.java).invoke(null, "clipboard")
                if (binder != null) {
                    val iclip = cmCls.getMethod("asInterface", android.os.IBinder::class.java).invoke(null, binder)
                    val clip = ClipData.newPlainText("mangust", text)
                    val m = iclip.javaClass.methods.firstOrNull { it.name == "setPrimaryClip" }
                    if (m != null) {
                        val params = m.parameterTypes
                        val args = Array<Any?>(params.size) { idx ->
                            when {
                                idx == 0 -> clip
                                params[idx] == String::class.java && idx == 1 -> "com.android.shell"
                                params[idx] == String::class.java -> null
                                params[idx] == Int::class.javaPrimitiveType -> 0
                                else -> null
                            }
                        }
                        m.invoke(iclip, *args)
                        copied = true
                    }
                }
            } catch (t: Throwable) {
                System.err.println("MangustShell IClipboard fallback note: ${unwrap(t).message}")
            }
        }
        if (copied) {
            Thread.sleep(60)
            val now = SystemClock.uptimeMillis()
            injectKey(KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_PASTE, 0))
            injectKey(KeyEvent(now, now + 20, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_PASTE, 0))
        } else {
            val asciiSafe = text.replace(" ", "%s")
            execArgs("input", "-d", "$displayId", "text", asciiSafe)
        }
    }

    @SuppressLint("MissingPermission", "NewApi")
    private fun startRemoteSubmixAudio(useOpus: Boolean) {
        stopRemoteSubmixAudio()
        try {
            val sampleRate = 48_000
            val channelMask = AudioFormat.CHANNEL_IN_STEREO
            val encoding = AudioFormat.ENCODING_PCM_16BIT
            val fmt = AudioFormat.Builder()
                .setSampleRate(sampleRate)
                .setChannelMask(channelMask)
                .setEncoding(encoding)
                .build()
            val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelMask, encoding).coerceAtLeast(3840)
            val shellCtx = createAttributedShellContext()
            val errors = mutableListOf<String>()

            // Android 13-16 scrcpy technique: attributed FakeShellContext (UID 2000 + com.android.shell)
            // + AudioAttributes.Builder.setInternalCapturePreset(REMOTE_SUBMIX).
            fun tryBuildRecorder(mode: Int): AudioRecord? = try {
                val r = when (mode) {
                    0 -> {
                        val rb = AudioRecord.Builder()
                            .setAudioFormat(fmt)
                            .setBufferSizeInBytes(minBuf * 8)
                        try {
                            AudioRecord.Builder::class.java
                                .getMethod("setContext", Context::class.java)
                                .invoke(rb, shellCtx)
                        } catch (_: Throwable) {}
                        val ab = android.media.AudioAttributes.Builder()
                        android.media.AudioAttributes.Builder::class.java
                            .getMethod("setInternalCapturePreset", Int::class.javaPrimitiveType)
                            .invoke(ab, MediaRecorder.AudioSource.REMOTE_SUBMIX)
                        AudioRecord.Builder::class.java
                            .getMethod("setAudioAttributes", android.media.AudioAttributes::class.java)
                            .invoke(rb, ab.build())
                        rb.build()
                    }
                    1 -> {
                        val rb = AudioRecord.Builder()
                            .setAudioSource(MediaRecorder.AudioSource.REMOTE_SUBMIX)
                            .setAudioFormat(fmt)
                            .setBufferSizeInBytes(minBuf * 8)
                        try {
                            AudioRecord.Builder::class.java
                                .getMethod("setContext", Context::class.java)
                                .invoke(rb, shellCtx)
                        } catch (_: Throwable) {}
                        rb.build()
                    }
                    else -> AudioRecord(
                        MediaRecorder.AudioSource.REMOTE_SUBMIX,
                        sampleRate,
                        channelMask,
                        encoding,
                        minBuf * 8
                    )
                }
                if (r.state == AudioRecord.STATE_INITIALIZED) r else {
                    errors.add("m$mode:uninit")
                    r.release()
                    null
                }
            } catch (t: Throwable) {
                errors.add("m$mode:${unwrap(t).message ?: unwrap(t).javaClass.simpleName}")
                null
            }

            val rec = tryBuildRecorder(0) ?: tryBuildRecorder(1) ?: tryBuildRecorder(2)
            if (rec == null) {
                val detail = errors.joinToString("; ").take(140)
                System.err.println("MangustShell audio capture unavailable: $detail")
                sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                    put("type", "audio_status")
                    put("active", false)
                    put("message", "Звук авто працює через Bluetooth Tesla (Android 15 обмежив REMOTE_SUBMIX: $detail)")
                }))
                return
            }

            val frameBytes = 3840 // 20 ms stereo 48kHz 16-bit
            var opusEnc: MediaCodec? = null
            if (useOpus) {
                try {
                    val opusFmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, sampleRate, 2).apply {
                        setInteger(MediaFormat.KEY_BIT_RATE, 96_000)
                        setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, frameBytes * 2)
                    }
                    opusEnc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS).apply {
                        configure(opusFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                        start()
                    }
                } catch (_: Exception) {
                    opusEnc = null
                }
            }

            audioRecord = rec
            audioOpus = opusEnc
            audioStreaming = true
            rec.startRecording()

            sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "audio_status")
                put("active", true)
                put("codec", if (opusEnc != null) "Opus 96k" else "PCM16")
            }))

            thread(name = "MangustShellAudio", isDaemon = true) {
                val buf = ByteArray(frameBytes)
                val info = MediaCodec.BufferInfo()
                while (running && audioStreaming && audioRecord === rec) {
                    val read = try { rec.read(buf, 0, buf.size) } catch (_: Exception) { -1 }
                    if (read <= 0) continue
                    val tsUs = System.nanoTime() / 1000L
                    if (opusEnc != null) {
                        try {
                            val inIdx = opusEnc.dequeueInputBuffer(5000L)
                            if (inIdx >= 0) {
                                opusEnc.getInputBuffer(inIdx)?.apply { clear(); put(buf, 0, read) }
                                opusEnc.queueInputBuffer(inIdx, 0, read, tsUs, 0)
                            }
                            while (true) {
                                val outIdx = opusEnc.dequeueOutputBuffer(info, 0L)
                                if (outIdx < 0) break
                                val outBuf = opusEnc.getOutputBuffer(outIdx)
                                if (outBuf != null && info.size > 0 && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                                    outBuf.position(info.offset)
                                    outBuf.limit(info.offset + info.size)
                                    val encoded = ByteArray(info.size)
                                    outBuf.get(encoded)
                                    sendFrame(Protocol.encodeAudioFrame(isOpus = true, info.presentationTimeUs, encoded))
                                }
                                opusEnc.releaseOutputBuffer(outIdx, false)
                            }
                        } catch (_: Exception) {}
                    } else {
                        val slice = if (read == buf.size) buf.copyOf() else buf.copyOf(read)
                        sendFrame(Protocol.encodeAudioFrame(isOpus = false, tsUs, slice))
                    }
                }
            }
        } catch (t: Throwable) {
            System.err.println("MangustShell audio error: ${unwrap(t).message}")
            sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "audio_status"); put("active", false); put("message", "Помилка аудіо: ${unwrap(t).message}")
            }))
        }
    }

    private fun stopRemoteSubmixAudio(notify: Boolean = false) {
        val wasRunning = audioStreaming
        audioStreaming = false
        try { audioRecord?.stop() } catch (_: Exception) {}
        try { audioRecord?.release() } catch (_: Exception) {}
        audioRecord = null
        try { audioOpus?.stop() } catch (_: Exception) {}
        try { audioOpus?.release() } catch (_: Exception) {}
        audioOpus = null
        if (notify || wasRunning) {
            sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "audio_status"); put("active", false)
            }))
        }
    }

    private fun stopEncoderAndDisplay() {
        stopRemoteSubmixAudio(notify = false)
        try { virtualDisplay?.release() } catch (_: Exception) {}
        virtualDisplay = null
        try { codec?.stop() } catch (_: Exception) {}
        try { codec?.release() } catch (_: Exception) {}
        codec = null
        try { inputSurface?.release() } catch (_: Exception) {}
        inputSurface = null
        displayId = -1
    }
}
