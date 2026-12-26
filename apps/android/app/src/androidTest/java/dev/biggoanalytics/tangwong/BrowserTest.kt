package dev.biggoanalytics.tangwong

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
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
        }
    }
}
