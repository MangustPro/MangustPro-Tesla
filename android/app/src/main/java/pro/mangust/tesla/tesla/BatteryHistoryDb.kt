package pro.mangust.tesla.tesla

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

/**
 * 100% Free Local SQLite Battery Telemetry & Charging History Database.
 * Replaces paid cloud battery subscriptions with private on-device storage.
 */
class BatteryHistoryDb(context: Context) :
    SQLiteOpenHelper(context, "mangust_battery_history.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS battery_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                vin TEXT NOT NULL,
                level_pct INTEGER NOT NULL,
                range_km REAL NOT NULL,
                capacity_kwh REAL NOT NULL,
                voltage REAL NOT NULL,
                temp_c REAL NOT NULL,
                power_kw REAL NOT NULL,
                charging INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_battery_ts ON battery_samples(ts)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {}

    fun record(
        vin: String,
        levelPct: Int,
        rangeKm: Double,
        capacityKwh: Double,
        voltage: Double,
        tempC: Double,
        powerKw: Double,
        charging: Boolean,
    ) {
        val cv = ContentValues().apply {
            put("ts", System.currentTimeMillis())
            put("vin", vin)
            put("level_pct", levelPct)
            put("range_km", rangeKm)
            put("capacity_kwh", capacityKwh)
            put("voltage", voltage)
            put("temp_c", tempC)
            put("power_kw", powerKw)
            put("charging", if (charging) 1 else 0)
        }
        writableDatabase.insert("battery_samples", null, cv)
    }

    fun recentSamples(limit: Int = 60): JSONArray {
        val arr = JSONArray()
        readableDatabase.rawQuery(
            "SELECT ts, vin, level_pct, range_km, capacity_kwh, voltage, temp_c, power_kw, charging FROM battery_samples ORDER BY ts DESC LIMIT ?",
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                arr.put(JSONObject().apply {
                    put("ts", c.getLong(0))
                    put("vin", c.getString(1))
                    put("levelPct", c.getInt(2))
                    put("rangeKm", c.getDouble(3))
                    put("capacityKwh", c.getDouble(4))
                    put("voltage", c.getDouble(5))
                    put("tempC", c.getDouble(6))
                    put("powerKw", c.getDouble(7))
                    put("charging", c.getInt(8) == 1)
                })
            }
        }
        return arr
    }

    fun clearAll() {
        writableDatabase.delete("battery_samples", null, null)
    }
}
