package dev.biggoanalytics.tangwong

import android.webkit.CookieManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.net.ssl.HttpsURLConnection

// Use the existing native ticket endpoints. The provider never runs in WebView.
class Login(private val site: Site) {
    private val verifier = encode(ByteArray(32).also { SecureRandom().nextBytes(it) })
    private val previous = session(site)
    private val started = android.os.SystemClock.elapsedRealtime()

    private fun encode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private suspend fun post(route: String, values: Map<String, String>) = withContext(Dispatchers.IO) {
        val url = URL(site.origin + "/api/apple/" + route)
        val connection = url.openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.requestMethod = "POST"
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Origin", site.origin)
            if (previous != null) connection.setRequestProperty("Cookie", previous)
            connection.doOutput = true
            connection.outputStream.use { it.write(JSONObject(values).toString().toByteArray()) }
            check(connection.responseCode == 200 && connection.contentType?.substringBefore(';') == "application/json")
            val json = connection.inputStream.bufferedReader().use { JSONObject(it.readText()) }
            json to connection.getHeaderField("Set-Cookie")
        } finally { connection.disconnect() }
    }

    suspend fun start(provider: String, next: String): String {
        val challenge = encode(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val (json, _) = post("start", mapOf("challenge" to challenge, "provider" to provider, "next" to next))
        return requireNotNull(site.authorize(json.getString("path")))
    }

    suspend fun finish(code: String): Pair<String, String> {
        check(android.os.SystemClock.elapsedRealtime() - started < 600_000 && session(site) == previous)
        val (json, cookie) = post("finish", mapOf("code" to code, "verifier" to verifier))
        val next = requireNotNull(site.destination(json.getString("next")))
        val header = requireNotNull(cookie)
        val parts = header.split(';').map { it.trim() }
        val attrs = parts.drop(1).map { it.lowercase() }
        check(parts.first().matches(sessionPattern) && "secure" in attrs && "httponly" in attrs && "path=/" in attrs)
        check(attrs.none { it.startsWith("domain=") } && session(site) == previous)
        return next to header
    }

    companion object {
        private val sessionPattern = Regex("tw_session=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{43}")
        fun session(site: Site) = CookieManager.getInstance().getCookie(site.home)
            ?.split(';')?.map { it.trim() }?.singleOrNull { it.matches(sessionPattern) }
    }
}
