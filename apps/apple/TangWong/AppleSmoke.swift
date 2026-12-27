#if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
import Foundation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Read-only checks on public pages, on the internal Mac build or a debug iPhone Simulator.
/// Never accept an arbitrary URL or JavaScript from the command line.
@MainActor
enum AppleSmoke {
    static let enabled = CommandLine.arguments.contains("--smoke-test")

    static func isolate(_ config: WKWebViewConfiguration) {
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = .all
        // Block Web Audio as well as HTML media, including in embedded frames.
        let preventAudio = """
        for (const key of ['AudioContext', 'webkitAudioContext']) {
            Object.defineProperty(window, key, { value: undefined });
        }
        """
        config.userContentController.addUserScript(WKUserScript(
            source: preventAudio, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    }

    #if os(iOS)
    private static func result(_ status: String) {
        let marker = FileManager.default.temporaryDirectory.appendingPathComponent("apple-smoke")
        try? Data(status.utf8).write(to: marker, options: .atomic)
    }
    #endif

    private static func check(_ passed: Bool, _ name: String) {
        print(passed ? "PASS" : "FAIL", name)
        if !passed {
            #if os(iOS)
            result("Failed " + name)
            #endif
            exit(1)
        }
    }

    private static func rendered(_ browser: Browser, _ selector: String) async -> Bool {
        let view = browser.webView
        let ready = """
        window.isSecureContext && navigator.userAgent.includes('TangWongApple/1') &&
        typeof window.AudioContext === 'undefined' &&
        !document.querySelector('.mac-download') &&
        !!document.querySelector('\(selector)')?.getClientRects().length
        """
        for _ in 0..<200 {
            if browser.offline { return false }
            if !browser.loading, let value = try? await view.evaluateJavaScript(ready) as? Bool, value {
                return true
            }
            try? await Task.sleep(for: .milliseconds(100))
        }
        return false
    }

    private static func verify(_ view: WKWebView, _ js: String, _ name: String) async {
        for _ in 0..<100 {
            if let value = try? await view.evaluateJavaScript(js) as? Bool, value {
                check(true, name)
                return
            }
            try? await Task.sleep(for: .milliseconds(100))
        }
        #if os(iOS)
        if name != "anonymous welcome image", view.url?.host == "pr-197-tangwong.biggo-analytics-tech.workers.dev" {
            let diag = """
            (() => {
              const page = document.querySelector('main.welcome');
              const f = page?.querySelector('input[autocomplete=nickname]');
              const r = f?.getBoundingClientRect();
              const hit = r && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
              return JSON.stringify({width:innerWidth,height:innerHeight,visible:visualViewport?.height,
                offset:visualViewport?.offsetTop,scale:visualViewport?.scale,
                render:page?.clientHeight,scroll:page?.scrollTop,total:page?.scrollHeight,
                focused:document.activeElement?.tagName,field:r?.toJSON(),hit:hit?.tagName,
                isInput:hit===f,hitClass:hit?.className?.toString()?.slice(0,40)});
            })()
            """
            if let value = try? await view.evaluateJavaScript(diag) as? String {
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("tw-layout.txt")
                try? Data(value.utf8).write(to: url, options: .atomic)
            }
            await capture(view, "debug")
        }
        #endif
        check(false, name)
    }

    private static func capture(_ view: WKWebView, _ name: String) async {
        guard enabled, !view.configuration.websiteDataStore.isPersistent,
              view.url?.host == "pr-197-tangwong.biggo-analytics-tech.workers.dev",
              view.url?.path == "/" || view.url?.path == "" else { check(false, "isolated welcome only"); return }
        await verify(view, "document.fonts.status === 'loaded' && !!document.querySelector('.welcome-join') && !document.querySelector('.home') && document.querySelector('.welcome-garden')?.naturalWidth>0", "anonymous welcome image")
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        guard let picture = try? await view.takeSnapshot(configuration: config) else { check(false,"snapshot"); return }
        #if os(macOS)
        let data = picture.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0) }?.representation(using: .png, properties: [:])
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("mac-" + name + ".png")
        print("MAC_SCREEN", file.path)
        #else
        let data = picture.pngData()
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("iphone-" + name + ".png")
        #endif
        guard let data, data.count > 10000 else { check(false, "rendered snapshot"); return }
        do { try data.write(to: file, options: .atomic) } catch { check(false,"save image") }
    }

