import Foundation

/// What the web page tells the app when someone calls or asks for the person. Anything else is dropped.
struct CallNotice: Equatable {
    enum Kind: String { case call, poke, knock, invite, missed }

    let kind: Kind
    /// The sender's display name, trimmed to a short single line.
    let who: String

    static let maxName = 40

    /// Only a dictionary with a known `kind`, a non-empty `who` and a number `at`. The page's time is checked for
    /// type only; the app never shows or trusts it.
    static func parse(_ body: Any) -> CallNotice? {
        guard let dict = body as? [String: Any], dict.count <= 3,
              let raw = dict["kind"] as? String, let kind = Kind(rawValue: raw),
              dict["at"] is NSNumber, let name = dict["who"] as? String else { return nil }
        let line = name.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }
        let who = String(String.UnicodeScalarView(line)).trimmingCharacters(in: .whitespaces)
        guard !who.isEmpty else { return nil }
        return CallNotice(kind: kind, who: String(who.prefix(maxName)))
    }

    var title: String {
        switch kind {
        case .call: return "\(who) · โทรหาคุณ"
        case .poke: return "\(who) · เรียกคุณ"
        case .knock: return "\(who) · เคาะประตู"
        case .invite: return "\(who) · ชวนคุณ"
        case .missed: return "สายที่ไม่ได้รับจาก \(who)"
        }
    }

    var body: String {
        switch kind {
        case .call: return "ชวนคุยส่วนตัว แตะเพื่อรับสาย"
        case .poke: return "อยากให้ไปคุยด้วย"
        case .knock: return "รออยู่หน้าห้อง รอคุณเปิดให้"
        case .invite: return "มีคำชวนใหม่ในตั้งวง"
        case .missed: return "แตะเพื่อกลับไปที่ตั้งวง"
        }
    }

    /// A call that rings keeps bouncing the Dock icon until the app is used; a missed call bounces once.
    var urgent: Bool { kind != .missed }

    /// A missed call replaces the ringing notice of the same person.
    var identifier: String { "call:" + who }
}
