import SwiftUI
import WebKit

/// One persistent first-party WebKit context. The only JavaScript→native message is the call notice (`CallBridge`, Mac).
@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    let site: Site
    let webView: WKWebView
    // A provisional failure can leave webView.url pointing at the previous document.
    private var pendingPage: URL?
    private var lastRecovery: TimeInterval?
    #if os(macOS)
    let reminders = DeviceReminders()
    private(set) var calls: CallBridge?
    #endif
    @Published var loading = true
    @Published var offline = false
    @Published var signingIn = false
    @Published var message: String?
    @Published var saveAs = false {
        didSet { if !saveAs { attachment = nil } }
    }
    var attachment: Attachment?
    var transfer: AttachmentTransfer?

    init(site: Site) {
        self.site = site
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = "TangWongApple/1 TwBuild/\(ClientFailure.platform)/\(Diagnostics.version)"
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #elseif os(macOS)
        // Keep incoming meeting sound and signalling alive when the window is minimized.
        config.preferences.inactiveSchedulingPolicy = .none
        config.mediaTypesRequiringUserActionForPlayback = [.video]
        #endif
        #if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
        if AppleSmoke.enabled { AppleSmoke.isolate(config) }
        #endif
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        #if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
        if AppleSmoke.enabled { return } // The test suspends playback before the first request.
        #endif
        #if os(macOS)
        reminders.observe(webView)
        calls = CallBridge(site: site)
        calls?.attach(to: webView)
        #endif
        #if os(macOS)
        webView.allowsBackForwardNavigationGestures = true
        #endif
        reload()
    }

    func reload() {
        let current = webView.url.flatMap { site.isPage($0) ? $0 : nil }
        open(((loading || offline) ? pendingPage : nil) ?? current ?? site.home)
    }

    func open(_ url: URL) {
        guard !signingIn else { return }
        load(url)
    }

    private func load(_ url: URL) {
        guard site.isPage(url) else { return }
        pendingPage = url
        loading = true
        offline = false
        // Revalidate the small navigation document without discarding hashed assets or session cookies.
        webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
    }

    func becameActive() {
        #if os(macOS)
        calls?.clear()
        #endif
        guard !loading, !signingIn, !offline, webView.url.map(site.isPage) == true else { return }
        // One-way hint only. The web client verifies the build and protects calls and drafts.
        webView.evaluateJavaScript("window.dispatchEvent(new Event('tw:active'))", completionHandler: nil)
    }

    func recoverHouse() {
        guard !loading, !signingIn, !offline, webView.url.map(site.isHouse) == true else { return }
        let now = ProcessInfo.processInfo.systemUptime
        if let lastRecovery, now - lastRecovery < 0.5 { return }
        lastRecovery = now
        becameActive()
    }

    var shouldConfirmLeaving: Bool {
        webView.microphoneCaptureState != .none || webView.cameraCaptureState != .none ||
            (!offline && webView.url.map(site.isHouse) == true)
    }

    private func authenticate(_ signIn: Site.SignIn) {
        guard !signingIn, let window = webView.window else { return }
        signingIn = true
        let store = webView.configuration.websiteDataStore.httpCookieStore
        Task {
            defer { signingIn = false }
            do {
                let login = AppleLogin(site: site, store: store, anchor: window)
                let destination = try await login.run(signIn)
                load(destination)
            } catch is CancellationError {
                return
            } catch {
                message = "เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง"
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.targetFrame?.isMainFrame == false {
            return Site.isPlayer(url) || url.absoluteString == "about:blank" ? .allow : .cancel
        }
        guard action.sourceFrame.isMainFrame else { return .cancel }
        if site.isPage(url) {
            if action.targetFrame != nil {
                if url.fragment == nil { pendingPage = url }
                return .allow
            }
            open(url)
            return .cancel
        }
        #if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
        if AppleSmoke.enabled { return .cancel }
        #endif
        guard action.navigationType == .linkActivated else { return .cancel }
        if let signIn = site.signIn(url) {
            authenticate(signIn)
        } else if site.isAttachment(url) {
            return .download
        } else if !site.owns(url), url.user == nil, url.password == nil,
                  url.scheme == "https" || url.scheme == "mailto" {
            // Hand explicit external clicks to the system. Never follow a redirect out of the app.
            #if os(macOS)
            NSWorkspace.shared.open(url)
            #else
            await UIApplication.shared.open(url)
            #endif
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
                 initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        #if MAC_INTERNAL || (DEBUG && os(iOS) && targetEnvironment(simulator))
        if AppleSmoke.enabled { return .deny }
        #endif
        let trusted = webView === self.webView && site.permitsCapture(
            mainFrame: frame.isMainFrame, scheme: origin.protocol, host: origin.host, port: origin.port,
            page: webView.url
        )
        return trusted ? .prompt : .deny
    }

    #if os(macOS)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        guard frame.isMainFrame, let window = webView.window,
              webView.url.map(site.isPage) == true else { return nil }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        let choice = await panel.beginSheetModal(for: window)
        return choice == .OK ? panel.urls : nil
    }
    #endif

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        guard response.isForMainFrame else { return .allow }
        guard let http = response.response as? HTTPURLResponse,
              let url = http.url, site.isPage(url), (200...299).contains(http.statusCode),
              http.mimeType == "text/html" else {
            showFailure()
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        guard transfer == nil, !saveAs else {
            download.cancel { _ in }
            return
        }
        transfer = AttachmentTransfer(browser: self)
        download.delegate = transfer
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pendingPage = nil
        loading = false
        offline = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        didFail(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        didFail(error)
    }

    private func didFail(_ error: Error) {
        let e = error as NSError
        // WebKit also reports deliberate cancellations and conversions to downloads as navigation errors.
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && e.code == 102 { return }
        Diagnostics.report(.navigation, site: site)
        showFailure()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Diagnostics.report(.renderer, site: site)
        showFailure()
    }

    private func showFailure() {
        loading = false
        offline = true
    }
}
