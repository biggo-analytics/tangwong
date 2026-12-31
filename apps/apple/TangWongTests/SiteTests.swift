import CryptoKit
import Foundation
import XCTest

final class SiteTests: XCTestCase {
    private let host = "stage.example.com"
    private let site = Site(host: "stage.example.com")!
    private let token = String(repeating: "a", count: 43)

    func testDiagnosticsContainOnlyTheBuildAndFailureCategory() throws {
        let request = try ClientFailure.updater.request(site: site, version: "0.4.1", build: "5")
        XCTAssertEqual(request.url?.absoluteString, "https://stage.example.com/api/client-errors")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertFalse(request.httpShouldHandleCookies)
        XCTAssertNil(request.value(forHTTPHeaderField: "Cookie"))
        XCTAssertEqual(request.value(forHTTPHeaderField: "Origin"), site.origin.absoluteString)
        let fields = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(request.httpBody))
        XCTAssertEqual(fields, ["platform": "macos", "app_version": "0.4.1", "build": "5",
                                "source": "sparkle", "code": "updater_start_failed"])
    }

    func testOnlyPlainHostsAreBuildSettings() {
        for value in ["", "localhost", ".example", "host.", "-bad.example", "example.com:80",
                      "https://example.com", "a.b@example.com", "a.b/path", "a.b?q", "a.b\n"] {
            XCTAssertNil(Site(host: value), value)
        }
        XCTAssertEqual(site.origin.absoluteString, "https://stage.example.com")
    }

    func testNavigationStaysAtOurExactOrigin() throws {
        XCTAssertTrue(site.isPage(site.home))
        XCTAssertTrue(site.isPage(try XCTUnwrap(URL(string: "https://stage.example.com/privacy"))))
        for raw in ["http://stage.example.com/", "https://stage.example.com:8443/",
                    "https://stage.example.com.fake.com/", "https://user@stage.example.com/",
                    "https://stage.example.com/api/me", "https://stage.example.com/%2fexample.com",
                    "https://www.youtube-nocookie.com/embed/x", "file:///privacy"] {
            XCTAssertFalse(site.isPage(try XCTUnwrap(URL(string: raw))), raw)
        }
        XCTAssertTrue(Site.isPlayer(try XCTUnwrap(URL(string: "https://www.youtube-nocookie.com/embed/test"))))
        XCTAssertFalse(Site.isPlayer(try XCTUnwrap(URL(string: "https://www.youtube-nocookie.com.example/"))))
    }

    func testPastedLinksKeepOnlyHouseDestinations() {
        let house = "https://" + host + "/h/abcde12345"
        for suffix in ["", "/", "?invite=1900000000." + token, "?task=12.345",
                       "?meet=meet", "?meet=rm12", "?table=dum-2", "?event=4", "?visit=046fc325-0734-4eb4-a020-b31050b14b2f",
                       "?m=c0-123", "?m=duser_1-user_2-45"] {
            XCTAssertEqual(site.houseLink("  " + house + suffix + "\n")?.absoluteString, house + suffix)
        }
        for link in ["/h/abcde12345", "https://other.example.com/h/abcde12345",
                     "http://" + host + "/h/abcde12345", "https://" + host + "/privacy",
                     house + "#fragment", house + "?login=linked", house + "?invite=bad",
                     house + "?task=1.1&task=2.2", house + "?m=c1-2&invite=1." + token,
                     house + "?meet=rm00", house + "?table=dum-2&login=1", house + "?event=0", house + "?visit=invalid",
                     house + "?task=01.5%0A", house + "/../admin"] {
            XCTAssertNil(site.houseLink(link), link)
        }
    }

    func testCaptureOnlyInFirstPartyHouse() {
        let house = URL(string: "https://stage.example.com/h/abcd123456?invite=abc")
        func allowed(_ frame: Bool = true, _ scheme: String = "https", _ source: String = "stage.example.com",
                     _ port: Int = 443, _ page: URL? = nil) -> Bool {
            site.permitsCapture(mainFrame: frame, scheme: scheme, host: source, port: port, page: page ?? house)
        }
        XCTAssertTrue(allowed())
        XCTAssertTrue(allowed(true, "https", host, 0))
        XCTAssertFalse(allowed(false))
        XCTAssertFalse(allowed(true, "http"))
        XCTAssertFalse(allowed(true, "https", "other.example.com"))
        XCTAssertFalse(allowed(true, "https", host, 8443))
        XCTAssertFalse(allowed(true, "https", host, 443, site.home))
        for path in ["pricing", "updates", "privacy"] {
            let page = site.home.appendingPathComponent(path)
            XCTAssertTrue(site.isPage(page))
            XCTAssertFalse(allowed(true, "https", host, 443, page))
        }
    }

    func testAttachmentsDoNotBecomePages() throws {
        let path = "/api/houses/abcde12345/files/f1234567890ABCDE?dl=1"
        let url = try XCTUnwrap(URL(string: "https://" + host + path))
        XCTAssertTrue(site.isAttachment(url))
        XCTAssertFalse(site.isPage(url))
        XCTAssertFalse(site.isAttachment(try XCTUnwrap(URL(string: "https://other.example.com" + path))))
        XCTAssertFalse(site.isAttachment(try XCTUnwrap(URL(string: "https://" + host + String(path.dropLast(6))))))
    }

    func testHandoffKeepsTheInviteAndRejectsForeignOrAmbiguousPaths() throws {
        let base = "https://" + host + "/api/auth/"
        let login = try XCTUnwrap(URL(string: base + "google/start?next=%2Fh%2Fabcde12345%3Finvite%3Dabc"))
        XCTAssertEqual(site.signIn(login), Site.SignIn(provider: "google", next: "/h/abcde12345?invite=abc"))
        for rest in ["unknown/start?next=/", "google/start?next=/&next=/", "google/start?next=//other.com"] {
            XCTAssertNil(site.signIn(try XCTUnwrap(URL(string: base + rest))))
        }
        XCTAssertNotNil(site.destination("/h/abcde12345?invite=abc&login=existing"))
        XCTAssertNotNil(site.destination("/?login=linked"))
        for path in ["", "//other.example/", "/\\bad", "/h/abcde12345/../", "/api/admin", "/?q=#host", "/\n"] {
            XCTAssertNil(site.destination(path), path)
        }
    }

    func testAuthorizationTicketAndCallbackAreBoundToExactRoutes() throws {
        let path = "/api/apple/authorize?ticket=" + token
        XCTAssertEqual(site.authorizationURL(path)?.absoluteString, "https://" + host + path)
        XCTAssertNil(site.authorizationURL("https://another.test" + path))
        XCTAssertNil(site.authorizationURL(path + "&extra=1"))
        let callback = "dev.biggo-analytics.tangwong://auth?code=" + token
        XCTAssertEqual(Site.callbackCode(try XCTUnwrap(URL(string: callback))), token)
        for raw in [callback + "a", callback + "#extra", callback + "&code=" + token,
                    "dev.biggo-analytics.tangwong://unknown?code=" + token,
                    "dev.biggo-analytics.tangwong://auth?error=failed", "https://auth?code=" + token] {
            XCTAssertNil(Site.callbackCode(try XCTUnwrap(URL(string: raw))), raw)
        }
    }

    func testOnlySecureHTTPOnlyFirstPartySessionCookiesAreAccepted() throws {
        let value = "tw_session=test." + token + "; Path=/; Max-Age=3600"
        func parse(_ raw: String) throws -> HTTPCookie {
            try XCTUnwrap(HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": raw], for: site.origin).first)
        }
        let session = try parse(value + "; HttpOnly; SameSite=Lax; Secure")
        XCTAssertTrue(site.accepts(session))
        XCTAssertFalse(Site(host: "other.example.com")!.accepts(session))
        XCTAssertFalse(site.accepts(try parse(value + "; HttpOnly")))
        XCTAssertFalse(site.accepts(try parse(value + "; Secure")))
        XCTAssertFalse(site.accepts(try parse("unrelated=abc; Path=/; Secure; HttpOnly")))
    }

    func testProofKeyIsRandomAndUsesS256() {
        let key = ProofKey()
        XCTAssertNotEqual(key.verifier, ProofKey().verifier)
        XCTAssertEqual(key.verifier.utf8.count, 43)
        XCTAssertEqual(key.challenge.utf8.count, 43)
        let base64 = key.challenge.replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/") + "="
        XCTAssertEqual(Data(base64Encoded: base64), Data(SHA256.hash(data: Data(key.verifier.utf8))))
    }
}
