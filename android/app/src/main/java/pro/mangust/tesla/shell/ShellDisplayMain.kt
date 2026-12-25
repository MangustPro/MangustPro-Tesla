package pro.mangust.tesla.shell

import android.annotation.SuppressLint
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.net.LocalSocket
import android.net.LocalSocketAddress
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
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
import kotlin.concurrent.thread

/**
 * MangustPro Privileged Independent Virtual Display Server (UID 2000 / shell, ZERO root, ZERO screen mirroring!).
 *
 * Creates a TRUE secondary Android Virtual Display using DisplayManagerGlobal + VirtualDisplayConfig
 * attributed to `com.android.shell` (the exact scrcpy 3.x `--new-display` technique for Android 12L–15):
 * - Physical phone screen remains 100% FREE (use your phone normally or lock it!)
 * - Dedicated H.264 / H.265 hardware MediaCodec stream of ONLY the secondary virtual display
 * - Direct multi-touch (4 pointers) & KeyEvent injection targeted strictly to `displayId`
 * - Native app launch (`--display <id>`), Split-Screen pair bounds resizing, and Task Manager
 */
object ShellDisplayMain {
    private const val VD_FLAG_PUBLIC = 1 shl 0
    private const val VD_FLAG_OWN_CONTENT_ONLY = 1 shl 3
    private const val VD_FLAG_SUPPORTS_TOUCH = 1 shl 6
    private const val VD_FLAG_ROTATES_WITH_CONTENT = 1 shl 7
    private const val VD_FLAG_DESTROY_CONTENT_ON_REMOVAL = 1 shl 8
    private const val VD_FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS = 1 shl 9
    private const val VD_FLAG_TRUSTED = 1 shl 10
    private const val VD_FLAG_OWN_DISPLAY_GROUP = 1 shl 11
    private const val VD_FLAG_ALWAYS_UNLOCKED = 1 shl 12

    @Volatile private var running = true
    private var virtualDisplay: VirtualDisplay? = null
    private var codec: MediaCodec? = null
    private var inputSurface: Surface? = null
    @Volatile private var displayId: Int = -1
    @Volatile private var width: Int = 1280
    @Volatile private var height: Int = 720
    @Volatile private var dpi: Int = 200
    @Volatile private var useHevc: Boolean = false
    @Volatile private var bitrateMbps: Int = 8

    private var outStream: DataOutputStream? = null
    private val outLock = Any()
    private val activeCoords = arrayOfNulls<Pair<Float, Float>>(4)
    private var downTimeMs = 0L

    @JvmStatic
    fun main(args: Array<String>) {
        if (Looper.getMainLooper() == null) {
            @Suppress("DEPRECATION")
            Looper.prepareMainLooper()
        }
        val socketName = args.getOrNull(0) ?: "mangustpro_shell_display"
        width = args.getOrNull(1)?.toIntOrNull() ?: 1280
        height = args.getOrNull(2)?.toIntOrNull() ?: 720
        dpi = args.getOrNull(3)?.toIntOrNull() ?: 200
        useHevc = args.getOrNull(4) == "1"
        bitrateMbps = args.getOrNull(5)?.toIntOrNull() ?: 8

        try {
            val socket = LocalSocket()
            socket.connect(LocalSocketAddress(socketName, LocalSocketAddress.Namespace.ABSTRACT))
            val inp = DataInputStream(socket.inputStream)
            outStream = DataOutputStream(socket.outputStream)

            val ok = startIndependentDisplay()
            sendFrame(Protocol.encodeServerJson(JSONObject().apply {
                put("type", "shell_ready")
                put("ok", ok)
                put("displayId", displayId)
                put("width", width)
                put("height", height)
            }))
            if (!ok) return

            while (running) {
                val len = inp.readInt()
                if (len <= 0 || len > 4 * 1024 * 1024) break
                val data = ByteArray(len)
                inp.readFully(data)
                handleIncoming(data)
            }
        } catch (e: Exception) {
            System.err.println("MangustShell error: ${e.message}")
        } finally {
            stopEncoderAndDisplay()
        }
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

    private fun startIndependentDisplay(): Boolean {
        stopEncoderAndDisplay()
        val mime = if (useHevc) MediaFormat.MIMETYPE_VIDEO_HEVC else MediaFormat.MIMETYPE_VIDEO_AVC
        val codecId = if (useHevc) Protocol.CODEC_HEVC else Protocol.CODEC_H264
        val w = (width + 15) and 15.inv()
        val h = (height + 15) and 15.inv()

        val format = MediaFormat.createVideoFormat(mime, w, h).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrateMbps * 1_000_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, 60)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            setInteger(MediaFormat.KEY_LATENCY, 0)
        }

        val enc = MediaCodec.createEncoderByType(mime)
        enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val surface = enc.createInputSurface()
        enc.start()
        codec = enc
        inputSurface = surface

