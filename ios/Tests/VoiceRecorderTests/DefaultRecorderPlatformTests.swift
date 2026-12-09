import XCTest
@testable import VoiceRecorder

final class DefaultRecorderPlatformTests: XCTestCase {
    private var directory: URL!
    private let platform = DefaultRecorderPlatform()

    override func setUpWithError() throws {
        directory = try AudioFixtures.makeTemporaryDirectory()
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
    }

    func testDurationOfOneSecondFile() throws {
        let url = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)

        XCTAssertEqual(Double(platform.getDurationMs(url)), 1000, accuracy: 100)
    }

    func testDurationOfNilURLIsMinusOne() {
        XCTAssertEqual(platform.getDurationMs(nil), -1)
    }

    func testDurationOfMissingFileIsMinusOne() {
        let missing = directory.appendingPathComponent("missing.m4a")

        XCTAssertEqual(platform.getDurationMs(missing), -1)
    }
}
