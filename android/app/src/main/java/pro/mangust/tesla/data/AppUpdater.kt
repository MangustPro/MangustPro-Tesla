package pro.mangust.tesla.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Automatic In-App Updater powered by GitHub Releases (100% Free, Zero Backend Server).
 * Checks https://api.github.com/repos/MangustPro/MangustPro-Tesla/releases/latest,
 * downloads MangustPro.apk with live progress, verifies APK header, and launches Android installer.
 */
object AppUpdater {
    const val GITHUB_OWNER = "MangustPro"
    const val GITHUB_REPO = "MangustPro-Tesla"
    private const val LATEST_API = "https://api.github.com/repos/$GITHUB_OWNER/$GITHUB_REPO/releases/latest"

    data class UpdateInfo(
        val currentVersion: String,
        val latestVersion: String,
        val available: Boolean,
        val downloadUrl: String,
        val notes: String,
        val sizeBytes: Long,
        val htmlUrl: String,
    ) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("currentVersion", currentVersion)
            put("latestVersion", latestVersion)
            put("available", available)
            put("downloadUrl", downloadUrl)
            put("notes", notes)
            put("sizeBytes", sizeBytes)
            put("htmlUrl", htmlUrl)
        }
    }

    @Volatile var lastInfo: UpdateInfo? = null; private set
    @Volatile var downloading: Boolean = false; private set
    @Volatile var progressPct: Int = 0; private set
    @Volatile var statusText: String = ""; private set

    fun currentVersionName(context: Context): String = try {
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "1.0.0"
    } catch (_: Exception) { "1.0.0" }

    fun checkLatest(context: Context, onResult: (UpdateInfo?, String?) -> Unit) {
        thread(name = "MangustUpdateCheck", isDaemon = true) {
            val current = currentVersionName(context)
            try {
                val conn = (URL(LATEST_API).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "MangustPro-Android/$current")
                    connectTimeout = 10_000
                    readTimeout = 10_000
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    statusText = "GitHub HTTP $code"
                    onResult(null, statusText)
                    return@thread
                }
                val body = conn.inputStream.bufferedReader().readText()
                val json = JSONObject(body)
                val tag = json.optString("tag_name", "").trimStart('v', 'V')
                val notes = json.optString("body", "")
                val htmlUrl = json.optString("html_url", "https://github.com/$GITHUB_OWNER/$GITHUB_REPO/releases")
                val assets = json.optJSONArray("assets")

                var apkUrl = ""
                var size = 0L
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.getJSONObject(i)
                        val name = a.optString("name", "")
                        if (name.endsWith(".apk", ignoreCase = true)) {
                            apkUrl = a.optString("browser_download_url", "")
                            size = a.optLong("size", 0L)
                            break
                        }
                    }
                }

                val isNewer = tag.isNotBlank() && compareSemver(tag, current) > 0 && apkUrl.isNotBlank()
                val info = UpdateInfo(current, tag.ifBlank { current }, isNewer, apkUrl, notes, size, htmlUrl)
                lastInfo = info
                statusText = if (isNewer) "Доступна версія v$tag" else "Встановлено актуальну версію v$current"
                DiagnosticsLog.log("Updater", "Checked GitHub: current=$current latest=$tag available=$isNewer")
                onResult(info, null)
            } catch (e: Exception) {
                statusText = "Помилка перевірки: ${e.message}"
                DiagnosticsLog.log("Updater", statusText)
                onResult(null, statusText)
            }
        }
    }

    fun downloadAndInstall(context: Context, onProgress: (Int, String) -> Unit, onError: (String) -> Unit) {
        if (downloading) return
        val info = lastInfo
        if (info == null || info.downloadUrl.isBlank()) {
            checkLatest(context) { fresh, err ->
                if (err != null || fresh == null || fresh.downloadUrl.isBlank()) {
                    onError(err ?: "Файл APK у релізі не знайдено")
                } else {
                    downloadAndInstall(context, onProgress, onError)
                }
            }
            return
        }

        // Check Android "Install unknown apps" permission first
        if (!context.packageManager.canRequestPackageInstalls()) {
            statusText = "Дозвольте встановлення оновлень для MangustPro"
            onProgress(0, statusText)
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(permIntent)
            return
        }

        downloading = true
        progressPct = 0
        statusText = "Завантаження MangustPro v${info.latestVersion}…"
        onProgress(0, statusText)

        thread(name = "MangustUpdateDownload", isDaemon = true) {
            try {
                val outDir = File(context.cacheDir, "exports").apply { mkdirs() }
                val apkFile = File(outDir, "MangustPro-update.apk")
                if (apkFile.exists()) apkFile.delete()

                var url = URL(info.downloadUrl)
                var conn = (url.openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "MangustPro-Android/${info.currentVersion}")
                    connectTimeout = 15_000
                    readTimeout = 30_000
                }
                // Follow cross-host redirects (github.com -> objects.githubusercontent.com)
                var redirects = 0
                while (conn.responseCode in 301..308 && redirects < 5) {
                    val loc = conn.getHeaderField("Location") ?: break
                    conn.disconnect()
                    url = URL(loc)
                    conn = (url.openConnection() as HttpURLConnection).apply {
                        setRequestProperty("User-Agent", "MangustPro-Android/${info.currentVersion}")
                        connectTimeout = 15_000
                        readTimeout = 30_000
                    }
                    redirects++
                }
                if (conn.responseCode !in 200..299) {
                    throw IllegalStateException("HTTP ${conn.responseCode}")
                }

                val total = conn.contentLengthLong.takeIf { it > 0 } ?: info.sizeBytes
                var downloaded = 0L
                val buf = ByteArray(16 * 1024)
                conn.inputStream.use { inp ->
                    FileOutputStream(apkFile).use { fos ->
                        while (true) {
                            val n = inp.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            downloaded += n
                            if (total > 0) {
                                val pct = ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
                                if (pct != progressPct) {
                                    progressPct = pct
                                    statusText = "Завантаження… $pct%"
                                    onProgress(pct, statusText)
                                }
                            }
                        }
                    }
                }

                // Verify APK ZIP magic header ("PK\x03\x04")
                val header = apkFile.inputStream().use { s -> ByteArray(4).also { s.read(it) } }
                if (header[0] != 0x50.toByte() || header[1] != 0x4B.toByte()) {
                    apkFile.delete()
                    throw IllegalStateException("Завантажений файл пошкоджений (не APK)")
                }

                progressPct = 100
                statusText = "Запуск встановлення v${info.latestVersion}…"
                onProgress(100, statusText)

                val uri = FileProvider.getUriForFile(context, "pro.mangust.tesla.exports", apkFile)
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(installIntent)
                DiagnosticsLog.log("Updater", "Launched APK installer for v${info.latestVersion}")
            } catch (e: Exception) {
                statusText = "Помилка оновлення: ${e.message}"
                DiagnosticsLog.log("Updater", statusText)
                onError(statusText)
            } finally {
                downloading = false
            }
        }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
        val max = maxOf(pa.size, pb.size)
        for (i in 0 until max) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }
}
