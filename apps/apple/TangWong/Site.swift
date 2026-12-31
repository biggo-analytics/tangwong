import CryptoKit
import Foundation

/// The installation chooses the host at build time. Neither links nor JavaScript can change it.
struct Site {
    let origin: URL
    let home: URL
    let host: String
    static let callbackScheme = "dev.biggo-analytics.tangwong"

    init?(host: String) {
        let labels = host.components(separatedBy: ".")
        guard labels.count > 1, host.utf8.count <= 253,
              labels.allSatisfy({ $0.matches(#"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"#) }),
              let url = URL(string: "https://" + host),
              let start = URL(string: "https://" + host + "/") else { return nil }
        self.host = host
        origin = url
        home = start
    }

    func owns(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == host && (url.port ?? 443) == 443 &&
            url.user == nil && url.password == nil
    }

    private func route(_ url: URL) -> String {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedPath ?? ""
    }

    func isPage(_ url: URL) -> Bool {
        owns(url) && route(url).matches(#"/(?:(?:privacy|pricing|updates)/?|h/[a-z0-9]{10}/?)?"#)
    }

    func isHouse(_ url: URL) -> Bool {
        owns(url) && route(url).matches(#"/h/[a-z0-9]{10}/?"#)
    }

    /// Allow a single destination on a pasted house link. The server checks membership or guest approval.
    func houseLink(_ text: String) -> URL? {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard value.utf8.count <= 256, let url = URL(string: value), isHouse(url),
              url.fragment == nil, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return nil }
        guard let query = parts.percentEncodedQuery else { return url }
        if query.matches(#"invite=[0-9]{9,11}\.[A-Za-z0-9_-]{43}"#) ||
            query.matches(#"task=[0-9]{1,12}\.[0-9]{1,12}"#) ||
            query.matches(#"meet=(?:meet|rm[1-9][0-9]{0,14})"#) ||
            query.matches(#"table=[a-z]{2,8}-[1-9][0-9]{0,3}"#) ||
            query.matches(#"event=[1-9][0-9]{0,15}"#) ||
            query.matches(#"visit=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"#) ||
            query.matches(#"m=(?:c[0-9]{1,9}|d[A-Za-z0-9_]{1,64}-[A-Za-z0-9_]{1,64})-[0-9]{1,12}"#) {
            return url
        }
        return nil
    }

    func permitsCapture(mainFrame: Bool, scheme: String, host: String, port: Int, page: URL?) -> Bool {
        guard mainFrame, scheme == "https", host == self.host, port == 0 || port == 443,
              let page else { return false }
        return isHouse(page)
    }

    func isAttachment(_ url: URL) -> Bool {
        owns(url) && route(url).matches(#"/api/houses/[a-z0-9]{10}/files/f[A-Za-z0-9]{15}"#)
    }

    static func isPlayer(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "www.youtube-nocookie.com" &&
            url.user == nil && url.password == nil && (url.port ?? 443) == 443
    }

    /// Resolve only the two routes understood by the login flow. Never load an arbitrary server URL.
    func destination(_ next: String) -> URL? {
        guard next.utf8.count <= 256, next.matches(#"/(?:h/[a-z0-9]{10}/?)?(?:\?[^#\\\p{Cc}]*)?"#),
              let url = URL(string: origin.absoluteString + next), isPage(url) else { return nil }
        return url
    }

    struct SignIn: Equatable {
        let provider: String
        let next: String
    }

    func signIn(_ url: URL) -> SignIn? {
        guard owns(url), route(url).matches(#"/api/auth/(line|google|facebook|discord|microsoft|github)/start"#),
              let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              query.count == 1, query[0].name == "next", let next = query[0].value,
              next.utf8.count <= 200, destination(next) != nil else { return nil }
        return SignIn(provider: url.pathComponents[3], next: next)
    }

    func authorizationURL(_ path: String) -> URL? {
        guard path.matches(#"/api/apple/authorize\?ticket=[A-Za-z0-9_-]{43}"#) else { return nil }
        return URL(string: origin.absoluteString + path)
    }

    // Receive only an opaque one-time code. A callback cannot supply an origin, cookie or navigation path.
    static func callbackCode(_ url: URL) -> String? {
        let prefix = callbackScheme + "://auth?code="
        guard url.absoluteString.hasPrefix(prefix) else { return nil }
        let token = String(url.absoluteString.dropFirst(prefix.count))
        return token.matches(#"[A-Za-z0-9_-]{43}"#) ? token : nil
    }

    func accepts(_ cookie: HTTPCookie) -> Bool {
        cookie.name == "tw_session" && cookie.isSecure && cookie.isHTTPOnly &&
            cookie.domain == host && cookie.path == "/" &&
            cookie.value.matches(#"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}"#)
    }
}

struct ProofKey {
    let verifier: String
    var challenge: String { Self.encode(SHA256.hash(data: Data(verifier.utf8))) }

    init() {
        let random = SymmetricKey(size: .bits256)
        verifier = random.withUnsafeBytes { Self.encode($0) }
    }

    private static func encode<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 {
        Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

private extension String {
    func matches(_ pattern: String) -> Bool {
        range(of: #"\A(?:"# + pattern + #")\z"#, options: .regularExpression) != nil
    }
}

/// No navigation URL, NSError text, cookies or credentials belong in diagnostics.
enum ClientFailure: String {
    case navigation = "navigation_failed"
    case renderer = "renderer_stopped"
    case updater = "updater_start_failed"

    #if os(macOS)
    static let platform = "macos"
    #else
    static let platform = "ios"
    #endif

    func request(site: Site, version: String, build: String) throws -> URLRequest {
        var request = URLRequest(url: site.origin.appendingPathComponent("api/client-errors"), timeoutInterval: 4)
        request.httpMethod = "POST"
        request.httpShouldHandleCookies = false
        request.setValue(site.origin.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode([
            "platform": Self.platform, "app_version": version, "build": build,
            "source": self == .updater ? "sparkle" : "webview", "code": rawValue
        ])
        return request
    }
}
