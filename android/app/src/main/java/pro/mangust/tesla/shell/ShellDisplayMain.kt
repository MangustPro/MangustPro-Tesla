package pro.mangust.tesla.shell

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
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
    @Volatile private var useHevc: Boolean = false
    @Volatile private var bitrateMbps: Int = 8
    @Volatile private var lastError: String = ""
    @Volatile private var lastCodecConfigPacket: ByteArray? = null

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
    private fun resizeDisplayInPlace(newW: Int, newH: Int) {
        val w = (newW + 15) and 15.inv()
        val h = (newH + 15) and 15.inv()
        val curW = (width + 15) and 15.inv()
        val curH = (height + 15) and 15.inv()
        if (w == curW && h == curH) return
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
            vd.resize(w, h, dpi)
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
                Thread.sleep(200)
                if (running) pushConfigAndKeyframe()
                Thread.sleep(450)
                if (running) pushConfigAndKeyframe()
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
                    val comp = resolveLauncherActivity(pkg)
                    if (comp.isNotBlank()) exec("am start --display $displayId -n $comp")
                    else exec("cmd activity start-activity --display $displayId -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $pkg")
                    scheduleKeyframes()
                    pushTasksList()
                }
            }
            "launch_pair" -> {
                val first = json.optString("first")
                val second = json.optString("second")
                val ratio = json.optDouble("ratio", 0.55).coerceIn(0.25, 0.75)
                val splitX = (width * ratio).toInt()
                if (displayId > 0) {
                    exec("settings put global enable_freeform_support 1")
                    val c1 = resolveLauncherActivity(first)
                    val c2 = resolveLauncherActivity(second)
                    if (c1.isNotBlank()) exec("am start --display $displayId --windowingMode 5 -n $c1")
                    if (c2.isNotBlank()) exec("am start --display $displayId --windowingMode 5 -n $c2")
                    resizeTopTwoTasks(splitX)
                    scheduleKeyframes()
                    pushTasksList()
                }
            }
            "split_resize" -> resizeTopTwoTasks((width * json.optDouble("ratio", 0.5).coerceIn(0.25, 0.75)).toInt())
            "list_tasks" -> pushTasksList()
            "focus_task" -> {
                val tid = json.optInt("taskId", -1)
                if (tid > 0) exec("am stack move-top-activity-to-pinned-stack $tid 0 0 $width $height")
                pushConfigAndKeyframe()
            }
            "close_task" -> {
                val tid = json.optInt("taskId", -1)
                if (tid > 0) exec("cmd activity remove-task $tid")
                pushTasksList()
            }
            "close_all_tasks" -> {
                for (tid in listTaskIdsOnDisplay()) exec("cmd activity remove-task $tid")
                pushTasksList()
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

    private fun resolveLauncherActivity(pkg: String): String {
        val out = exec("cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $pkg")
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
        val out = exec("am stack list")
        return Regex("""taskId=(\d+)""").findAll(out).mapNotNull { it.groupValues[1].toIntOrNull() }.distinct().toList()
    }

    private fun pushTasksList() {
        val out = exec("am stack list")
        val arr = JSONArray()
        for (m in Regex("""taskId=(\d+):\s+([a-zA-Z0-9_.]+)/""").findAll(out)) {
            val tid = m.groupValues[1].toIntOrNull() ?: continue
            val pkg = m.groupValues[2]
            arr.put(JSONObject().apply {
                put("taskId", tid)
                put("package", pkg)
                put("label", pkg.substringAfterLast('.'))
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

    private fun exec(cmd: String): String = try {
        val p = Runtime.getRuntime().exec(arrayOf("sh", "-c", cmd))
        val text = p.inputStream.bufferedReader().readText()
        p.waitFor()
        text
    } catch (_: Exception) { "" }

    private fun stopEncoderAndDisplay() {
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
