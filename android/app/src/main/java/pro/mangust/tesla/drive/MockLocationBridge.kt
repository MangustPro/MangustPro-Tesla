package pro.mangust.tesla.drive

import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.location.provider.ProviderProperties
import android.os.SystemClock
import pro.mangust.tesla.data.DiagnosticsLog
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Bridges GPS coordinates from Tesla Browser onto Android via Mock Location Provider,
 * including a GPS Jump Guard that ignores sudden teleportation spikes.
 */
class MockLocationBridge(context: Context) {
    private val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    private var providerReady = false
    private var lastLat = Double.NaN
    private var lastLon = Double.NaN
    private var lastTimeMs = 0L

    fun enable() {
        if (providerReady) return
        try {
            lm.addTestProvider(
                LocationManager.GPS_PROVIDER,
                false, false, false, false,
                true, true, true,
                ProviderProperties.POWER_USAGE_LOW,
                ProviderProperties.ACCURACY_FINE
            )
            lm.setTestProviderEnabled(LocationManager.GPS_PROVIDER, true)
            providerReady = true
            DiagnosticsLog.log("GPS", "Mock location provider enabled")
        } catch (e: SecurityException) {
            DiagnosticsLog.log("GPS", "Mock location permission not granted yet: ${e.message}")
        } catch (e: Exception) {
            DiagnosticsLog.log("GPS", "Mock provider setup note: ${e.message}")
        }
    }

    fun push(lat: Double, lon: Double, speed: Float, bearing: Float, accuracy: Float, altitude: Double, gpsGuard: Boolean) {
        val now = System.currentTimeMillis()
        if (gpsGuard && !lastLat.isNaN() && lastTimeMs > 0) {
            val dtSec = ((now - lastTimeMs) / 1000.0).coerceAtLeast(0.2)
            val distM = haversineMeters(lastLat, lastLon, lat, lon)
            if (distM / dtSec > 90.0) {
                DiagnosticsLog.log("GPS", "GPS Guard rejected jump (${distM.toInt()}m in ${dtSec}s)")
                return
            }
        }
        lastLat = lat
        lastLon = lon
        lastTimeMs = now

        if (!providerReady) enable()
        if (!providerReady) return

        val loc = Location(LocationManager.GPS_PROVIDER).apply {
            latitude = lat
            longitude = lon
            this.speed = speed
            this.bearing = bearing
            this.accuracy = accuracy.coerceAtLeast(1f)
            this.altitude = altitude
            time = now
            elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
        }
        try {
            lm.setTestProviderLocation(LocationManager.GPS_PROVIDER, loc)
        } catch (_: Exception) {}
    }

    fun disable() {
        if (!providerReady) return
        try {
            lm.setTestProviderEnabled(LocationManager.GPS_PROVIDER, false)
            lm.removeTestProvider(LocationManager.GPS_PROVIDER)
        } catch (_: Exception) {}
        providerReady = false
    }

    private fun haversineMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6371000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * r * atan2(sqrt(a), sqrt(1 - a))
    }
}
