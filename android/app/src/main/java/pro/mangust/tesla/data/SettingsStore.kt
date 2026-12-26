package pro.mangust.tesla.data

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

/**
 * Persistent configuration for MangustPro (100% free — zero license/paywall flags).
 */
class SettingsStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("mangustpro_settings", Context.MODE_PRIVATE)

    // Video & Audio
    var hevc: Boolean
        get() = prefs.getBoolean("hevc", false)
        set(v) = prefs.edit().putBoolean("hevc", v).apply()

    var legacyVideo: Boolean
        get() = prefs.getBoolean("legacyVideo", false)
        set(v) = prefs.edit().putBoolean("legacyVideo", v).apply()

    var adaptiveBitrate: Boolean
        get() = prefs.getBoolean("adaptiveBitrate", true)
        set(v) = prefs.edit().putBoolean("adaptiveBitrate", v).apply()

    var bitrateMbps: Int
        get() = prefs.getInt("bitrateMbps", 8).coerceIn(2, 16)
        set(v) = prefs.edit().putInt("bitrateMbps", v.coerceIn(2, 16)).apply()

    var videoScalePct: Int
        get() = prefs.getInt("videoScalePct", 100).coerceIn(50, 100)
        set(v) = prefs.edit().putInt("videoScalePct", v.coerceIn(50, 100)).apply()

    var densityDpi: Int
        get() = prefs.getInt("densityDpi", 200).coerceIn(120, 480)
        set(v) = prefs.edit().putInt("densityDpi", v.coerceIn(120, 480)).apply()

    var dynamicFps: Boolean
        get() = prefs.getBoolean("dynamicFps", false)
        set(v) = prefs.edit().putBoolean("dynamicFps", v).apply()

    var recoverVideo: Boolean
        get() = prefs.getBoolean("recoverVideo", true)
        set(v) = prefs.edit().putBoolean("recoverVideo", v).apply()

    var audioEnabled: Boolean
        get() = prefs.getBoolean("audioEnabled", true)
        set(v) = prefs.edit().putBoolean("audioEnabled", v).apply()

    var opusAudio: Boolean
        get() = prefs.getBoolean("opusAudio", false)
        set(v) = prefs.edit().putBoolean("opusAudio", v).apply()

    var audioDelayMs: Int
        get() = prefs.getInt("audioDelayMs", 45)
        set(v) = prefs.edit().putInt("audioDelayMs", v).apply()

    var autoPlayMusic: Boolean
        get() = prefs.getBoolean("autoPlayMusic", false)
        set(v) = prefs.edit().putBoolean("autoPlayMusic", v).apply()

    // Control & Input
    var forwardNotifications: Boolean
        get() = prefs.getBoolean("forwardNotifications", true)
        set(v) = prefs.edit().putBoolean("forwardNotifications", v).apply()

    var muteAlertBanners: Boolean
        get() = prefs.getBoolean("muteAlertBanners", false)
        set(v) = prefs.edit().putBoolean("muteAlertBanners", v).apply()

    var carKeyboard: Boolean
        get() = prefs.getBoolean("carKeyboard", true)
        set(v) = prefs.edit().putBoolean("carKeyboard", v).apply()

    var locationBridge: Boolean
        get() = prefs.getBoolean("locationBridge", true)
        set(v) = prefs.edit().putBoolean("locationBridge", v).apply()

    var gpsGuard: Boolean
        get() = prefs.getBoolean("gpsGuard", true)
        set(v) = prefs.edit().putBoolean("gpsGuard", v).apply()

    // Automation & Network
    var autoHotspot: Boolean
        get() = prefs.getBoolean("autoHotspot", false)
        set(v) = prefs.edit().putBoolean("autoHotspot", v).apply()

    var earlyHotspot: Boolean
        get() = prefs.getBoolean("earlyHotspot", false)
        set(v) = prefs.edit().putBoolean("earlyHotspot", v).apply()

    var phoneKeyNearText: String
        get() = prefs.getString("phoneKeyNearText", "Connected") ?: "Connected"
        set(v) = prefs.edit().putString("phoneKeyNearText", v).apply()

    var chargingStart: Boolean
        get() = prefs.getBoolean("chargingStart", false)
        set(v) = prefs.edit().putBoolean("chargingStart", v).apply()

    var unplugDelaySec: Int
        get() = prefs.getInt("unplugDelaySec", 10)
        set(v) = prefs.edit().putInt("unplugDelaySec", v).apply()

    var bluetoothTriggerAddress: String
        get() = prefs.getString("bluetoothTriggerAddress", "") ?: ""
        set(v) = prefs.edit().putString("bluetoothTriggerAddress", v).apply()

    var autoStopMinutes: Int
        get() = prefs.getInt("autoStopMinutes", 0)
        set(v) = prefs.edit().putInt("autoStopMinutes", v).apply()

    var restoreOnBoot: Boolean
        get() = prefs.getBoolean("restoreOnBoot", false)
        set(v) = prefs.edit().putBoolean("restoreOnBoot", v).apply()

    // Voice & Tesla
    var voiceEnabled: Boolean
        get() = prefs.getBoolean("voiceEnabled", true)
        set(v) = prefs.edit().putBoolean("voiceEnabled", v).apply()

    var wakeWordEnabled: Boolean
        get() = prefs.getBoolean("wakeWordEnabled", false)
        set(v) = prefs.edit().putBoolean("wakeWordEnabled", v).apply()

    var vehicleControls: Boolean
        get() = prefs.getBoolean("vehicleControls", true)
        set(v) = prefs.edit().putBoolean("vehicleControls", v).apply()

    var teslaVin: String
        get() = prefs.getString("teslaVin", "") ?: ""
        set(v) = prefs.edit().putString("teslaVin", v).apply()

    var teslaPin: String
        get() = prefs.getString("teslaPin", "0000") ?: "0000"
        set(v) = prefs.edit().putString("teslaPin", v).apply()

    var teslaFleetToken: String
        get() = prefs.getString("teslaFleetToken", "") ?: ""
        set(v) = prefs.edit().putString("teslaFleetToken", v).apply()

    var cloudServerUrl: String
        get() = prefs.getString("cloudServerUrl", "") ?: ""
        set(v) = prefs.edit().putString("cloudServerUrl", v).apply()

    var wallpaperDataUrl: String
        get() = prefs.getString("wallpaperDataUrl", "") ?: ""
        set(v) = prefs.edit().putString("wallpaperDataUrl", v).apply()

    var pairedBrowsersJson: String
        get() = prefs.getString("pairedBrowsersJson", "[]") ?: "[]"
        set(v) = prefs.edit().putString("pairedBrowsersJson", v).apply()

    fun getPairedBrowsers(): List<String> = try {
        val arr = org.json.JSONArray(pairedBrowsersJson)
        (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
    } catch (_: Exception) {
        emptyList()
    }

    fun addPairedBrowser(secret: String) {
        val clean = secret.trim()
        if (clean.isEmpty()) return
        val list = getPairedBrowsers().filter { it != clean }.toMutableList()
        list.add(0, clean)
        while (list.size > 5) list.removeAt(list.lastIndex)
        val arr = org.json.JSONArray()
        list.forEach { arr.put(it) }
        pairedBrowsersJson = arr.toString()
    }

    fun clearPairedBrowsers() {
        pairedBrowsersJson = "[]"
    }

    var serverPort: Int
        get() = prefs.getInt("serverPort", 8080)
        set(v) = prefs.edit().putInt("serverPort", v).apply()

    var useTls: Boolean
        get() = prefs.getBoolean("useTls", false)
        set(v) = prefs.edit().putBoolean("useTls", v).apply()

    var performanceMode: Boolean
        get() = prefs.getBoolean("performanceMode", false)
        set(v) = prefs.edit().putBoolean("performanceMode", v).apply()

    var adbPairedOnce: Boolean
        get() = prefs.getBoolean("adbPairedOnce", false)
        set(v) = prefs.edit().putBoolean("adbPairedOnce", v).apply()

    var adbTcpPort: Int
        get() = prefs.getInt("adbTcpPort", 0)
        set(v) = prefs.edit().putInt("adbTcpPort", v).apply()

    var turnServerUrl: String
        get() = prefs.getString("turnServerUrl", "") ?: ""
        set(v) = prefs.edit().putString("turnServerUrl", v.trim()).apply()

    fun toJson(): JSONObject = JSONObject().apply {
        put("hevc", hevc)
        put("legacyVideo", legacyVideo)
        put("adaptiveBitrate", adaptiveBitrate)
        put("bitrateMbps", bitrateMbps)
        put("videoScalePct", videoScalePct)
        put("densityDpi", densityDpi)
        put("dynamicFps", dynamicFps)
        put("recoverVideo", recoverVideo)
        put("audioEnabled", audioEnabled)
        put("opusAudio", opusAudio)
        put("audioDelayMs", audioDelayMs)
        put("autoPlayMusic", autoPlayMusic)
        put("forwardNotifications", forwardNotifications)
        put("muteAlertBanners", muteAlertBanners)
        put("carKeyboard", carKeyboard)
        put("locationBridge", locationBridge)
        put("gpsGuard", gpsGuard)
        put("autoHotspot", autoHotspot)
        put("earlyHotspot", earlyHotspot)
        put("phoneKeyNearText", phoneKeyNearText)
        put("chargingStart", chargingStart)
        put("unplugDelaySec", unplugDelaySec)
        put("bluetoothTriggerAddress", bluetoothTriggerAddress)
        put("autoStopMinutes", autoStopMinutes)
        put("restoreOnBoot", restoreOnBoot)
        put("voiceEnabled", voiceEnabled)
        put("wakeWordEnabled", wakeWordEnabled)
        put("vehicleControls", vehicleControls)
        put("teslaVin", teslaVin)
        put("teslaPin", teslaPin)
        put("cloudServerUrl", cloudServerUrl)
        put("serverPort", serverPort)
        put("useTls", useTls)
        put("performanceMode", performanceMode)
        put("pairedCount", getPairedBrowsers().size)
    }

    fun applyJson(obj: JSONObject) {
        obj.keys().forEach { k ->
            when (k) {
                "hevc" -> hevc = obj.optBoolean(k, hevc)
                "legacyVideo" -> legacyVideo = obj.optBoolean(k, legacyVideo)
                "adaptiveBitrate" -> adaptiveBitrate = obj.optBoolean(k, adaptiveBitrate)
                "bitrateMbps" -> bitrateMbps = obj.optInt(k, bitrateMbps)
                "videoScalePct" -> videoScalePct = obj.optInt(k, videoScalePct)
                "densityDpi" -> densityDpi = obj.optInt(k, densityDpi)
                "dynamicFps" -> dynamicFps = obj.optBoolean(k, dynamicFps)
                "recoverVideo" -> recoverVideo = obj.optBoolean(k, recoverVideo)
                "audioEnabled" -> audioEnabled = obj.optBoolean(k, audioEnabled)
                "opusAudio" -> opusAudio = obj.optBoolean(k, opusAudio)
                "audioDelayMs" -> audioDelayMs = obj.optInt(k, audioDelayMs)
                "autoPlayMusic" -> autoPlayMusic = obj.optBoolean(k, autoPlayMusic)
                "forwardNotifications" -> forwardNotifications = obj.optBoolean(k, forwardNotifications)
                "muteAlertBanners" -> muteAlertBanners = obj.optBoolean(k, muteAlertBanners)
                "carKeyboard" -> carKeyboard = obj.optBoolean(k, carKeyboard)
                "locationBridge" -> locationBridge = obj.optBoolean(k, locationBridge)
                "gpsGuard" -> gpsGuard = obj.optBoolean(k, gpsGuard)
                "autoHotspot" -> autoHotspot = obj.optBoolean(k, autoHotspot)
                "earlyHotspot" -> earlyHotspot = obj.optBoolean(k, earlyHotspot)
                "phoneKeyNearText" -> phoneKeyNearText = obj.optString(k, phoneKeyNearText)
                "chargingStart" -> chargingStart = obj.optBoolean(k, chargingStart)
                "unplugDelaySec" -> unplugDelaySec = obj.optInt(k, unplugDelaySec)
                "bluetoothTriggerAddress" -> bluetoothTriggerAddress = obj.optString(k, bluetoothTriggerAddress)
                "autoStopMinutes" -> autoStopMinutes = obj.optInt(k, autoStopMinutes)
                "restoreOnBoot" -> restoreOnBoot = obj.optBoolean(k, restoreOnBoot)
                "voiceEnabled" -> voiceEnabled = obj.optBoolean(k, voiceEnabled)
                "wakeWordEnabled" -> wakeWordEnabled = obj.optBoolean(k, wakeWordEnabled)
                "vehicleControls" -> vehicleControls = obj.optBoolean(k, vehicleControls)
                "teslaVin" -> teslaVin = obj.optString(k, teslaVin)
                "teslaPin" -> teslaPin = obj.optString(k, teslaPin)
                "teslaFleetToken" -> teslaFleetToken = obj.optString(k, teslaFleetToken)
                "cloudServerUrl" -> cloudServerUrl = obj.optString(k, cloudServerUrl)
                "wallpaperDataUrl" -> wallpaperDataUrl = obj.optString(k, wallpaperDataUrl)
                "serverPort" -> serverPort = obj.optInt(k, serverPort)
                "useTls" -> useTls = obj.optBoolean(k, useTls)
                "performanceMode" -> performanceMode = obj.optBoolean(k, performanceMode)
            }
        }
    }

    fun resetAll() {
        prefs.edit().clear().apply()
    }
}
