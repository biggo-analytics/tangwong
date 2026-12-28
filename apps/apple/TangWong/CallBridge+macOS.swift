#if os(macOS)
import AppKit
import UserNotifications
import WebKit

/// The one message the page may send the app: someone is calling or asking for you (the web client sends it only inside
/// the app). It is accepted from the main frame of our own house pages and nowhere else; the text is built here, from
/// a closed set of kinds, so the page cannot put its own words, links or sounds on the lock screen.
@MainActor
final class CallBridge: NSObject, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
    static let name = "tangwongCall"
    private let site: Site
    private let center = UNUserNotificationCenter.current()
    private weak var view: WKWebView?
    private var lastShown: TimeInterval = 0

    init(site: Site) {
        self.site = site
        super.init()
        center.delegate = self
    }

    func attach(to view: WKWebView) {
        self.view = view
        view.configuration.userContentController.add(WeakHandler(self), name: Self.name)
    }

    /// Only our own house page, in its main frame, may ask. Others are ignored without a word.
    func trusts(mainFrame: Bool, scheme: String, host: String, port: Int, page: URL?) -> Bool {
        site.permitsCapture(mainFrame: mainFrame, scheme: scheme, host: host, port: port, page: page)
    }

    nonisolated func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        let facts = (message.frameInfo.isMainFrame, origin.protocol, origin.host, origin.port)
        let body = message.body
        Task { @MainActor in
            guard self.trusts(mainFrame: facts.0, scheme: facts.1, host: facts.2, port: facts.3, page: self.view?.url),
                  let notice = CallNotice.parse(body) else { return }
            await self.show(notice)
        }
    }

    private func show(_ notice: CallNotice) async {
        // Looking at the app already: the page shows the call itself.
        guard !NSApp.isActive || view?.window?.isMiniaturized == true else { return }
        // A page that repeats itself cannot flood the screen.
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastShown >= 1 else { return }
        lastShown = now
        if await center.notificationSettings().authorizationStatus == .notDetermined {
            _ = try? await center.requestAuthorization(options: [.alert, .sound])
        }
        let content = UNMutableNotificationContent()
        content.title = notice.title
        content.body = notice.body
        if notice.urgent { content.sound = .default }
        content.interruptionLevel = notice.urgent ? .timeSensitive : .active
        try? await center.add(UNNotificationRequest(identifier: notice.identifier, content: content, trigger: nil))
        NSApp.requestUserAttention(notice.urgent ? .criticalRequest : .informationalRequest)
    }

    /// Back in the app: the notices are answered, so they leave the notification centre.
    func clear() {
        Task {
            let ids = await center.deliveredNotifications().map(\.request.identifier).filter { $0.hasPrefix("call:") }
            center.removeDeliveredNotifications(withIdentifiers: ids)
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler done: @escaping () -> Void) {
        Task { @MainActor in
            NSApp.activate(ignoringOtherApps: true)
            if let window = self.view?.window {
                if window.isMiniaturized { window.deminiaturize(nil) }
                window.makeKeyAndOrderFront(nil)
            }
            done()
        }
    }
}

/// A script message handler is held strongly by the web view, so it must not hold the bridge back.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: CallBridge?
    init(_ target: CallBridge) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}
#endif
