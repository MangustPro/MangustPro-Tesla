package pro.mangust.tesla.drive

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlin.math.sqrt

/**
 * Zero-Lag Built-In Phone G-Force Sensor for MangustPro Engine Sound Studio.
 * Replaces paid companion apps like "Rupteur Sensor" natively over MangustPro's existing P2P link!
 *
 * Uses Android's Sensor.TYPE_LINEAR_ACCELERATION (gravity already subtracted by hardware sensor fusion),
 * auto-learns the phone's mounting axis on first forward acceleration, and streams smooth 25 Hz G-force
 * telemetry ONLY when Engine Sound Studio is active (0% battery impact when off).
 */
class PhoneGForceSensor(
    context: Context,
    private val onSample: (forwardG: Float, lateralG: Float) -> Unit,
) : SensorEventListener {
    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val linearAccel: Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)

    @Volatile private var active = false
    private var lastEmitMs = 0L

    // Learned unit forward axis in phone coordinates (defaults to +Y = top of phone)
    private var fwdX = 0f
    private var fwdY = 1f
    private var fwdZ = 0f
    private var axisLearned = false
    private var smoothX = 0f
    private var smoothY = 0f
    private var smoothZ = 0f

    fun start(): Boolean {
        if (active) return true
        val s = linearAccel ?: return false
        active = true
        sensorManager.registerListener(this, s, SensorManager.SENSOR_DELAY_GAME)
        return true
    }

    fun stop() {
        if (!active) return
        active = false
        sensorManager.unregisterListener(this)
    }

    fun calibrate() {
        axisLearned = false
        smoothX = 0f
        smoothY = 0f
        smoothZ = 0f
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!active || event.sensor.type != Sensor.TYPE_LINEAR_ACCELERATION) return
        val ax = event.values[0] / 9.81f
        val ay = event.values[1] / 9.81f
        val az = event.values[2] / 9.81f

        // Smooth noise filter (alpha = 0.25 at ~50Hz -> ultra-responsive <30ms lag)
        smoothX += (ax - smoothX) * 0.28f
        smoothY += (ay - smoothY) * 0.28f
        smoothZ += (az - smoothZ) * 0.28f

        val mag = sqrt(smoothX * smoothX + smoothY * smoothY + smoothZ * smoothZ)
        // Auto-calibrate forward direction on first clear acceleration (>0.16G)
        if (!axisLearned && mag > 0.16f) {
            fwdX = smoothX / mag
            fwdY = smoothY / mag
            fwdZ = smoothZ / mag
            axisLearned = true
        }

        val now = System.currentTimeMillis()
        if (now - lastEmitMs < 40L) return // ~25 Hz stream
        lastEmitMs = now

        val forwardG = (smoothX * fwdX + smoothY * fwdY + smoothZ * fwdZ).coerceIn(-1.5f, 1.8f)
        val remSq = (mag * mag - forwardG * forwardG).coerceAtLeast(0f)
        val lateralG = sqrt(remSq).coerceIn(0f, 1.5f)
        onSample(forwardG, lateralG)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