    static func run(_ browser: Browser) async {
        let site = browser.site
        let view = browser.webView
        check(!view.configuration.websiteDataStore.isPersistent && view.url == nil, "isolated launch")
        await view.setAllMediaPlaybackSuspended(true)
        let house = site.home.absoluteString + "h/abcde12345"
        let invite = house + "?invite=1900000000." + String(repeating: "a", count: 43)
        check(site.houseLink(" \(invite)\n")?.absoluteString == invite &&
              site.houseLink(house + "?task=2.14") != nil && site.houseLink(house + "?m=c0-23") != nil &&
              site.houseLink(house + "?login=linked") == nil && site.houseLink(invite + "&next=/") == nil &&
              site.houseLink("https://other.invalid/h/abcde12345") == nil, "house link validation")
        check(site.permitsCapture(mainFrame: true, scheme: "https", host: site.host,
                                  port: 443, page: site.houseLink(house)) &&
              !site.permitsCapture(mainFrame: false, scheme: "https", host: site.host,
                                   port: 443, page: site.houseLink(house)) &&
              !site.permitsCapture(mainFrame: true, scheme: "https", host: site.host,
                                   port: 443, page: site.home), "device permission boundaries")
        browser.reload()
        check(await rendered(browser, ".welcome-join"), "landing page")
        await verify(view, """
        (() => {
          const controls = [...document.querySelectorAll('main.welcome .display-choice')];
          return controls.length===3 && controls.every(wrapper => {
            const el=wrapper.querySelector('select'), icon=wrapper.querySelector('svg');
            if (!el || !icon || !el.selectedOptions[0]?.textContent || el.clientWidth<40) return false;
            const style=getComputedStyle(el);
            if (getComputedStyle(icon).display==='none') return true;
            const label=el.getBoundingClientRect().left + parseFloat(style.paddingInlineStart);
            return style.appearance==='base-select' && label-icon.getBoundingClientRect().right>=4;
          });
        })()
        """, "readable language, theme and view controls")
        await capture(view, "welcome")
        await verify(view, """
        (() => {
        const root = document.querySelector('main.welcome');
        const button = root?.querySelector('.welcome-actions button');
        const seen = el => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
          return r.width > 30 && r.height > 20 && el.contains(hit);
        };
        if (!root || !button || !innerWidth || innerHeight < 200 || Math.abs(root.clientHeight - (visualViewport?.height || innerHeight)) > 2 || root.scrollWidth > root.clientWidth + 1 || document.querySelector('#downloads') || !document.querySelector('.welcome-garden')?.naturalWidth) return false;
        button.scrollIntoView({block:'center', behavior:'instant'});
        if (!seen(button)) return false;
        window.testOriginalHeight=innerHeight;
        button.click();
        return true;
        })()
        """, "visible screen, artwork, no overflow and hit-tested start button")
        await verify(view, """
        (() => {
        const field=document.querySelector('.welcome-join input[autocomplete=nickname]');
        if (!field) return false;
        const r=field.getBoundingClientRect();
        if (!r.width || !r.height || r.top < 0 || r.bottom > innerHeight || document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==field) return false;
        field.value='TW-DRAFT';
        field.dispatchEvent(new Event('input',{bubbles:true}));

        return true;
        })()
        """, "start scrolls to an editable nickname")
        #if os(iOS)
        await verify(view, """
        (() => {
          const field=document.querySelector('.welcome-join input[autocomplete=nickname]');
          const rect=field.getBoundingClientRect();
          const target=document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2);
          return innerHeight < window.testOriginalHeight - 110 && document.activeElement===field &&
            rect.top>=0 && rect.bottom<=innerHeight && target===field && field.value==='TW-DRAFT';
        })()
        """, "entire draft field remains usable above the software keyboard")
        await capture(view, "keyboard")
        #endif
        _ = try? await view.evaluateJavaScript("document.activeElement.blur();true")
        #if os(iOS)
        await verify(view, "innerHeight >= window.testOriginalHeight - 5", "keyboard dismissed")
        #endif
        // Exercise the native resume hint on the real page, without exposing a native message handler.
        let armed = try? await view.evaluateJavaScript("""
            window.addEventListener('tw:active', () => { window.twTestActive = true }, {once:true});
            true
            """) as? Bool
        browser.recoverHouse()
        let dormant = try? await view.evaluateJavaScript("window.twTestActive !== true") as? Bool
        check(dormant == true, "no device recovery outside a house")
        browser.becameActive()
        let resumed = try? await view.evaluateJavaScript("window.twTestActive === true") as? Bool
        check(armed == true && resumed == true, "activation event")
        await verify(view, """
        document.querySelector('.welcome-join input[autocomplete=nickname]')?.value==='TW-DRAFT'
        """, "draft survives activation")
        await verify(view, """
        (() => {
        const el=document.querySelector('.welcome-join button[type=submit]');
        if (!el || el.disabled) return false;
        el.scrollIntoView({block:'center',behavior:'instant'});
        const r=el.getBoundingClientRect();
        return r.width>30 && r.height>20 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })()
        """, "continue button accepts taps")
        await capture(view, "profile")
        browser.open(site.home.appendingPathComponent("privacy"))
        check(await rendered(browser, "main.privacy h1"), "privacy page")
        browser.open(site.home.appendingPathComponent("updates"))
        view.stopLoading()
        browser.webView(view, didFailProvisionalNavigation: nil, withError: URLError(.notConnectedToInternet))
        check(browser.offline && !browser.loading, "interrupted navigation")
        browser.reload()
        check(await rendered(browser, "main.updates h1"), "retry intended page")
        browser.webViewWebContentProcessDidTerminate(view)
        check(browser.offline, "web process recovery prompt")
        browser.reload()
        check(await rendered(browser, "main.updates h1"), "reload after simulated termination")
        browser.open(site.home)
        check(await rendered(browser, ".welcome-join"), "return home")
        check(view.microphoneCaptureState == .none && view.cameraCaptureState == .none &&
              !browser.shouldConfirmLeaving, "no device capture")
        #if os(iOS)
        result("passed")
        #else
        print("TangWong Mac smoke passed")
        exit(0)
        #endif
    }
}
#endif
