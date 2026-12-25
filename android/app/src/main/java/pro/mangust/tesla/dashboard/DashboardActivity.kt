package pro.mangust.tesla.dashboard

import android.annotation.SuppressLint
import android.content.Intent
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * MangustPro Phone Dashboard Mode (Enhanced):
 * - Digital speedometer, max speed, avg speed, trip distance
 * - Ukraine Speed Camera proximity warnings + Ukrainian TTS voice alert!
 * - GPX trip export
 */
class DashboardActivity : AppCompatActivity(), LocationListener {
    private lateinit var webView: WebView
    private lateinit var locationManager: LocationManager
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    private data class Camera(val lat: Double, val lon: Double, val address: String)
    private val cameras = mutableListOf<Camera>()
    private val trackPoints = mutableListOf<Triple<Double, Double, Long>>()
    private var lastLocation: Location? = null
    private var distanceMeters = 0.0
    private var maxSpeedKmh = 0
    private var startTimeMs = System.currentTimeMillis()
    private var lastSpokenCamera: String = ""
    private var lastSpokenAt: Long = 0L

    @SuppressLint("SetJavaScriptEnabled", "MissingPermission")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        loadCameras()

        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale("uk", "UA")
                ttsReady = true
            }
        }

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            addJavascriptInterface(DashboardBridge(), "DashNative")
            loadDataWithBaseURL("https://mangust.local/", buildHtml(), "text/html", "UTF-8", null)
        }
        setContentView(webView)

        locationManager = getSystemService(LocationManager::class.java)
        try {
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500L, 1f, this)
        } catch (_: Exception) {
            Toast.makeText(this, "Надайте дозвіл на геолокацію для спідометра", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onLocationChanged(loc: Location) {
        val prev = lastLocation
        if (prev != null && loc.accuracy < 40f) {
            val d = prev.distanceTo(loc).toDouble()
            if (d in 1.0..200.0) distanceMeters += d
        }
        lastLocation = loc
        trackPoints.add(Triple(loc.latitude, loc.longitude, loc.time))

        val speedKmh = (loc.speed * 3.6f).toInt().coerceAtLeast(0)
        if (speedKmh > maxSpeedKmh) maxSpeedKmh = speedKmh
        val elapsedHrs = ((System.currentTimeMillis() - startTimeMs) / 3_600_000.0).coerceAtLeast(0.001)
        val avgSpeed = ((distanceMeters / 1000.0) / elapsedHrs).toInt()

        val nearest = findNearestCamera(loc.latitude, loc.longitude)
        if (nearest != null && nearest.second <= 550.0) {
            val now = System.currentTimeMillis()
            if (nearest.first.address != lastSpokenCamera || now - lastSpokenAt > 25_000L) {
                lastSpokenCamera = nearest.first.address
                lastSpokenAt = now
                if (ttsReady) {
                    val distRounded = ((nearest.second.toInt() + 49) / 50) * 50
                    tts?.speak("Увага! Камера контролю швидкості через $distRounded метрів", TextToSpeech.QUEUE_FLUSH, null, "cam")
                }
            }
        }

        val payload = JSONObject().apply {
            put("speed", speedKmh)
            put("maxSpeed", maxSpeedKmh)
            put("avgSpeed", avgSpeed)
            put("distanceKm", distanceMeters / 1000.0)
            put("lat", loc.latitude)
            put("lon", loc.longitude)
            if (nearest != null) {
                put("camDist", nearest.second.toInt())
                put("camAddr", nearest.first.address)
            }
        }
        runOnUiThread {
            webView.evaluateJavascript("window.onDashUpdate && window.onDashUpdate($payload);", null)
        }
    }

    private fun loadCameras() {
        try {
            assets.open("ua-speed-cameras.csv").bufferedReader().useLines { lines ->
                lines.drop(1).forEach { line ->
                    val cols = line.split(",")
                    if (cols.size >= 3) {
                        val lat = cols[0].toDoubleOrNull()
                        val lon = cols[1].toDoubleOrNull()
                        if (lat != null && lon != null) {
                            cameras.add(Camera(lat, lon, cols.drop(2).joinToString(", ")))
                        }
                    }
                }
            }
        } catch (_: Exception) {}
    }

    private fun findNearestCamera(lat: Double, lon: Double): Pair<Camera, Double>? {
        var best: Pair<Camera, Double>? = null
        for (c in cameras) {
            val d = haversine(lat, lon, c.lat, c.lon)
            if (d <= 900.0 && (best == null || d < best.second)) best = c to d
        }
        return best
    }

    private fun haversine(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6371000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) + cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }

    inner class DashboardBridge {
        @JavascriptInterface fun close() = runOnUiThread { finish() }

        @JavascriptInterface fun testCameraAlert() {
            if (ttsReady) {
                tts?.speak("Увага! Камера контролю швидкості через 400 метрів", TextToSpeech.QUEUE_FLUSH, null, "test")
            }
        }

        @JavascriptInterface fun exportGpx() {
            val dir = File(cacheDir, "exports").apply { mkdirs() }
            val stamp = SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(Date())
            val gpx = File(dir, "mangust-trip-$stamp.gpx")
            val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            gpx.writeText(buildString {
                appendLine("""<?xml version="1.0" encoding="UTF-8"?>""")
                appendLine("""<gpx version="1.1" creator="MangustPro"><trk><name>MangustPro Trip</name><trkseg>""")
                for ((lat, lon, ts) in trackPoints) {
                    appendLine("""<trkpt lat="$lat" lon="$lon"><time>${iso.format(Date(ts))}</time></trkpt>""")
                }
                appendLine("</trkseg></trk></gpx>")
            })
            val uri = FileProvider.getUriForFile(this@DashboardActivity, "pro.mangust.tesla.exports", gpx)
            val share = Intent(Intent.ACTION_SEND).apply {
                type = "application/gpx+xml"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(share, "Експорт поїздки GPX"))
        }

        @JavascriptInterface fun cameraCount(): Int = cameras.size
    }

    override fun onDestroy() {
        try { locationManager.removeUpdates(this) } catch (_: Exception) {}
        try { tts?.shutdown() } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun buildHtml(): String = """
        <!doctype html><html lang="uk"><head><meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width,initial-scale=1"/>
        <style>
          body{margin:0;background:#07090e;color:#f4f6fb;font-family:-apple-system,sans-serif;height:100vh;display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:18px;box-sizing:border-box}
          .card{background:#121722;border:1px solid rgba(255,255,255,.1);border-radius:22px;padding:22px;display:flex;flex-direction:column;justify-content:space-between}
          .speed{font-size:112px;font-weight:800;line-height:1;letter-spacing:-.04em;color:#ff5e2b}
          .unit{font-size:20px;color:#98a2b8}
          .metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
          .m{background:rgba(255,255,255,.04);border-radius:12px;padding:10px}
          .m small{color:#98a2b8;font-size:11px;display:block}
          .m strong{font-size:20px}
          .cam{padding:14px;border-radius:14px;background:rgba(239,68,68,.18);border:1px solid rgba(239,68,68,.5);display:none}
          .cam.show{display:block}
          .row{display:flex;gap:10px;flex-wrap:wrap}
          button{height:44px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#1f2738;color:#fff;font-size:14px;font-weight:600}
          button.primary{background:linear-gradient(135deg,#ff5e2b,#e11d48);border:none}
        </style></head><body>
          <section class="card">
            <div style="color:#98a2b8;font-weight:600">MANGUSTPRO · ПАНЕЛЬ ПРИЛАДІВ</div>
            <div><span id="spd" class="speed">0</span> <span class="unit">км/год</span></div>
            <div class="metrics">
              <div class="m"><small>Відстань</small><strong id="dist">0.0 км</strong></div>
              <div class="m"><small>Середня</small><strong id="avg">0 км/г</strong></div>
              <div class="m"><small>Макс.</small><strong id="max">0 км/г</strong></div>
            </div>
          </section>
          <section class="card">
            <div>
              <h2 style="margin:0 0 8px">Камери швидкості України + TTS</h2>
              <p style="color:#98a2b8;margin:0">У базі камер: <strong id="camCount">0</strong> · Голосові підказки українською активні</p>
            </div>
            <div id="camAlert" class="cam">
              <strong style="font-size:20px">📸 Камера попереду: <span id="camDist">0</span> м</strong>
              <p id="camAddr" style="margin:6px 0 0;color:#fecaca"></p>
            </div>
            <div class="row">
              <button class="primary" onclick="DashNative.exportGpx()">Експорт GPX</button>
              <button onclick="DashNative.testCameraAlert()">🔊 Тест TTS</button>
              <button onclick="DashNative.close()">Закрити</button>
            </div>
          </section>
          <script>
            document.getElementById('camCount').textContent = DashNative.cameraCount();
            window.onDashUpdate = (d) => {
              document.getElementById('spd').textContent = d.speed;
              document.getElementById('dist').textContent = d.distanceKm.toFixed(2) + ' км';
              document.getElementById('avg').textContent = d.avgSpeed + ' км/г';
              document.getElementById('max').textContent = d.maxSpeed + ' км/г';
              const box = document.getElementById('camAlert');
              if (d.camDist != null) {
                box.classList.add('show');
                document.getElementById('camDist').textContent = d.camDist;
                document.getElementById('camAddr').textContent = d.camAddr || '';
              } else box.classList.remove('show');
            };
          </script>
        </body></html>
    """.trimIndent()
}
