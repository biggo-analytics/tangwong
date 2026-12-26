import SwiftUI
import UniformTypeIdentifiers
import WebKit
#if MAC_UPDATER
import Sparkle
#endif

// Command Line Tools include the State property wrapper but may omit SwiftUI's macro plugin.
private typealias ViewState<Value> = SwiftUI.State<Value>

@main
struct TangWongApp: App {
    #if os(macOS)
    @NSApplicationDelegateAdaptor(MacLifetime.self) private var lifetime
    #endif
    #if MAC_UPDATER
    private let updates = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
    #endif

    var body: some Scene {
        #if os(macOS)
        Window("ตั้งวง", id: "tangwong") {
            content.frame(minWidth: 520, minHeight: 400)
        }
        .defaultSize(width: 1216, height: 780)
        #if MAC_UPDATER
        .commands {
            CommandGroup(after: .appInfo) {
                Button("ตรวจหารายการอัปเดต…") { updates.checkForUpdates(nil) }
            }
        }
        #endif
        #else
        WindowGroup { content }
        #endif
    }

    @ViewBuilder private var content: some View {
        #if DEBUG
        if CommandLine.arguments.contains("--probe-webkit") {
            LocalProbe()
        } else {
            app
        }
        #else
        app
        #endif
    }

    @ViewBuilder private var app: some View {
        if let host = Bundle.main.object(forInfoDictionaryKey: "TangWongHost") as? String,
           let site = Site(host: host) {
            MainView(site: site)
        } else {
            Text("ตรวจสอบค่า TANGWONG_HOST ใน Xcode")
        }
    }
}

private struct MainView: View {
    @Environment(\.scenePhase) private var phase
    @StateObject private var browser: Browser

    init(site: Site) {
        _browser = StateObject(wrappedValue: Browser(site: site))
    }

    var body: some View {
        ZStack {
            WebSurface(view: browser.webView)
                .allowsHitTesting(!browser.signingIn && !browser.offline)
                .accessibilityHidden(browser.offline || browser.signingIn)
            if browser.offline {
                VStack(spacing: 16) {
                    Image(systemName: "wifi.exclamationmark")
                        .font(.largeTitle).accessibilityHidden(true)
                    Text("เปิดตั้งวงไม่ได้").font(.title2.bold())
                    Text("ตรวจสอบการเชื่อมต่อ แล้วลองอีกครั้ง")
                    Button("ลองอีกครั้ง", action: browser.reload)
                        .buttonStyle(.borderedProminent).controlSize(.large)
                }
                .multilineTextAlignment(.center)
                .padding().frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(.background)
            } else if browser.loading || browser.signingIn {
                ProgressView(browser.signingIn ? "กำลังเข้าสู่ระบบ" : "กำลังเปิดตั้งวง")
                    .padding().background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
            }
            #if os(iOS)
            if phase == .background {
                // Keep conversations out of the iPhone app-switcher snapshot.
                Text("ตั้งวง").font(.largeTitle.bold())
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(.background).ignoresSafeArea()
            }
            #endif
        }
        .alert("ตั้งวง", isPresented: Binding(
            get: { browser.message != nil },
            set: { if !$0 { browser.message = nil } }
        )) {
            Button("ตกลง", role: .cancel) {}
        } message: {
            Text(browser.message ?? "")
        }
        .fileExporter(isPresented: $browser.saveAs, document: browser.attachment,
                      contentType: .data, defaultFilename: browser.attachment?.name) { result in
            if case .failure = result { browser.message = "บันทึกไฟล์ไม่สำเร็จ" }
        }
        #if os(macOS)
        #if MAC_INTERNAL
        .task {
            if MacSmoke.enabled { await MacSmoke.run(browser) }
        }
        #endif
        .onChange(of: phase, initial: true) { _, next in
            browser.reminders.setAway(next != .active)
        }
        .onDisappear { browser.reminders.setAway(false) }
        .toolbar {
            MacNavigation(browser: browser)
            ReminderButton(reminders: browser.reminders)
        }
        #endif
    }
}