        val created = createShellVirtualDisplay(surface, w, h, dpi)
        if (!created) {
            System.err.println("MangustShell: failed to create independent VirtualDisplay")
            stopEncoderAndDisplay()
            return false
        }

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
                            if (isConfig) sendFrame(Protocol.encodeVideoConfig(codecId, w, h, 60, bytes))
                            else sendFrame(Protocol.encodeVideoFrame(isKey, info.presentationTimeUs, bytes))
                        }
                        enc.releaseOutputBuffer(idx, false)
                    }
                } catch (_: Exception) { break }
            }
        }
        return true
    }

    /**
     * Creates a TRUE independent secondary VirtualDisplay under `com.android.shell` (UID 2000)
     * across Android 12L (API 32), 13 (API 33), 14 (API 34), and 15 (API 35).
     */
    @SuppressLint("PrivateApi", "DiscouragedPrivateApi")
    private fun createShellVirtualDisplay(surface: Surface, w: Int, h: Int, density: Int): Boolean {
        val flags = VD_FLAG_PUBLIC or
            VD_FLAG_OWN_CONTENT_ONLY or
            VD_FLAG_SUPPORTS_TOUCH or
            VD_FLAG_ROTATES_WITH_CONTENT or
            VD_FLAG_DESTROY_CONTENT_ON_REMOVAL or
            VD_FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS or
            VD_FLAG_TRUSTED or
            VD_FLAG_OWN_DISPLAY_GROUP or
            VD_FLAG_ALWAYS_UNLOCKED

        // Strategy 1: Android 13–15 DisplayManager.createVirtualDisplay(VirtualDisplayConfig) via Shell Context
        try {
            val atCls = Class.forName("android.app.ActivityThread")
            val systemMain = atCls.getMethod("systemMain").invoke(null)
            val sysCtx = atCls.getMethod("getSystemContext").invoke(systemMain) as android.content.Context
            val shellCtx = sysCtx.createPackageContext("com.android.shell", 0)
            val dm = shellCtx.getSystemService(DisplayManager::class.java)

            val cfgBuilderCls = Class.forName("android.hardware.display.VirtualDisplayConfig\$Builder")
            val builder = cfgBuilderCls.getConstructor(
                String::class.java,
                Int::class.javaPrimitiveType,
                Int::class.javaPrimitiveType,
                Int::class.javaPrimitiveType
            ).newInstance("MangustProDisplay", w, h, density)
            cfgBuilderCls.getMethod("setFlags", Int::class.javaPrimitiveType).invoke(builder, flags)
            cfgBuilderCls.getMethod("setSurface", Surface::class.java).invoke(builder, surface)
            val cfg = cfgBuilderCls.getMethod("build").invoke(builder)

            val cfgCls = Class.forName("android.hardware.display.VirtualDisplayConfig")
            val vd = DisplayManager::class.java
                .getMethod("createVirtualDisplay", cfgCls)
                .invoke(dm, cfg) as VirtualDisplay
            virtualDisplay = vd
            displayId = vd.display.displayId
            if (displayId > 0) return true
        } catch (e: Exception) {
            System.err.println("VD Strategy 1 note: ${e.message}")
        }

        // Strategy 2: Classic DisplayManager.createVirtualDisplay(...) via com.android.shell context
        try {
            val atCls = Class.forName("android.app.ActivityThread")
            val systemMain = atCls.getMethod("systemMain").invoke(null)
            val sysCtx = atCls.getMethod("getSystemContext").invoke(systemMain) as android.content.Context
            val shellCtx = sysCtx.createPackageContext("com.android.shell", 0)
            val dm = shellCtx.getSystemService(DisplayManager::class.java)
            val vd = dm.createVirtualDisplay("MangustProDisplay", w, h, density, surface, flags)
            virtualDisplay = vd
            displayId = vd.display.displayId
            if (displayId > 0) return true
        } catch (e: Exception) {
            System.err.println("VD Strategy 2 note: ${e.message}")
        }

        return false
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
                if (newW != width || newH != height) {
                    width = newW; height = newH
                    startIndependentDisplay()
                }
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
            "request_keyframe" -> {
                try { codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) }) } catch (_: Exception) {}
            }
            "launch_app" -> {
                val pkg = json.optString("package")
                if (pkg.isNotBlank() && displayId > 0) {
                    val comp = resolveLauncherActivity(pkg)
                    if (comp.isNotBlank()) exec("am start --display $displayId -n $comp")
                    else exec("cmd activity start-activity --display $displayId -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $pkg")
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
                    pushTasksList()
                }
            }
            "split_resize" -> resizeTopTwoTasks((width * json.optDouble("ratio", 0.5).coerceIn(0.25, 0.75)).toInt())
            "list_tasks" -> pushTasksList()
            "focus_task" -> {
                val tid = json.optInt("taskId", -1)
                if (tid > 0) exec("am stack move-top-activity-to-pinned-stack $tid 0 0 $width $height")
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
            val atCls = Class.forName("android.app.ActivityThread")
            val sysMain = atCls.getMethod("systemMain").invoke(null)
            val sysCtx = atCls.getMethod("getSystemContext").invoke(sysMain) as android.content.Context
            val shellCtx = sysCtx.createPackageContext("com.android.shell", 0)
            val tethering = shellCtx.getSystemService("tethering") ?: return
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
        } catch (e: Exception) {
            System.err.println("MangustShell hotspot note: ${e.message}")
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
