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
            // Presence in the DOM is not enough: Android can report a zero-height CSS viewport.
            until("The landing page fills the visible window") {
                script(app, """
                    (() => {
                        const page = document.querySelector('.welcome');
                        const visible = Math.min(innerHeight, window.visualViewport?.height || innerHeight);
                        return visible > 0 && page?.clientHeight > 0 && Math.abs(page.clientHeight - visible) <= 1;
                    })()
                """.trimIndent())
            }
            until("The nickname field is reachable after scrolling") {
                script(app, """
                    (() => {
                        const input = document.querySelector('.welcome-join input[autocomplete=nickname]');
                        if (!input) return false;
                        input.scrollIntoView({block:'center', behavior:'instant'});
                        const r = input.getBoundingClientRect();
                        return r.width > 0 && r.height > 0 && document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) === input;
                    })()
                """.trimIndent())
            }
            assertTrue(script(app, "document.querySelector('.welcome').scrollTop = 0; true"))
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

    // Disposable CI targets only. Never take a personal handset out of its current state.
    @Test fun silentSleep() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val ctx = instrumentation.targetContext
        val automation = instrumentation.uiAutomation
        val target = InstrumentationRegistry.getArguments().getString("labSleep")
        val emulator = Build.HARDWARE in setOf("ranchu", "goldfish")
        val lab = android.provider.Settings.System.getString(ctx.contentResolver, "firebase.test.lab") == "true"
        check(BuildConfig.DEBUG && ((emulator && target == "emulator") || (lab && target == "firebase")))
        check(BuildConfig.HOST == "tangwong.biggo-analytics-tech.workers.dev")
        val power = requireNotNull(ctx.getSystemService(PowerManager::class.java))
        val keyguard = requireNotNull(ctx.getSystemService(android.app.KeyguardManager::class.java))
        check(!keyguard.isDeviceSecure && !keyguard.isKeyguardLocked && power.isInteractive)
        fun command(cmd: String) {
            ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(cmd)).use { it.readBytes() }
        }
        fun report(s: String) {
            instrumentation.sendStatus(2, android.os.Bundle().apply { putString("stream", "\nTW_SLEEP " + s + "\n") })
        }
        ActivityScenario.launch(MainActivity::class.java).use { app ->
            until("Public welcome") {
                script(app, "!!document.querySelector('main.welcome .welcome-actions button') && !document.querySelector('.home')")
            }
            lateinit var web: WebView
            val xy = IntArray(2)
            app.onActivity {
                web = requireNotNull(find(it.window.decorView))
                web.getLocationOnScreen(xy)
                xy[0] += web.width/2
                xy[1] += web.height/2
            }
            // No getUserMedia, audio output, external peers or signalling. Audio is digital zero.
            assertTrue(script(app, """
                (() => {
                  const start=document.createElement('button');
                  start.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:9999';
                  start.textContent='ทดสอบเมื่อปิดหน้าจอ';
                  document.body.append(start);
                  const s=window.twSleep={wakes:0};
                  window.addEventListener('tw:active',()=>s.wakes++);
                  start.addEventListener('click',async()=>{
                    start.remove();
                    try {
                      const ac=s.ac=new AudioContext();
                      await ac.resume();
                      const dest=s.dest=ac.createMediaStreamDestination();
                      const src=s.src=ac.createConstantSource();
                      src.offset.value=0;
                      src.connect(dest);
                      src.start();
                      const a=s.a=new RTCPeerConnection({iceServers:[]});
                      const b=s.b=new RTCPeerConnection({iceServers:[]});
                      const pending=[];
                      a.onicecandidate=e=>{if(e.candidate) b.remoteDescription?b.addIceCandidate(e.candidate):pending.push(e.candidate)};
                      b.onicecandidate=e=>{if(e.candidate) a.remoteDescription?a.addIceCandidate(e.candidate):pending.push(e.candidate)};
                      a.addTrack(dest.stream.getAudioTracks()[0],dest.stream);
                      await a.setLocalDescription(await a.createOffer());
                      await b.setRemoteDescription(a.localDescription);
                      for (const c of pending.splice(0)) await b.addIceCandidate(c);
                      await b.setLocalDescription(await b.createAnswer());
                      await a.setRemoteDescription(b.localDescription);
                      for (const c of pending.splice(0)) await a.addIceCandidate(c);
                      s.read=async token=>{
                        const stats=await b.getStats();
                        for(const r of stats.values()) if(r.type==='inbound-rtp' && r.kind==='audio'){
                          s.packet=r.packetsReceived;
                          s.token=token;
                        }
                      };
                    } catch(e) {s.failed=e.name}
                  },{once:true});
                  return true;
                })()
            """.trimIndent()))
            until("Start target ready") { script(app,"document.elementFromPoint(innerWidth/2,innerHeight/2)?.textContent==='ทดสอบเมื่อปิดหน้าจอ'") }
            val tap=android.os.SystemClock.uptimeMillis()
            for(action in listOf(android.view.MotionEvent.ACTION_DOWN,android.view.MotionEvent.ACTION_UP)) {
                android.view.MotionEvent.obtain(tap,android.os.SystemClock.uptimeMillis(),action,xy[0].toFloat(),xy[1].toFloat(),0).also {
                    instrumentation.sendPointerSync(it)
                    it.recycle()
                }
            }
            until("Local silent peer pair connected") {
                script(app,"twSleep.b?.connectionState==='connected' && !!twSleep.read")
            }
            var sequence = 0
            fun sample(): Int {
                val token=++sequence
                fun eval(js:String): String? {
                    var value:String?=null
                    val latch=CountDownLatch(1)
                    web.post { web.evaluateJavascript(js){ value=it;latch.countDown() } }
                    return if(latch.await(2,TimeUnit.SECONDS)) value else null
                }
                if(eval("twSleep.read($token);true")!="true") return -1
                repeat(15) {
                    val n=eval("twSleep.token===$token?twSleep.packet:-1")?.toIntOrNull() ?: return -1
                    if (n>=0) return n
                    Thread.sleep(100)
                }
                return -1
            }
            Thread.sleep(2200)
            val first=sample()
            Thread.sleep(2000)
            val baseline=sample()
            report("lab=$lab emulator=$emulator initial=$first before=$baseline")
            check(first>0 && baseline>first)
            assertTrue(script(app, "twSleep.wakes=0;true"))
            val during=mutableListOf<Int>()
            try {
                command("input keyevent KEYCODE_SLEEP")
                until("Screen actually off") { !power.isInteractive && app.state!=Lifecycle.State.RESUMED }
                for (delay in listOf(2500L, 5500L, 7000L, 15000L)) {
                    Thread.sleep(delay)
                    check(!power.isInteractive)
                    val packets=sample()
                    check(!power.isInteractive)
                    during.add(packets)
                    report("screenOff=true packets=$packets")
                }
            } finally {
                command("input keyevent KEYCODE_WAKEUP")
                if (!keyguard.isDeviceSecure) command("wm dismiss-keyguard")
            }
            until("Back in the same page after wake") {
                power.isInteractive && app.state==Lifecycle.State.RESUMED && script(app,"window.twSleep?.wakes>0 && !!document.querySelector('.welcome-join')")
            }
            val awake=sample()
            Thread.sleep(2800)
            val recovered=sample()
            report("awake=$awake recovered=$recovered")
            assertTrue(script(app,"twSleep.a.close();twSleep.b.close();twSleep.src.stop();twSleep.dest.stream.getTracks().forEach(t=>t.stop());twSleep.ac.close();true"))
            assertTrue("Audio packets after wake", awake>0 && recovered>awake)
            assertTrue("Incoming packets throughout screen sleep", (listOf(baseline)+during).zipWithNext().all{(a,b)->b>a})
        }
    }
}
