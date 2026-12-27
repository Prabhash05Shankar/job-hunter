package com.jobhunter.app

import android.content.Context
import androidx.core.content.edit
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** The paired PC: its address and this phone's key, kept in the app's private storage. */
class Pc(context: Context) {
    private val prefs = context.getSharedPreferences("pc", Context.MODE_PRIVATE)
    val base get() = prefs.getString("base", null)
    val token get() = prefs.getString("token", null)
    var since: Long
        get() = prefs.getLong("since", 0)
        set(v) = prefs.edit { putLong("since", v) }
    var asked: Set<String>
        get() = prefs.getStringSet("asked", emptySet())!!.toSet()
        set(v) = prefs.edit { putStringSet("asked", v) }

    fun save(base: String, token: String) = prefs.edit { clear(); putString("base", base); putString("token", token) }

    /** Swaps a one-time pairing code for this phone's own key. Call off the main thread. */
    fun pair(link: PairLink, name: String) {
        val r = request(link.base + "/api/pair", null, JSONObject().put("code", link.code).put("name", name).toString())
        save(link.base, r.getString("token"))
    }
    fun alerts(): JSONObject = request("$base/api/alerts?since=$since", token, null)

    private fun request(url: String, token: String?, body: String?): JSONObject {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 15_000; c.readTimeout = 15_000; c.instanceFollowRedirects = false
            if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) { c.requestMethod = "POST"; c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
            val ok = c.responseCode == 200
            val text = (if (ok) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (!ok) throw PcError(runCatching { JSONObject(text).getString("error") }.getOrDefault("The PC did not accept this request"))
            return JSONObject(text)
        } finally { c.disconnect() }
    }
}
class PcError(message: String) : Exception(message)

data class PairLink(val base: String, val code: String) {
    companion object {
        private val shape = Regex("""^(https://[A-Za-z0-9.-]+(?::\d{1,5})?)/?#pair=([0-9a-f]{32})$""")
        fun parse(text: String): PairLink? = shape.find(text.trim())?.let { PairLink(it.groupValues[1].lowercase(), it.groupValues[2]) }
    }
}
