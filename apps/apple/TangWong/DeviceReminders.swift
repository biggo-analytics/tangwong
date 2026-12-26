#if os(macOS)
import SwiftUI
import UserNotifications
import WebKit

/// Device state comes from WebKit. The hosted page cannot supply lock-screen text or request permission.
@MainActor
final class DeviceReminders: ObservableObject {
    private static let preference = "backgroundCaptureReminders"
    private let center = UNUserNotificationCenter.current()
    private let identifier = "background-capture"
    private var observations: [NSKeyValueObservation] = []
    private weak var view: WKWebView?
    private var away = false
    private var timer: Task<Void, Never>?
    @Published private(set) var enabled = UserDefaults.standard.bool(forKey: preference)
    @Published private(set) var asking = false
    @Published var denied = false

    func observe(_ view: WKWebView) {
        self.view = view
        observations = [view.observe(\.microphoneCaptureState, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.refresh() }
        }, view.observe(\.cameraCaptureState, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.refresh() }
        }]
        clear()
    }

    func toggle() async {
        guard !asking else { return }
        asking = true
        defer { asking = false }
        if enabled {
            enabled = false
        } else {
            enabled = (try? await center.requestAuthorization(options: [.alert])) == true
            denied = !enabled
        }
        UserDefaults.standard.set(enabled, forKey: Self.preference)
        refresh()
    }

    func setAway(_ away: Bool) {
        self.away = away
        refresh()
    }

    private var shouldRemind: Bool {
        guard enabled, away, let view else { return false }
        return view.microphoneCaptureState != .none || view.cameraCaptureState != .none
    }

    private func clear() {
        timer?.cancel()
        timer = nil
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
    }

    private func refresh() {
        guard shouldRemind else { clear(); return }
        guard timer == nil else { return }
        timer = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(180)) } catch { return }
            guard let self, self.shouldRemind else { return }
            let content = UNMutableNotificationContent()
            content.title = "ตั้งวง"
            content.body = "ไมค์หรือกล้องยังทำงานอยู่ กลับไปตรวจสอบอุปกรณ์ในตั้งวง"
            try? await self.center.add(UNNotificationRequest(identifier: self.identifier, content: content, trigger: nil))
            if Task.isCancelled || !self.shouldRemind {
                self.center.removeDeliveredNotifications(withIdentifiers: [self.identifier])
            }
        }
    }
}

struct ReminderButton: View {
    @ObservedObject var reminders: DeviceReminders

    var body: some View {
        Button { Task { await reminders.toggle() } } label: {
            Label(reminders.enabled ? "ปิดการเตือนอุปกรณ์" : "เปิดการเตือนอุปกรณ์",
                  systemImage: reminders.enabled ? "bell.fill" : "bell.slash")
        }
        .disabled(reminders.asking)
        .help("เตือนเมื่อไปใช้แอปอื่นครบ 3 นาที แล้วไมค์หรือกล้องยังทำงานอยู่")
        .alert("เปิดการแจ้งเตือนไม่ได้", isPresented: $reminders.denied) {
            Button("ตกลง") {}
        } message: {
            Text("อนุญาตให้ตั้งวงส่งการแจ้งเตือนในการตั้งค่าระบบ แล้วลองอีกครั้ง")
        }
    }
}
#endif
