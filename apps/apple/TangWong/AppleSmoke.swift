#if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
import Foundation
import WebKit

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

    static func run(_ browser: Browser) async {
        let site = browser.site
        let view = browser.webView
        check(!view.configuration.websiteDataStore.isPersistent && view.url == nil, "isolated launch")
        await view.setAllMediaPlaybackSuspended(true)
        let house = site.home.absoluteString + "h/abcde12345"
        let invite = house + "?invite=1900000000." + String(repeating: "a", count: 43)
        check(site.houseLink(" \(invite)\n")?.absoluteString == invite &&
              site.houseLink(house + "?meet=rm1") != nil && site.houseLink(house + "?table=dum-2") != nil &&
              site.houseLink(house + "?event=4") != nil && site.houseLink(house + "?event=0") == nil &&
              site.houseLink(house + "?visit=046fc325-0734-4eb4-a020-b31050b14b2f") != nil &&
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
