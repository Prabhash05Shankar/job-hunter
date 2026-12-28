package com.jobhunter.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.core.content.edit
import org.json.JSONObject
import java.io.IOException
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

    /** Looks at each link between this phone and Job Hunter. Call off the main thread. */
    fun status(context: Context): Status {
        val vpn = tailscaleOn(context)
        val server = try { request("$base/api/alerts?since=${System.currentTimeMillis()}", token, null, 8_000); Server.ON }
            catch (e: PcError) { when (e.status) { 401 -> Server.UNPAIRED; 502, 503, 504 -> Server.OFF; else -> Server.ON } } // an answer of any kind means the PC is on
            catch (_: IOException) { return Status(vpn, false, null, false) }
        val starter = server == Server.OFF && try { request("$base/starter/status", token, null, 8_000).optBoolean("starter") } catch (_: Exception) { false }
        return Status(vpn, true, server, starter)
    }
    /** Turns on Job Hunter on the PC and waits until it is up. Call off the main thread. */
    fun start() { request("$base/starter/start", token, "{}", 45_000) }

    // Tailscale gives each device an address in 100.64.0.0/10. Some mobile networks do too, so only VPN connections count.
    @Suppress("DEPRECATION")
    private fun tailscaleOn(context: Context): Boolean {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        return cm.allNetworks.any { n ->
            cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true &&
                cm.getLinkProperties(n)?.linkAddresses.orEmpty().any { a -> a.address.address.let { it.size == 4 && it[0].toInt() == 100 && (it[1].toInt() and 0xC0) == 64 } }
        }
    }

    private fun request(url: String, token: String?, body: String?, timeout: Int = 15_000): JSONObject {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = minOf(timeout, 15_000); c.readTimeout = timeout; c.instanceFollowRedirects = false
            if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) { c.requestMethod = "POST"; c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
            val ok = c.responseCode == 200
            val text = (if (ok) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (!ok) throw PcError(runCatching { JSONObject(text).getString("error") }.getOrDefault("The PC did not accept this request"), c.responseCode)
            return JSONObject(text)
        } finally { c.disconnect() }
    }
}
class PcError(message: String, val status: Int) : Exception(message)

enum class Server { ON, OFF, UNPAIRED }
/** [server] is null when the PC did not answer. [starter]: the helper that can turn Job Hunter on is running. */
data class Status(val tailscale: Boolean, val pc: Boolean, val server: Server?, val starter: Boolean)

data class PairLink(val base: String, val code: String) {
    companion object {
        private val shape = Regex("""^(https://[A-Za-z0-9.-]+(?::\d{1,5})?)/?#pair=([0-9a-f]{32})$""")
        fun parse(text: String): PairLink? = shape.find(text.trim())?.let { PairLink(it.groupValues[1].lowercase(), it.groupValues[2]) }
    }
}
