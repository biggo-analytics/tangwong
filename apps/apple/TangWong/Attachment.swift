import SwiftUI
import UniformTypeIdentifiers
import WebKit

struct Attachment: FileDocument {
    static let readableContentTypes = [UTType.data]
    let name: String
    let data: Data

    init(name: String, data: Data) {
        self.name = URL(fileURLWithPath: name).lastPathComponent
        self.data = data
    }

    init(configuration: ReadConfiguration) throws {
        throw CocoaError(.fileReadUnsupportedScheme)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

/// Authenticated downloads use WebKit's cookies and the system file picker. Never auto-open a received file.
@MainActor
final class AttachmentTransfer: NSObject, WKDownloadDelegate {
    private weak var browser: Browser?
    private let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    private var name = "attachment"

    init(browser: Browser) { self.browser = browser }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              let url = http.url, browser?.site.isAttachment(url) == true,
              (1...10_485_760).contains(http.expectedContentLength) else {
            failed()
            return completionHandler(nil)
        }
        name = suggestedFilename
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        defer { try? FileManager.default.removeItem(at: file) }
        guard let data = try? Data(contentsOf: file) else { return failed() }
        browser?.attachment = Attachment(name: name, data: data)
        browser?.saveAs = true
        browser?.transfer = nil
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        failed()
    }

    private func failed() {
        try? FileManager.default.removeItem(at: file)
        browser?.message = "ดาวน์โหลดไฟล์ไม่สำเร็จ กรุณาตรวจสอบสิทธิ์แล้วลองอีกครั้ง"
        browser?.transfer = nil
    }
}