#if os(macOS)
private final class MacLifetime: NSObject, NSApplicationDelegate {
    // Minimizing keeps the meeting alive. Closing the single window ends it, including capture.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

private struct MacNavigation: View {
    @ObservedObject var browser: Browser
    @ViewState private var showingLink = false
    @ViewState private var pending: URL?
    @ViewState private var confirming = false

    private func request(_ url: URL?) {
        pending = url
        if browser.shouldConfirmLeaving {
            confirming = true
        } else {
            proceed()
        }
    }

    private func proceed() {
        if let pending { browser.open(pending) } else { browser.reload() }
        pending = nil
    }

    var body: some View {
        ControlGroup {
            Button { request(browser.site.home) } label: {
                Label("หน้าหลัก", systemImage: "house")
            }
            .help("กลับหน้าหลัก")
            .keyboardShortcut("h", modifiers: [.command, .shift])
            Button { pending = nil; showingLink = true } label: {
                Label("เปิดลิงก์บ้าน", systemImage: "link")
            }
            .help("เปิดลิงก์บ้าน ข้อความ หรืองาน (⌘L)")
            .keyboardShortcut("l", modifiers: .command)
            Button { request(nil) } label: {
                Label("โหลดใหม่", systemImage: "arrow.clockwise")
            }
            .help("โหลดใหม่ (⌘R)")
            .keyboardShortcut("r", modifiers: .command)
        }
        .disabled(browser.signingIn || browser.saveAs)
        .sheet(isPresented: $showingLink, onDismiss: {
            if let pending { request(pending) }
        }) {
            HouseLinkSheet(site: browser.site) { url in
                pending = url
                showingLink = false
            }
        }
        .alert(pending == nil ? "โหลดหน้านี้ใหม่ไหม" : "ออกจากบ้านนี้ไหม", isPresented: $confirming) {
            Button("ยกเลิก", role: .cancel) { pending = nil }
            Button(pending == nil ? "โหลดใหม่" : "ออกจากบ้าน", role: .destructive, action: proceed)
        } message: {
            Text("การสนทนาและการแชร์หน้าจอที่กำลังใช้อยู่จะหยุดลง")
        }
    }
}

private struct HouseLinkSheet: View {
    let site: Site
    let open: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @ViewState private var text = ""
    @FocusState private var editing: Bool

    var body: some View {
        let link = site.houseLink(text)
        VStack(alignment: .leading, spacing: 14) {
            Label("เปิดลิงก์บ้าน", systemImage: "link").font(.title2.bold())
            Text("วางลิงก์ชวน ลิงก์ข้อความ หรือลิงก์งานจากตั้งวง")
            TextField("https://\(site.host)/h/…", text: $text)
                .accessibilityLabel("ลิงก์บ้าน")
                .textFieldStyle(.roundedBorder).controlSize(.large)
                .autocorrectionDisabled().focused($editing)
            if !text.isEmpty && link == nil {
                Text("ตรวจว่าคัดลอกลิงก์มาครบและมาจาก \(site.host)").foregroundStyle(.red)
            }
            HStack {
                Spacer()
                Button("ยกเลิก") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("เปิดลิงก์") { if let link { open(link) } }
                    .keyboardShortcut(.defaultAction).disabled(link == nil)
            }
        }
        .frame(width: 398, alignment: .leading).padding(24)
        .onAppear { editing = true }
    }
}

private struct WebSurface: NSViewRepresentable {
    let view: WKWebView
    func makeNSView(context: Context) -> WKWebView { view }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#else
private struct WebSurface: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif

#if DEBUG
/// Runs in a distinct, nonpersistent store with no session cookies or native delegates.
private struct LocalProbe: View {
    @ViewState private var view = WKWebView(frame: .zero, configuration: {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        return config
    }())

    var body: some View {
        WebSurface(view: view).onAppear {
            if let url = Bundle.main.url(forResource: "LocalProbe", withExtension: "html") {
                view.loadFileURL(url, allowingReadAccessTo: url)
            }
        }
    }
}
#endif
