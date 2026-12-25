package pro.mangust.tesla.ui

import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import pro.mangust.tesla.stream.StreamingService

/**
 * OLED-friendly phone screensaver during driving sessions (Clock, Date, Battery, Stop Streaming).
 */
class IdleScreenActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val batIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = (batIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100).coerceAtLeast(1)
        val pct = if (level >= 0) (level * 100) / scale else 0

        val wv = WebView(this).apply {
            settings.javaScriptEnabled = true
            addJavascriptInterface(object {
                @JavascriptInterface fun close() = runOnUiThread { finish() }
                @JavascriptInterface fun stopStream() = runOnUiThread {
                    startService(Intent(this@IdleScreenActivity, StreamingService::class.java).setAction(StreamingService.ACTION_STOP))
                    finish()
                }
            }, "SaverNative")
            loadDataWithBaseURL(null, """
                <!doctype html><html lang="uk"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
                <style>
                  body{margin:0;background:#000;color:#e5e7eb;font-family:-apple-system,sans-serif;height:100vh;display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:48px 24px;box-sizing:border-box;text-align:center}
                  .t{font-size:84px;font-weight:700;letter-spacing:-.04em}
                  .d{font-size:18px;color:#9ca3af;margin-top:6px}
                  .b{display:flex;flex-direction:column;gap:12px;width:100%;max-width:320px}
                  button{height:48px;border-radius:14px;border:1px solid rgba(255,255,255,.18);background:#151821;color:#fff;font-size:15px;font-weight:600}
                  button.danger{background:rgba(225,29,72,.22);border-color:rgba(225,29,72,.5);color:#fda4af}
                </style></head><body>
                  <div style="color:#ff5e2b;font-weight:700;letter-spacing:.08em">MANGUSTPRO</div>
                  <div><div class="t" id="tm">--:--</div><div class="d" id="dt"></div><div class="d">Заряд телефона: $pct%</div></div>
                  <div class="b">
                    <button class="danger" onclick="SaverNative.stopStream()">Зупинити трансляцію</button>
                    <button onclick="SaverNative.close()">Закрити заставку</button>
                  </div>
                  <script>
                    function tick(){
                      const n=new Date();
                      document.getElementById('tm').textContent=n.toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'});
                      document.getElementById('dt').textContent=n.toLocaleDateString('uk-UA',{weekday:'long',day:'numeric',month:'long'});
                    }
                    tick(); setInterval(tick, 10000);
                  </script>
                </body></html>
            """.trimIndent(), "text/html", "UTF-8", null)
        }
        setContentView(wv)
    }
}
