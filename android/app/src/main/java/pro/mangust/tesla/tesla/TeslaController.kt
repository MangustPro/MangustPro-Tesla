package pro.mangust.tesla.tesla

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import org.json.JSONArray
import org.json.JSONObject
import pro.mangust.tesla.data.DiagnosticsLog
import pro.mangust.tesla.data.SettingsStore
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import kotlin.concurrent.thread

/**
 * Full Cryptographic Tesla Vehicle Controller:
 * 1. Direct BLE GATT + libmangust_tesla.so (official Apache-2.0 teslamotors/vehicle-command SDK)
 *    with NIST P-256 ECDH Phone Key enrollment (NFC card) & signed offline commands + live telemetry
 * 2. Optional Tesla Fleet API REST fallback
 * 3. Laptop/Offline Simulator fallback when no Tesla is paired yet
 */
class TeslaController(
    private val context: Context,
    private val settings: SettingsStore,
) {
    companion object {
        val TESLA_BLE_SERVICE: UUID = UUID.fromString("00000211-b2d1-43f0-9b88-960cebf8b91e")
        val TESLA_BLE_TX_CHAR: UUID = UUID.fromString("00000212-b2d1-43f0-9b88-960cebf8b91e")
        val TESLA_BLE_RX_CHAR: UUID = UUID.fromString("00000213-b2d1-43f0-9b88-960cebf8b91e")
        val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    val batteryDb = BatteryHistoryDb(context)
    private val keyPemFile = File(context.filesDir, "tesla_vehicle_key.pem")

    @Volatile var bleConnected: Boolean = false; private set
    @Volatile var sessionEstablished: Boolean = false; private set
    @Volatile var gear: String = "P"
    @Volatile var locked: Boolean = true
    @Volatile var batteryLevel: Int = 78
    @Volatile var rangeKm: Double = 362.0
    @Volatile var capacityKwh: Double = 74.2
    @Volatile var voltage: Double = 381.4
    @Volatile var tempC: Double = 24.5
    @Volatile var powerKw: Double = 0.0

    private var gatt: BluetoothGatt? = null
    private var txChar: BluetoothGattCharacteristic? = null
    private var mtuPayload: Int = 20
    private val txQueue = LinkedBlockingQueue<ByteArray>()
    @Volatile private var txWriting = false

    fun getOrCreateKeyPem(): String {
        if (keyPemFile.exists()) {
            val txt = keyPemFile.readText()
            if (txt.contains("BEGIN EC PRIVATE KEY")) return txt
        }
        if (!TeslaBleNative.loaded) return ""
        val pem = TeslaBleNative.nativeGenerateKeyPem()
        if (pem.contains("BEGIN EC PRIVATE KEY")) {
            keyPemFile.writeText(pem)
        }
        return pem
    }

    fun deleteKey() {
        keyPemFile.delete()
        if (TeslaBleNative.loaded) TeslaBleNative.nativeCloseSession()
        sessionEstablished = false
    }

    @SuppressLint("MissingPermission")
    fun scanAndConnectBle(onStatus: (String) -> Unit) {
        val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter: BluetoothAdapter = bm?.adapter ?: run {
            onStatus("Bluetooth недоступний")
            return
        }
        val scanner = adapter.bluetoothLeScanner ?: run {
            onStatus("Увімкніть Bluetooth на телефоні")
            return
        }
        val filter = ScanFilter.Builder()
            .setServiceUuid(ParcelUuid(TESLA_BLE_SERVICE))
            .build()
        val scanSettings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        onStatus("Пошук Tesla поруч через Bluetooth LE…")
        DiagnosticsLog.log("TeslaBLE", "Scanning for Tesla BLE service")

        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                scanner.stopScan(this)
                connectDevice(result.device, onStatus)
            }

            override fun onScanFailed(errorCode: Int) {
                onStatus("Помилка BLE сканування: $errorCode")
            }
        }
        try {
            scanner.startScan(listOf(filter), scanSettings, callback)
        } catch (_: SecurityException) {
            onStatus("Надайте дозвіл Bluetooth (Пристрої поблизу)")
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectDevice(device: BluetoothDevice, onStatus: (String) -> Unit) {
        onStatus("Знайдено Tesla (${device.name ?: device.address}), підключення…")
        gatt?.close()
        gatt = device.connectGatt(context, false, object : BluetoothGattCallback() {
            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    bleConnected = true
                    g.requestMtu(517)
                    DiagnosticsLog.log("TeslaBLE", "GATT connected to ${device.address}")
                } else {
                    bleConnected = false
                    sessionEstablished = false
                    if (TeslaBleNative.loaded) TeslaBleNative.nativeCloseSession()
                    onStatus("Tesla BLE від’єднано")
                }
            }

            override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
                mtuPayload = (mtu - 3).coerceIn(20, 512)
                g.discoverServices()
            }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
                val svc = g.getService(TESLA_BLE_SERVICE) ?: run {
                    onStatus("Сервіс Tesla BLE не знайдено")
                    return
                }
                txChar = svc.getCharacteristic(TESLA_BLE_TX_CHAR)
                val rxChar = svc.getCharacteristic(TESLA_BLE_RX_CHAR)
                if (txChar == null || rxChar == null) {
                    onStatus("Не знайдено BLE характеристики TX/RX")
                    return
                }
                g.setCharacteristicNotification(rxChar, true)
                val cccd = rxChar.getDescriptor(CCCD_UUID)
                if (cccd != null) {
                    @Suppress("DEPRECATION")
                    cccd.value = BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                    @Suppress("DEPRECATION")
                    g.writeDescriptor(cccd)
                } else {
                    openNativeBleSession(onStatus)
                }
            }

            override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                openNativeBleSession(onStatus)
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
                @Suppress("DEPRECATION")
                val data = characteristic.value ?: return
                if (TeslaBleNative.loaded) TeslaBleNative.nativeFeedBleRx(data)
            }

            override fun onCharacteristicChanged(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
                if (TeslaBleNative.loaded) TeslaBleNative.nativeFeedBleRx(value)
            }

            override fun onCharacteristicWrite(g: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
                txWriting = false
                drainTxQueue()
            }
        }, BluetoothDevice.TRANSPORT_LE)
    }

    private fun openNativeBleSession(onStatus: (String) -> Unit) {
        if (!TeslaBleNative.loaded) {
            onStatus("BLE підключено (нативна Go-бібліотека недоступна на цьому ABI)")
            return
        }
        val keyPem = getOrCreateKeyPem()
        val vin = settings.teslaVin.ifBlank { "5YJ3E1EA000000000" }
        val ok = TeslaBleNative.nativeOpenSession(vin, keyPem, object : TeslaBleNative.TxCallback {
            override fun onBleTx(data: ByteArray) {
                enqueueTx(data)
            }
        })
        if (!ok) {
            onStatus("Не вдалося ініціалізувати криптосесію Tesla BLE")
            return
        }
        thread(isDaemon = true) {
            val err = TeslaBleNative.nativeConnectAndHandshake()
            if (err.isEmpty()) {
                sessionEstablished = true
                refreshTelemetryFromBle()
                onStatus("Tesla BLE сесія активна! Команди готові.")
            } else {
                sessionEstablished = false
                onStatus(err)
            }
        }
    }

    private fun enqueueTx(payload: ByteArray) {
        var offset = 0
        while (offset < payload.size) {
            val end = minOf(offset + mtuPayload, payload.size)
            txQueue.offer(payload.copyOfRange(offset, end))
            offset = end
        }
        drainTxQueue()
    }

    @SuppressLint("MissingPermission")
    @Synchronized
    private fun drainTxQueue() {
        if (txWriting) return
        val chunk = txQueue.poll() ?: return
        val g = gatt ?: return
        val ch = txChar ?: return
        txWriting = true
        @Suppress("DEPRECATION")
        ch.value = chunk
        ch.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        @Suppress("DEPRECATION")
        g.writeCharacteristic(ch)
    }

    fun enrollPhoneKeyWithNfc(onStatus: (String) -> Unit) {
        if (!bleConnected || !TeslaBleNative.loaded) {
            onStatus("Спочатку натисніть «Пошук Tesla BLE» поруч із автомобілем")
            return
        }
        thread(isDaemon = true) {
            val msg = TeslaBleNative.nativeEnrollPhoneKey()
            DiagnosticsLog.log("TeslaBLE", "Enroll phone key result: $msg")
            onStatus(msg)
        }
    }

    fun refreshTelemetryFromBle() {
        if (!sessionEstablished || !TeslaBleNative.loaded) return
        try {
            val raw = TeslaBleNative.nativeReadTelemetry()
            val obj = JSONObject(raw)
            if (obj.has("locked")) locked = obj.optBoolean("locked", locked)
            if (obj.has("batteryLevel")) batteryLevel = obj.optInt("batteryLevel", batteryLevel)
            if (obj.has("rangeKm")) rangeKm = obj.optDouble("rangeKm", rangeKm)
            if (obj.has("voltage")) voltage = obj.optDouble("voltage", voltage)
            if (obj.has("powerKw")) powerKw = obj.optDouble("powerKw", powerKw)
            recordCurrentBatterySample()
        } catch (_: Exception) {}
    }

    fun executeCommand(action: String, onDone: (Boolean, String) -> Unit) {
        if (gear != "P") {
            onDone(false, "Команди заблоковані: авто не в режимі Park")
            return
        }
        DiagnosticsLog.log("Tesla", "Execute $action (bleSession=$sessionEstablished)")

        // 1. Real cryptographically signed Tesla BLE command (zero internet required!)
        if (sessionEstablished && TeslaBleNative.loaded) {
            thread(isDaemon = true) {
                try {
                    val raw = TeslaBleNative.nativeExecuteCommand(action)
                    val res = JSONObject(raw)
                    val ok = res.optBoolean("ok", false)
                    val msg = res.optString("message", raw)
                    if (ok) refreshTelemetryFromBle()
                    onDone(ok, msg)
                } catch (e: Exception) {
                    onDone(false, "BLE виняток: ${e.message}")
                }
            }
            return
        }

        // 2. Tesla Fleet API fallback if user configured their own token
        if (settings.teslaFleetToken.isNotBlank() && settings.teslaVin.isNotBlank()) {
            dispatchFleetCommand(action, onDone)
            return
        }

        // 3. Built-in Laptop / Offline Simulator Mode (before Tesla arrives!)
        when (action) {
            "lock" -> { locked = true; onDone(true, "[Тест/Симулятор] Авто замкнено") }
            "unlock" -> { locked = false; onDone(true, "[Тест/Симулятор] Авто відімкнено") }
            "frunk" -> onDone(true, "[Тест/Симулятор] Капот відкрито")
            "trunk" -> onDone(true, "[Тест/Симулятор] Багажник перемкнуто")
            "charge_port" -> onDone(true, "[Тест/Симулятор] Порт зарядки відкрито")
            "climate_toggle", "climate_on" -> onDone(true, "[Тест/Симулятор] Клімат увімкнено 21°C")
            "windows_vent" -> onDone(true, "[Тест/Симулятор] Вікна прочинено")
            "flash_lights" -> onDone(true, "[Тест/Симулятор] Фари помигали")
            "honk" -> onDone(true, "[Тест/Симулятор] Звуковий сигнал")
            "door_fl" -> onDone(true, "[Тест/Симулятор] Двері водія відкрито")
            else -> onDone(false, "Невідома команда: $action")
        }
        recordCurrentBatterySample()
    }

    private fun dispatchFleetCommand(action: String, onDone: (Boolean, String) -> Unit) {
        val endpoint = when (action) {
            "lock" -> "door_lock"
            "unlock" -> "door_unlock"
            "frunk", "trunk" -> "actuate_trunk"
            "charge_port" -> "charge_port_door_open"
            "climate_toggle", "climate_on" -> "auto_conditioning_start"
            "windows_vent" -> "window_control"
            "flash_lights" -> "flash_lights"
            "honk" -> "honk_horn"
            else -> { onDone(false, "Непідтримувана команда Fleet API: $action"); return }
        }
        val body = when (action) {
            "frunk" -> """{"which_trunk":"front"}"""
            "trunk" -> """{"which_trunk":"rear"}"""
            "windows_vent" -> """{"command":"vent","lat":0,"lon":0}"""
            else -> "{}"
        }
        thread(isDaemon = true) {
            try {
                val url = URL("https://fleet-api.prd.eu.vn.cloud.tesla.com/api/1/vehicles/${settings.teslaVin}/command/$endpoint")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    setRequestProperty("Authorization", "Bearer ${settings.teslaFleetToken}")
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                    connectTimeout = 8000
                    readTimeout = 8000
                }
                conn.outputStream.use { it.write(body.toByteArray()) }
                val code = conn.responseCode
                if (code in 200..299) onDone(true, "Tesla Fleet: $action виконано")
                else onDone(false, "Tesla Fleet HTTP $code")
            } catch (e: Exception) {
                onDone(false, "Fleet API помилка: ${e.message}")
            }
        }
    }

    fun recordCurrentBatterySample() {
        batteryDb.record(
            vin = settings.teslaVin.ifBlank { "MANGUST-TESLA" },
            levelPct = batteryLevel,
            rangeKm = rangeKm,
            capacityKwh = capacityKwh,
            voltage = voltage,
            tempC = tempC,
            powerKw = powerKw,
            charging = powerKw > 0.5
        )
    }

    fun getTelemetryJson(): JSONObject {
        val recent = batteryDb.recentSamples(16)
        val levels = JSONArray()
        for (i in recent.length() - 1 downTo 0) {
            levels.put(recent.getJSONObject(i).optInt("levelPct", batteryLevel))
        }
        if (levels.length() < 2) {
            levels.put(batteryLevel + 2)
            levels.put(batteryLevel + 1)
            levels.put(batteryLevel)
        }
        return JSONObject().apply {
            put("bleNativeLoaded", TeslaBleNative.loaded)
            put("bleConnected", bleConnected)
            put("sessionEstablished", sessionEstablished)
            put("hasKey", keyPemFile.exists())
            put("gear", gear)
            put("locked", locked)
            put("batteryLevel", batteryLevel)
            put("rangeKm", rangeKm)
            put("capacityKwh", capacityKwh)
            put("voltage", voltage)
            put("tempC", tempC)
            put("powerKw", powerKw)
            put("history", levels)
        }
    }
}
