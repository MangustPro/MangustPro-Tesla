package pro.mangust.tesla.data

import android.content.Context
import android.os.Build
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentLinkedDeque
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * In-memory ring buffer & ZIP diagnostic report exporter.
 */
object DiagnosticsLog {
    private const val MAX_LINES = 2000
    private val lines = ConcurrentLinkedDeque<String>()
    @Volatile var recording: Boolean = true

    private val fmt = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)

    fun log(tag: String, message: String) {
        if (!recording) return
        val entry = "${fmt.format(Date())} [$tag] $message"
        lines.addLast(entry)
        while (lines.size > MAX_LINES) lines.pollFirst()
    }

    fun recent(count: Int = 30): org.json.JSONArray {
        val arr = org.json.JSONArray()
        lines.toList().takeLast(count).forEach { arr.put(it) }
        return arr
    }

    fun exportZip(context: Context, settingsJson: String): File {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
        val zipFile = File(dir, "mangustpro-diagnostics-$stamp.zip")
        ZipOutputStream(FileOutputStream(zipFile)).use { zos ->
            zos.putNextEntry(ZipEntry("device.txt"))
            val deviceInfo = buildString {
                appendLine("App: MangustPro 1.0.0")
                appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL}")
                appendLine("Android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
                appendLine("ABI: ${Build.SUPPORTED_ABIS.joinToString()}")
            }
            zos.write(deviceInfo.toByteArray())
            zos.closeEntry()

            zos.putNextEntry(ZipEntry("settings.json"))
            zos.write(settingsJson.toByteArray())
            zos.closeEntry()

            zos.putNextEntry(ZipEntry("session.log"))
            zos.write(lines.joinToString("\n").toByteArray())
            zos.closeEntry()
        }
        return zipFile
    }
}
