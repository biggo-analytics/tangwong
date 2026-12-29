import XCTest

final class CallBridgeTests: XCTestCase {
    private func parse(_ kind: String, who: String = "ตุ่น") -> CallNotice? {
        CallNotice.parse(["kind": kind, "who": who, "at": 1_700_000_000_000] as [String: Any])
    }

    func testEveryKindHasItsOwnWords() throws {
        XCTAssertEqual(try XCTUnwrap(parse("call")).title, "ตุ่น · โทรหาคุณ")
        XCTAssertEqual(try XCTUnwrap(parse("poke")).title, "ตุ่น · เรียกคุณ")
        XCTAssertEqual(try XCTUnwrap(parse("knock")).title, "ตุ่น · เคาะประตู")
        XCTAssertEqual(try XCTUnwrap(parse("invite")).title, "ตุ่น · ชวนคุณ")
        XCTAssertEqual(try XCTUnwrap(parse("missed")).title, "สายที่ไม่ได้รับจากตุ่น")
        XCTAssertFalse(try XCTUnwrap(parse("missed")).urgent)
        XCTAssertTrue(try XCTUnwrap(parse("call")).urgent)
        // a missed call takes the place of the ringing one
        XCTAssertEqual(try XCTUnwrap(parse("missed")).identifier, try XCTUnwrap(parse("call")).identifier)
    }

    func testOnlyAClosedShapeIsAccepted() {
        XCTAssertNil(parse("shell"))
        XCTAssertNil(parse(""))
        XCTAssertNil(parse("call", who: "   "))
        XCTAssertNil(CallNotice.parse("call"))
        XCTAssertNil(CallNotice.parse(["kind": "call", "who": "ต้น"] as [String: Any]))
        XCTAssertNil(CallNotice.parse(["kind": "call", "who": "ต้น", "at": "now"] as [String: Any]))
        XCTAssertNil(CallNotice.parse(["kind": "call", "who": 7, "at": 1] as [String: Any]))
        // an extra field is a different message
        XCTAssertNil(CallNotice.parse(["kind": "call", "who": "ต้น", "at": 1, "url": "https://example.com"] as [String: Any]))
    }

    func testTheNameIsOneShortLine() throws {
        let long = String(repeating: "ก", count: 200)
        XCTAssertEqual(try XCTUnwrap(parse("call", who: long)).who.count, CallNotice.maxName)
        XCTAssertEqual(try XCTUnwrap(parse("call", who: " ต้น\n\u{0007}ดี ")).who, "ต้นดี")
    }
}
