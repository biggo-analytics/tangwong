import SwiftUI
import UniformTypeIdentifiers
import WebKit
#if MAC_UPDATER
import Sparkle
#endif

@main
struct TangWongApp: App {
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
        .onChange(of: phase, initial: true) { _, next in
            browser.reminders.setAway(next != .active)
        }
        .onDisappear { browser.reminders.setAway(false) }
        .toolbar {
            ReminderButton(reminders: browser.reminders)
            Button(action: browser.reload) {
                Label("โหลดใหม่", systemImage: "arrow.clockwise")
            }
            .keyboardShortcut("r", modifiers: .command)
            .disabled(browser.signingIn)
        }
        #endif
    }
}

#if os(macOS)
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
    @State private var view = WKWebView(frame: .zero, configuration: {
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
