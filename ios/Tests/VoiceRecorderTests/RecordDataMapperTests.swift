import XCTest
@testable import VoiceRecorder

final class RecordDataMapperTests: XCTestCase {
    func testPrefersUriAndNormalizesFilePath() {
        let recordData = RecordData(recordDataBase64: "BASE64", mimeType: "audio/aac", fileExtension: "aac", msDuration: 500, uri: "/tmp/recording.aac")

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["uri"] as? String, "file:///tmp/recording.aac")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["recordDataBase64"])
    }

    func testKeepsFileScheme() {
        let recordData = RecordData(recordDataBase64: "BASE64", mimeType: "audio/aac", fileExtension: "aac", msDuration: 500, uri: "file:///tmp/recording.aac")

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["uri"] as? String, "file:///tmp/recording.aac")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["recordDataBase64"])
    }

    func testUsesBase64WhenUriMissing() {
        let recordData = RecordData(recordDataBase64: "BASE64", mimeType: "audio/aac", fileExtension: "aac", msDuration: 500, uri: nil)

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["recordDataBase64"] as? String, "BASE64")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["uri"])
    }

    func testOmitsEmptyBase64() {
        let recordData = RecordData(recordDataBase64: "", mimeType: "audio/aac", fileExtension: "aac", msDuration: 500, uri: nil)

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertNil(payload["recordDataBase64"])
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["uri"])
    }
}
