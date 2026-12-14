import AuthenticationServices
import WebKit

/// This client never follows redirects or uses the system's ambient HTTP credentials.
/// The only session it sends is the initiating WKWebView's own secure cookie.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class AppleLogin: NSObject, ASWebAuthenticationPresentationContextProviding {
    private let site: Site
    private let store: WKHTTPCookieStore
    private let anchor: ASPresentationAnchor
    private let key = ProofKey()
    private var browser: ASWebAuthenticationSession?

    init(site: Site, store: WKHTTPCookieStore, anchor: ASPresentationAnchor) {
        self.site = site
        self.store = store
        self.anchor = anchor
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor }

    private func sessionCookie() async -> HTTPCookie? {
        let cookies: [HTTPCookie] = await withCheckedContinuation { continuation in
            store.getAllCookies { continuation.resume(returning: $0) }
        }
        return cookies.first(where: site.accepts)
    }

    private func post(_ endpoint: String, _ values: [String: String], cookie: HTTPCookie?)
        async throws -> ([String: String], HTTPURLResponse) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCredentialStorage = nil
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        let session = URLSession(configuration: configuration, delegate: NoRedirects(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let url = site.origin.appendingPathComponent("api").appendingPathComponent("apple").appendingPathComponent(endpoint)
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.httpBody = try JSONEncoder().encode(values)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(site.origin.absoluteString, forHTTPHeaderField: "Origin")
        if let cookie {
            request.setValue("tw_session=" + cookie.value, forHTTPHeaderField: "Cookie")
        }
        let (body, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.url == url,
              http.statusCode == 200, http.mimeType == "application/json" else {
            throw URLError(.badServerResponse)
        }
        return (try JSONDecoder().decode([String: String].self, from: body), http)
    }

    private func authorize(at url: URL) async throws -> String {
        defer { browser = nil }
        return try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: Site.callbackScheme) { url, error in
                if let url, let code = Site.callbackCode(url) {
                    continuation.resume(returning: code)
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    continuation.resume(throwing: CancellationError())
                } else {
                    continuation.resume(throwing: URLError(.userAuthenticationRequired))
                }
            }
            browser = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            if !session.start() { continuation.resume(throwing: URLError(.cannotLoadFromNetwork)) }
        }
    }

    func run(_ signIn: Site.SignIn) async throws -> URL {
        let old = await sessionCookie()
        let (start, _) = try await post("start", [
            "provider": signIn.provider, "next": signIn.next, "challenge": key.challenge
        ], cookie: old)
        guard let path = start["path"], let url = site.authorizationURL(path) else {
            throw URLError(.badServerResponse)
        }
        let code = try await authorize(at: url)
        // A sign out or a profile change while the provider was open must win.
        guard await sessionCookie()?.value == old?.value else { throw CancellationError() }
        let (finish, response) = try await post("finish", [
            "code": code, "verifier": key.verifier
        ], cookie: old)
        guard let next = finish["next"], let destination = site.destination(next),
              let header = response.value(forHTTPHeaderField: "Set-Cookie"),
              let cookie = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: site.origin)
                .first(where: site.accepts) else { throw URLError(.badServerResponse) }
        guard await sessionCookie()?.value == old?.value else { throw CancellationError() }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            store.setCookie(cookie) { continuation.resume() }
        }
        return destination
    }
}
