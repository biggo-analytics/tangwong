package dev.biggoanalytics.tangwong

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.*
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URL
import javax.net.ssl.HttpsURLConnection

class MainActivity : ComponentActivity() {
    private val site = Site(BuildConfig.HOST)
    private var view by mutableStateOf<WebView?>(null)
    private var loading by mutableStateOf(true)
    private var offline by mutableStateOf(false)
    private var pending = site.home
    private var confirm by mutableStateOf<(() -> Unit)?>(null)
    private var linking by mutableStateOf(false)
    private var login by mutableStateOf<Login?>(null)
    private var exchanging = false
    private var capture: PermissionRequest? = null
    private var permissionPrompt = false
    private var upload: ValueCallback<Array<Uri>>? = null
    private var attachment: String? = null
    private val permissions = mapOf(
        PermissionRequest.RESOURCE_AUDIO_CAPTURE to Manifest.permission.RECORD_AUDIO,
        PermissionRequest.RESOURCE_VIDEO_CAPTURE to Manifest.permission.CAMERA
    )

    private val permissionResult = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionPrompt = false
        capture?.let { completeCapture(it) }
    }
    // The first-launch question: mic, camera and notifications in one system dialog, asked once.
    private val firstLaunch = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionPrompt = false
        fetchToken()
    }
    private val pick = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { selected ->
        val files = selected.filter { it.scheme == "content" }
        upload?.onReceiveValue(files.takeIf { it.isNotEmpty() }?.toTypedArray())
        upload = null
    }
    private val save = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val url = attachment
        attachment = null
        if (url != null && uri?.scheme == "content") download(url, uri)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) { Screen() }
            }
        }
        fetchToken()
        open(intent?.getStringExtra(EXTRA_OPEN)?.takeIf(site::notice) ?: site.home)
    }

    private val store by lazy { PushStore(this) }

    /** Keep this device's Firebase token for the page (see the "TangWongPush" listener). No-op without Firebase. */
    private fun fetchToken(after: () -> Unit = {}) {
        if (!firebaseConfigured(this)) return after()
        // a sign-out whose deletion has not gone through yet is finished first; no token is made or kept meanwhile
        if (store.forgetting) return forgetToken(after)
        runCatching {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (task.isSuccessful) task.result?.let { store.token = it }
                after()
            }
        }.onFailure { after() }
    }

    /** Delete this device's token (signing out). Until Firebase confirms, the flag keeps notifications off and is retried at the next start. */
    private fun forgetToken(after: () -> Unit = {}) {
        store.forgetting = true
        store.token = null
        runCatching {
            FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener { task ->
                if (task.isSuccessful) {
                    store.forgetting = false
                    fetchToken(after)
                } else after()
            }
        }.onFailure { after() }
    }

    private fun pushState() = PushState.json(firebaseConfigured(this), notificationsAllowed(this), store.token)

    /** The page's only way to the app's notification state: this site's main frame, asking for "state" or "forget". */
    private fun pushMessage(web: WebView, data: String?, source: Uri, mainFrame: Boolean, reply: JavaScriptReplyProxy) {
        if (!mainFrame || web != view || source.toString().trimEnd('/') != site.origin || !site.page(web.url)) return
        when (data) {
            "state" -> reply.postMessage(pushState())
            // signing out: the old token stops working, and a new one is made for the next person
            "forget" -> if (firebaseConfigured(this)) forgetToken { reply.postMessage(pushState()) }
        }
    }

    /** After the first page load: ask once for mic, camera and (Android 13+) notifications. Never again after a refusal. */
    private fun askFirstLaunch() {
        if (store.asked || permissionPrompt || capture != null || !hasWindowFocus() || isFinishing || isDestroyed) return
        val wanted = buildList {
            add(Manifest.permission.RECORD_AUDIO)
            add(Manifest.permission.CAMERA)
            if (android.os.Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
        }.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        store.asked = true
        if (wanted.isEmpty()) return
        permissionPrompt = true
        firstLaunch.launch(wanted.toTypedArray())
    }

    private fun message(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun canCapture(request: PermissionRequest) =
        !isFinishing && !isDestroyed && !offline && !loading && site.capture(request.origin.toString(), view?.url) &&
            request.resources.isNotEmpty() && request.resources.all { it in permissions }

    private fun completeCapture(request: PermissionRequest) {
        capture = null
        if (canCapture(request) && request.resources.all {
                checkSelfPermission(permissions.getValue(it)) == PackageManager.PERMISSION_GRANTED
            }) request.grant(request.resources) else request.deny()
    }

    private fun abandonRequests() {
        capture?.deny()
        capture = null
        upload?.onReceiveValue(null)
        upload = null
    }

    private val chrome = object : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) {
            if (!hasWindowFocus() || permissionPrompt || capture != null || !canCapture(request)) return request.deny()
            val needed = request.resources.map { permissions.getValue(it) }
                .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (needed.isEmpty()) return completeCapture(request)
            capture = request
            permissionPrompt = true
            permissionResult.launch(needed.toTypedArray())
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (capture == request) capture = null
        }

        override fun onShowFileChooser(web: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            if (!site.house(web.url) || upload != null || !hasWindowFocus()) return false
            upload = callback
            pick.launch(params.acceptTypes.filter { '/' in it }.ifEmpty { listOf("*/*") }.toTypedArray())
            return true
        }
    }

    private val client = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(web: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            if (!request.isForMainFrame) return !url.startsWith("https://www.youtube-nocookie.com/embed/") && url != "about:blank"
            if (site.page(url)) return false
            if (request.hasGesture() && !request.isRedirect) {
                val signIn = site.login(url)
                when {
                    signIn != null -> beginLogin(signIn)
                    site.attachment(url) -> saveAttachment(url)
                    site.external(url) -> runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                }
            }
            return true
        }
        override fun onPageStarted(web: WebView, url: String, icon: android.graphics.Bitmap?) {
            abandonRequests()
            if (!site.page(url)) {
                web.stopLoading()
                offline = true
                loading = false
                return
            }
            pending = url
            loading = true
            offline = false
        }
        override fun onPageFinished(web: WebView, url: String) {
            if (web == view && site.page(url)) {
                loading = false
                askFirstLaunch()
            }
        }
        override fun onReceivedError(web: WebView, req: WebResourceRequest, err: WebResourceError) {
            if (req.isForMainFrame && web == view) {
                lifecycleScope.launch { Diagnostics.report(site, Failure.Navigation) }
                offline = true
                loading = false
            }
        }
        override fun onReceivedHttpError(web: WebView, req: WebResourceRequest, res: WebResourceResponse) {
            if (req.isForMainFrame && web == view) {
                lifecycleScope.launch { Diagnostics.report(site, Failure.Http) }
                offline = true
                loading = false
            }
        }
        override fun onRenderProcessGone(web: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (view == web) {
                lifecycleScope.launch { Diagnostics.report(site, Failure.Renderer) }
                view = null
                offline = true
                loading = false
                capture = null
                upload = null
            }
            return true
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun newWebView() = WebView(this).apply {
        // Fill the Compose box; with the default WRAP_CONTENT the page paints only partly.
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.userAgentString += " TangWongAndroid/1 TwBuild/android/${BuildConfig.VERSION_NAME}"
        settings.mediaPlaybackRequiresUserGesture = true
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = chrome
        webViewClient = client
        setDownloadListener { url, _, _, _, _ -> if (site.attachment(url)) saveAttachment(url) }
        // Only this site's own main frame gets the notification channel; a frame from another origin never sees it.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(this, "TangWongPush", setOf(site.origin)) { web, message, source, main, reply ->
                pushMessage(web, message.data, source, main, reply)
            }
        }
    }

    private fun saveAttachment(url: String) {
        if (attachment != null || !site.house(view?.url)) return
        attachment = url
        save.launch("TangWong-file")
    }

    private fun download(url: String, output: Uri) {
        val session = Login.session(site) ?: return
        lifecycleScope.launch {
            runCatching {
                withContext(Dispatchers.IO) {
                    val connection = URL(url).openConnection() as HttpsURLConnection
                    try {
                        connection.instanceFollowRedirects = false
                        connection.connectTimeout = 15_000
                        connection.readTimeout = 25_000
                        connection.setRequestProperty("Cookie", session)
                        check(connection.responseCode == 200 && connection.contentLengthLong in 1L..10_485_760L)
                        connection.inputStream.use { input ->
                            requireNotNull(contentResolver.openOutputStream(output)).use { input.copyTo(it) }
                        }
                    } finally { connection.disconnect() }
                }
            }.onFailure { message("ดาวน์โหลดไม่ได้ ตรวจสอบสิทธิ์แล้วลองอีกครั้ง") }
        }
    }

    private fun beginLogin(request: Pair<String, String>) {
        if (login != null) return
        val flow = Login(site)
        login = flow
        lifecycleScope.launch {
            try {
                val url = flow.start(request.first, request.second)
                if (login === flow) CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, Uri.parse(url))
            } catch (_: Exception) {
                if (login === flow) { login = null; message("เริ่มเข้าสู่ระบบไม่ได้") }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // a tapped notification: only a page of this site opens, and leaving a house asks first
        intent.getStringExtra(EXTRA_OPEN)?.takeIf(site::notice)?.let { url ->
            if (login == null) request { open(url) }
            return
        }
        val flow = login ?: return
        val code = site.callback(intent.dataString ?: return) ?: return
        if (exchanging) return
        exchanging = true
        lifecycleScope.launch {
            try {
                val (next, cookie) = flow.finish(code)
                if (login === flow) CookieManager.getInstance().setCookie(site.home, cookie) { ok ->
                    if (ok && !isDestroyed) open(next) else message("บันทึกการเข้าสู่ระบบไม่ได้")
                }
            } catch (_: Exception) { message("เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง") }
            finally { exchanging = false; login = null }
        }
    }

    private fun open(url: String) {
        if (!site.page(url)) return
        pending = url
        offline = false
        loading = true
        val web = view ?: newWebView().also { view = it }
        web.loadUrl(url, mapOf("Cache-Control" to "no-cache"))
    }

    private fun request(action: () -> Unit) {
        if (site.house(view?.url) || capture != null) confirm = action else action()
    }

    override fun onResume() {
        super.onResume()
        onScreen = true
        val web = view ?: return
        web.onResume()
        if (!loading && !offline && site.page(web.url))
            web.evaluateJavascript("window.dispatchEvent(new Event('tw:active'))", null)
    }

    override fun onPause() {
        onScreen = false
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        abandonRequests()
        super.onDestroy()
    }

    @Composable
    private fun Screen() {
        val web = view
        BackHandler {
            when {
                login != null -> login = null
                web?.canGoBack() == true -> request { web.goBack() }
                else -> request { finish() }
            }
        }
        Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton({ request { open(site.home) } }, enabled = login == null) { Text("หน้าหลัก") }
                Spacer(Modifier.weight(1f))
                TextButton({ linking = true }, enabled = login == null) { Text("เปิดลิงก์") }
                TextButton({ request { open(web?.url?.takeIf(site::page) ?: pending) } }, enabled = login == null) { Text("โหลดใหม่") }
            }
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                if (web != null) key(web) {
                    AndroidView(factory = { web }, modifier = Modifier.fillMaxSize(), onReset = null, onRelease = { it.destroy() }, update = {})
                }
                if (offline || login != null) Surface(Modifier.fillMaxSize()) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        Text(if (offline) "เปิดตั้งวงไม่ได้" else "กำลังเข้าสู่ระบบ")
                        Button({
                            if (offline) open(pending) else login = null
                        }) { Text(if (offline) "ลองอีกครั้ง" else "ยกเลิก") }
                    }
                }
            }
        }
        if (linking) {
            var input by remember { mutableStateOf("") }
            val url = site.link(input)
            AlertDialog(onDismissRequest = { linking = false }, title = { Text("เปิดลิงก์บ้าน") },
                text = {
                    OutlinedTextField(value = input, onValueChange = { input = it }, label = { Text("ลิงก์จากตั้งวง") },
                        isError = input.isNotBlank() && url == null, singleLine = true,
                        supportingText = { Text(if (input.isNotBlank() && url == null) "ตรวจสอบลิงก์บ้าน ข้อความ หรืองาน" else "ตรวจผู้ส่งก่อนเปิดลิงก์ชวน") })
                },
                confirmButton = { TextButton({ linking = false; if (url != null) request { open(url) } }, enabled = url != null) { Text("เปิดลิงก์") } },
                dismissButton = { TextButton({ linking = false }) { Text("ยกเลิก") } })
        }
        confirm?.let { action ->
            AlertDialog(onDismissRequest = { confirm = null }, title = { Text("ออกจากบ้านนี้ไหม") },
                text = { Text("การสนทนาและการแชร์หน้าจอจะหยุดลง") },
                confirmButton = { TextButton({ confirm = null; action() }) { Text("ดำเนินการต่อ") } },
                dismissButton = { TextButton({ confirm = null }) { Text("ยกเลิก") } })
        }
    }

    companion object {
        const val EXTRA_OPEN = "dev.biggoanalytics.tangwong.OPEN"

        /** The app is in front, so its page is drawing what arrives. */
        @Volatile
        var onScreen = false
            private set
    }
}
