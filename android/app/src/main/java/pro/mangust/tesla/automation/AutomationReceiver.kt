package pro.mangust.tesla.automation

import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import pro.mangust.tesla.stream.StreamingService

/**
 * Handles automatic trip session triggers:
 * - Boot restore
 * - USB / Wireless Charging connect & delayed disconnect
 * - Paired Tesla Bluetooth ACL connect & disconnect
 */
class AutomationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val settings = SettingsStore(context)
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED -> {
                if (settings.restoreOnBoot) {
                    DiagnosticsLog.log("Automation", "Boot restore triggered")
                    startStream(context)
                }
            }
            Intent.ACTION_POWER_CONNECTED -> {
                if (settings.chargingStart && !StreamingService.isRunning) {
                    DiagnosticsLog.log("Automation", "Charging started -> launching MangustPro")
                    startStream(context)
                }
            }
            Intent.ACTION_POWER_DISCONNECTED -> {
                if (settings.chargingStart && StreamingService.isRunning) {
                    val delayMs = settings.unplugDelaySec.coerceAtLeast(0) * 1000L
                    DiagnosticsLog.log("Automation", "Charging stopped -> stopping in ${delayMs}ms")
                    Handler(Looper.getMainLooper()).postDelayed({
                        stopStream(context)
                    }, delayMs)
                }
            }
            BluetoothDevice.ACTION_ACL_CONNECTED -> {
                @Suppress("DEPRECATION")
                val dev = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
                val target = settings.bluetoothTriggerAddress
                if (target.isNotBlank() && dev?.address.equals(target, ignoreCase = true)) {
                    DiagnosticsLog.log("Automation", "Car Bluetooth connected (${dev?.address}) -> starting session")
                    startStream(context)
                }
            }
            BluetoothDevice.ACTION_ACL_DISCONNECTED -> {
                @Suppress("DEPRECATION")
                val dev = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
                val target = settings.bluetoothTriggerAddress
                if (target.isNotBlank() && dev?.address.equals(target, ignoreCase = true) && StreamingService.isRunning) {
                    DiagnosticsLog.log("Automation", "Car Bluetooth disconnected -> stopping session")
                    stopStream(context)
                }
            }
        }
    }

    private fun startStream(context: Context) {
        val svc = Intent(context, StreamingService::class.java).setAction(StreamingService.ACTION_START)
        ContextCompat.startForegroundService(context, svc)
    }

    private fun stopStream(context: Context) {
        val svc = Intent(context, StreamingService::class.java).setAction(StreamingService.ACTION_STOP)
        context.startService(svc)
    }
}
