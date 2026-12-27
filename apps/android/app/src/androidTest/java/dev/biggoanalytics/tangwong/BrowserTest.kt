package dev.biggoanalytics.tangwong

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.view.View
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class BrowserTest {
    private fun find(root: View): WebView? {
        if (root is WebView) return root
        if (root is ViewGroup) for (i in 0 until root.childCount) find(root.getChildAt(i))?.let { return it }
        return null
    }

    private fun until(name: String, check: () -> Boolean) {
        val limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(45)
        do {
            if (check()) return
            Thread.sleep(200)
        } while (System.nanoTime() < limit)
        fail(name)
    }

    private fun script(app: ActivityScenario<MainActivity>, js: String): Boolean {
        val result = CountDownLatch(1)
        var success = false
        app.onActivity { activity ->
            val web = find(activity.window.decorView)
            if (web == null) result.countDown()
            else web.evaluateJavascript(js) { value -> success = value == "true"; result.countDown() }
        }
        return result.await(5, TimeUnit.SECONDS) && success
    }

    @Test fun realHomeAndResume() {
        ActivityScenario.launch(MainActivity::class.java).use { app ->
            until("Visible landing page and native UA") {
                script(app, "!!document.querySelector('.welcome-join') && navigator.userAgent.includes('TangWongAndroid/1')")
            }
            val device = InstrumentationRegistry.getInstrumentation()
            val screens = listOf("welcome" to "#top", "features" to "#features", "avatar" to ".welcome-join form")
            check(BuildConfig.DEBUG && device.targetContext.packageName.endsWith(".testing"))
            check(Build.HARDWARE in setOf("ranchu", "goldfish"))
            check(InstrumentationRegistry.getArguments().getString("emulatorChecks") == "true")
            check(script(app, "!!document.querySelector('.welcome-join') && !document.querySelector('.home') && location.pathname === '/'"))
            val previewWindow = android.view.WindowManager.LayoutParams.FLAG_SECURE
            try {
                app.onActivity { activity ->
                    check(Uri.parse(requireNotNull(find(activity.window.decorView)).url).host == "tangwong.biggo-analytics-tech.workers.dev")
                    activity.window.clearFlags(previewWindow)
                }
                until("Emulator public preview ready") {
                    val first = requireNotNull(device.uiAutomation.takeScreenshot())
                    val painted = first.getPixel(first.width / 2, first.height / 2) != android.graphics.Color.BLACK
                    first.recycle()
                    painted
                }
                val dimensions = CountDownLatch(1)
                app.onActivity { activity ->
                    val web = requireNotNull(find(activity.window.decorView))
                    android.util.Log.i("StoreViews", "Measured native ${web.width} ${web.height} ${web.resources.displayMetrics.density}")
                    web.evaluateJavascript("""
                        (() => {
                            const sizes = () => {
                              const node = document.documentElement;
                              const style = getComputedStyle(node);
                              return [innerWidth,innerHeight,visualViewport.height,visualViewport.scale,node.clientHeight,style.getPropertyValue('--app-height'),
                                ...['body','#root','.welcome'].map(k=>{const el=document.querySelector(k);return [k,el.clientHeight,getComputedStyle(el).height]})];
                            };
                            const first = sizes();
                            const steps = [first];
                            for(const value of ['100vh','100%',innerHeight+'px']) {
                              if (document.querySelector('.welcome').clientHeight > 0) break;
                              document.documentElement.style.setProperty('--app-height',value);
                              steps.push(sizes());
                            }
                            return steps;
                        })()
                    """.trimIndent()) { result ->
                        android.util.Log.i("StoreViews", "Web metrics $result")
                        dimensions.countDown()
                    }
                }
                assertTrue(dimensions.await(10,TimeUnit.SECONDS))
                var lastFrame = 0
                for ((name, selector) in screens) {
                    until("Load $name") {
                        script(app, """
                            (() => {
                                const el = document.querySelector('$selector');
                                if (!el || document.fonts.status !== 'loaded') return false;
                                el.scrollIntoView({block:'start',behavior:'instant'});
                                const box = el.getBoundingClientRect();
                                return box.top < innerHeight && box.bottom > 0 &&
                                    document.documentElement.lang === 'th' && !document.querySelector('#downloads') &&
                                    [...document.querySelectorAll('.welcome-garden,.welcome-features img')].every(i=>i.complete && i.naturalWidth>0);
                            })()
                        """.trimIndent())
                    }
                    check(script(app, "!!document.querySelector('.welcome-join') && !document.querySelector('.home') && location.pathname === '/'"))
                    val rendered = CountDownLatch(1)
                    app.onActivity { activity ->
                        val web = requireNotNull(find(activity.window.decorView))
                        check(Uri.parse(web.url).host == "tangwong.biggo-analytics-tech.workers.dev")
                        web.postVisualStateCallback(1, object : WebView.VisualStateCallback() {
                            override fun onComplete(requestId: Long) {
                                web.postOnAnimation { rendered.countDown() }
                            }
                        })
                    }
                    assertTrue(rendered.await(10, TimeUnit.SECONDS))
                    val reading = CountDownLatch(1)
                    app.onActivity { activity ->
                        val view = requireNotNull(find(activity.window.decorView))
                        view.evaluateJavascript("""
                            (() => ['.welcome', '.welcome-brand','.welcome-features h2','.welcome-chat','.welcome-chat img','.welcome-join form'].map(key => {
                                const el = document.querySelector(key);
                                if(!el) return null;
                                const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
                                return [key, r.x, r.y, r.width, r.height, cs.display, cs.opacity, cs.visibility, cs.color, cs.backgroundColor];
                            }))()
                        """.trimIndent()) { data ->
                            android.util.Log.i("StoreViews", "$name $data")
                            reading.countDown()
                        }
                    }
                    assertTrue(reading.await(10, TimeUnit.SECONDS))
                    var previous = 0
                    var stable = 0
                    var ready: android.graphics.Bitmap? = null
                    until("Wait for a stable frame $name") {
                        device.waitForIdleSync()
                        val candidate = requireNotNull(device.uiAutomation.takeScreenshot())
                        val colors = mutableSetOf<Int>()
                        var hash = 1
                        for (y in 230 until candidate.height - 100 step 11) {
                            for (x in 36 until candidate.width - 36 step 11) {
                                val pixel = candidate.getPixel(x, y)
                                colors.add(pixel)
                                hash = 31 * hash + pixel
                            }
                        }
                        stable = if (hash == previous && hash != lastFrame) stable + 1 else 0
                        previous = hash
                        if (stable >= 6) {
                            android.util.Log.i("StoreViews", "$name colors: ${colors.size}")
                            ready = candidate
                        } else candidate.recycle()
                        ready != null
                    }
                    lastFrame = previous
                    val image = requireNotNull(ready)
                    device.targetContext.openFileOutput("$name.png", 0).use {
                        assertTrue(image.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it))
                    }
                    image.recycle()
                }
            } finally {
                app.onActivity {
                    it.window.addFlags(previewWindow)
                }
            }
            assertTrue(script(app, "window.scrollTo({top:0,behavior:'instant'});true"))
            app.onActivity { activity ->
                val web = requireNotNull(find(activity.window.decorView))
                assertFalse(web.settings.allowFileAccess)
                assertFalse(web.settings.allowContentAccess)
                assertTrue(web.settings.mediaPlaybackRequiresUserGesture)
                assertEquals(PackageManager.PERMISSION_DENIED, activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO))
                assertEquals(PackageManager.PERMISSION_DENIED, activity.checkSelfPermission(Manifest.permission.CAMERA))
                var denied = false
                requireNotNull(web.webChromeClient).onPermissionRequest(object : PermissionRequest() {
                    override fun getOrigin() = Uri.parse("https://" + BuildConfig.HOST)
                    override fun getResources() = arrayOf(RESOURCE_AUDIO_CAPTURE, RESOURCE_VIDEO_CAPTURE)
                    override fun grant(resources: Array<out String>?) { fail("Capture allowed outside a house") }
                    override fun deny() { denied = true }
                })
                assertTrue(denied)
            }
            assertTrue(script(app, "window.addEventListener('tw:active',()=>{window.testResumed=true}); true"))
            app.moveToState(Lifecycle.State.CREATED)
            app.moveToState(Lifecycle.State.RESUMED)
            until("Native resume event") { script(app, "window.testResumed===true") }
            if (BuildConfig.HOST.startsWith("pr-")) {
                // Simulate a new release without changing the server or reloading an unfinished form.
                assertTrue(script(app, """
                    (() => {
                      const input = document.querySelector('.welcome-join input');
                      input.value = 'ร่างทดสอบ';
                      input.dispatchEvent(new Event('input', {bubbles:true}));
                      const original = window.fetch.bind(window);
                      window.fetch = (url, ...args) => url === '/build.json'
                        ? Promise.resolve(new Response(JSON.stringify({build:1900000000001}))) : original(url,...args);
                      return true;
                    })()
                """.trimIndent()))
                app.moveToState(Lifecycle.State.CREATED)
                app.moveToState(Lifecycle.State.RESUMED)
                until("Update bar keeps the draft") {
                    script(app, "!!document.querySelector('[data-stale-build]') && document.querySelector('.welcome-join input').value==='ร่างทดสอบ'")
                }
            }
            app.onActivity { find(it.window.decorView)?.loadUrl("https://" + BuildConfig.HOST + "/privacy") }
            until("Privacy route") { script(app, "!!document.querySelector('main.privacy h1')") }
            app.onActivity { find(it.window.decorView)?.goBack() }
            until("Back to home") { script(app, "!!document.querySelector('.welcome-join')") }
            if (BuildConfig.HOST.startsWith("pr-") && InstrumentationRegistry.getArguments().getString("emulatorChecks") == "true") {
                check(Build.HARDWARE in setOf("ranchu", "goldfish"))
                captureAndSleep(app)
            }
        }
    }

    // Only a disposable hosted emulator with both cameras and audio disabled. No getUserMedia.
    private fun captureAndSleep(app: ActivityScenario<MainActivity>) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val automation = instrumentation.uiAutomation
        val ctx = instrumentation.targetContext
        val power = requireNotNull(ctx.getSystemService(PowerManager::class.java))
        fun command(cmd: String) {
            ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(cmd)).use { it.readBytes() }
        }
        automation.grantRuntimePermission(ctx.packageName, Manifest.permission.RECORD_AUDIO)
        automation.grantRuntimePermission(ctx.packageName, Manifest.permission.CAMERA)
        val origin = "https://" + BuildConfig.HOST
        // Change only the current document's route. Never create or enter a server-side house.
        assertTrue(script(app, "history.replaceState(null,'','/h/abcde12345'); true"))
        until("Foreground house") {
            var ready = false
            app.onActivity { ready = it.hasWindowFocus() && find(it.window.decorView)?.url == "$origin/h/abcde12345" }
            ready
        }
        app.onActivity { activity ->
            val web = requireNotNull(find(activity.window.decorView))
            fun decision(frame: String, resource: String): Boolean {
                var answer: Boolean? = null
                requireNotNull(web.webChromeClient).onPermissionRequest(object : PermissionRequest() {
                    override fun getOrigin() = Uri.parse(frame)
                    override fun getResources() = arrayOf(resource)
                    override fun grant(resources: Array<out String>?) { answer = resources?.singleOrNull() == resource }
                    override fun deny() { answer = false }
                })
                return requireNotNull(answer)
            }
            for (resource in listOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE, PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                assertTrue(decision(origin, resource))
                assertFalse(decision("https://other.invalid", resource))
            }
            assertFalse(decision(origin, PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID))
        }
        assertTrue(script(app, """
            window.addEventListener('tw:active', () => { window.woke = true });
            history.replaceState(null,'','/');
            true
        """.trimIndent()))
        try {
            command("input keyevent KEYCODE_SLEEP")
            until("Emulator screen switched off") { !power.isInteractive && app.state != Lifecycle.State.RESUMED }
        } finally {
            command("input keyevent KEYCODE_WAKEUP")
            command("wm dismiss-keyguard")
        }
        until("Return to the same document after wake") {
            power.isInteractive && app.state == Lifecycle.State.RESUMED && script(app, "window.woke===true")
        }
    }
}
