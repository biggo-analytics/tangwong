package dev.biggoanalytics.tangwong

import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal enum class Failure(val code: String) {
    Navigation("navigation_failed"), Http("http_failed"), Renderer("renderer_stopped")
}

// Called from WebView callbacks on the main thread. Keep the allowance across Activity recreation.
internal class DiagnosticBudget {
    private val sent = mutableSetOf<Failure>()
    var paused = false
    fun take(event: Failure) = !paused && sent.size < 3 && sent.add(event)
}

internal object Diagnostics {
    private val budget = DiagnosticBudget()

    suspend fun report(site: Site, event: Failure) {
        if (BuildConfig.DEBUG || !budget.take(event)) return
        val status = withContext(Dispatchers.IO) {
            runCatching {
                val connection = URL(site.origin + "/api/client-errors").openConnection() as HttpsURLConnection
                try {
                    connection.connectTimeout = 4000
                    connection.readTimeout = 4000
                    connection.instanceFollowRedirects = false
                    connection.useCaches = false
                    connection.requestMethod = "POST"
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.setRequestProperty("Origin", site.origin)
                    connection.doOutput = true
                    val body = JSONObject().put("platform", "android").put("source", "webview")
                        .put("code", event.code).put("build", BuildConfig.VERSION_CODE.toString())
                        .put("app_version", BuildConfig.VERSION_NAME).toString()
                    connection.outputStream.use { it.write(body.toByteArray()) }
                    connection.responseCode
                } finally { connection.disconnect() }
            }.getOrNull()
        }
        if (status != null && status != 204) budget.paused = true
    }
}
