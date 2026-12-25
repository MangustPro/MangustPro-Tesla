package pro.mangust.tesla.voice

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import pro.mangust.tesla.data.DiagnosticsLog
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream
import kotlin.concurrent.thread

/**
 * Dual-Engine Offline Wake-Word Detector ("Hey Mangust" / "Привіт Мангуст"):
 * 1. Real Offline Vosk engine (Apache 2.0 `libvosk.so`) when an offline model is installed
 *    (supports Ukrainian `vosk-model-small-uk-v3-small` & English `vosk-model-small-en-us-0.15` via 1-tap free download)
 * 2. Zero-size fallback to Android on-device SpeechRecognizer if no Vosk model is downloaded yet.
 */
class WakeWordEngine(
    private val context: Context,
    private val onWake: () -> Unit,
) {
    companion object {
        const val MODEL_URL_UK = "https://alphacephei.com/vosk/models/vosk-model-small-uk-v3-small.zip"
        const val MODEL_URL_EN = "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"

        fun modelDir(context: Context): File = File(context.filesDir, "vosk-model")
        fun hasOfflineModel(context: Context): Boolean {
            val d = modelDir(context)
            return d.exists() && d.listFiles()?.isNotEmpty() == true
        }

        fun downloadOfflineModel(context: Context, lang: String, onProgress: (String) -> Unit) {
            thread(name = "VoskModelDownload", isDaemon = true) {
                val urlStr = if (lang == "en") MODEL_URL_EN else MODEL_URL_UK
                try {
                    onProgress("Завантаження офлайн-моделі Vosk ($lang)…")
                    val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 15_000
                        readTimeout = 60_000
                    }
                    val target = modelDir(context)
                    target.deleteRecursively()
                    target.mkdirs()

                    ZipInputStream(conn.inputStream).use { zis ->
                        var entry = zis.nextEntry
                        while (entry != null) {
                            val rel = entry.name.substringAfter("/", "")
                            if (rel.isNotEmpty() && !rel.contains("..")) {
                                val outFile = File(target, rel)
                                if (entry.isDirectory) {
                                    outFile.mkdirs()
                                } else {
                                    outFile.parentFile?.mkdirs()
                                    FileOutputStream(outFile).use { fos -> zis.copyTo(fos) }
                                }
                            }
                            zis.closeEntry()
                            entry = zis.nextEntry
                        }
                    }
                    DiagnosticsLog.log("Voice", "Offline Vosk model ($lang) installed to ${target.absolutePath}")
                    onProgress("Офлайн-модель Vosk ($lang) встановлено! Голосовий запуск працює без інтернету.")
                } catch (e: Exception) {
                    DiagnosticsLog.log("Voice", "Vosk download failed: ${e.message}")
                    onProgress("Помилка завантаження Vosk: ${e.message}")
                }
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var speechRecognizer: SpeechRecognizer? = null
    private var voskModel: Model? = null
    private var voskRecorder: AudioRecord? = null
    @Volatile private var active = false
    private var lastTriggerAt = 0L

    fun start() {
        if (active) return
        active = true
        if (hasOfflineModel(context)) {
            startVoskOffline()
        } else {
            mainHandler.post { startAndroidFallback() }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startVoskOffline() {
        thread(name = "MangustVoskWake", isDaemon = true) {
            try {
                val model = Model(modelDir(context).absolutePath)
                voskModel = model
                val rec = Recognizer(model, 16000.0f)
                val minBuf = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
                val ar = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    16000,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    maxOf(minBuf * 2, 4096)
                )
                voskRecorder = ar
                ar.startRecording()
                DiagnosticsLog.log("Voice", "Offline Vosk wake-word listening for 'Hey Mangust' / 'Мангуст'")

                val buf = ByteArray(2048)
                while (active) {
                    val n = ar.read(buf, 0, buf.size)
                    if (n <= 0) continue
                    val textJson = if (rec.acceptWaveForm(buf, n)) rec.result else rec.partialResult
                    val phrase = runCatching {
                        val obj = JSONObject(textJson)
                        obj.optString("text", obj.optString("partial", ""))
                    }.getOrDefault("")
                    if (matchesWakePhrase(phrase)) {
                        triggerWake()
                        rec.reset()
                    }
                }
                rec.close()
            } catch (e: Exception) {
                DiagnosticsLog.log("Voice", "Vosk offline error, falling back to Android Speech: ${e.message}")
                if (active) mainHandler.post { startAndroidFallback() }
            }
        }
    }

    private fun startAndroidFallback() {
        if (!active || !SpeechRecognizer.isRecognitionAvailable(context)) return
        try {
            speechRecognizer?.destroy()
            val sr = SpeechRecognizer.createSpeechRecognizer(context)
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onError(error: Int) { scheduleRestart() }
                override fun onPartialResults(partial: Bundle?) { checkBundle(partial) }
                override fun onResults(results: Bundle?) { checkBundle(results); scheduleRestart() }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            speechRecognizer = sr
            sr.startListening(intent)
        } catch (_: Exception) {}
    }

    private fun checkBundle(bundle: Bundle?) {
        val list = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
        if (list.any { matchesWakePhrase(it) }) triggerWake()
    }

    private fun matchesWakePhrase(text: String): Boolean {
        val low = text.lowercase()
        return low.contains("mangust") || low.contains("мангуст") || low.contains("hey mango")
    }

    private fun triggerWake() {
        val now = System.currentTimeMillis()
        if (now - lastTriggerAt < 4000L) return
        lastTriggerAt = now
        mainHandler.post { onWake() }
    }

    private fun scheduleRestart() {
        if (!active) return
        mainHandler.postDelayed({ if (active) startAndroidFallback() }, 1200L)
    }

    fun stop() {
        active = false
        try { voskRecorder?.stop() } catch (_: Exception) {}
        try { voskRecorder?.release() } catch (_: Exception) {}
        voskRecorder = null
        try { voskModel?.close() } catch (_: Exception) {}
        voskModel = null
        mainHandler.post {
            try { speechRecognizer?.destroy() } catch (_: Exception) {}
            speechRecognizer = null
        }
    }
}
