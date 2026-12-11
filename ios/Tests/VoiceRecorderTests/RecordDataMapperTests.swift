import XCTest
@testable import VoiceRecorder

final class RecordDataMapperTests: XCTestCase {
    private let unknown = RecordingMetadata(codecs: nil, sampleRate: nil, channels: nil, averageBitrate: nil, sizeBytes: 4)

    func testPrefersUriAndNormalizesFilePath() {
        let recordData = RecordData(
            recordDataBase64: "BASE64",
            mimeType: "audio/aac",
            fileExtension: "aac",
            msDuration: 500,
            uri: "/tmp/recording.aac",
            metadata: unknown
        )

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["uri"] as? String, "file:///tmp/recording.aac")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["recordDataBase64"])
    }

    func testKeepsFileScheme() {
        let recordData = RecordData(
            recordDataBase64: "BASE64",
            mimeType: "audio/aac",
            fileExtension: "aac",
            msDuration: 500,
            uri: "file:///tmp/recording.aac",
            metadata: unknown
        )

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["uri"] as? String, "file:///tmp/recording.aac")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["recordDataBase64"])
    }

    func testUsesBase64WhenUriMissing() {
        let recordData = RecordData(
            recordDataBase64: "BASE64",
            mimeType: "audio/aac",
            fileExtension: "aac",
            msDuration: 500,
            uri: nil,
            metadata: unknown
        )

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["recordDataBase64"] as? String, "BASE64")
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["uri"])
    }

    func testOmitsEmptyBase64() {
        let recordData = RecordData(recordDataBase64: "", mimeType: "audio/aac", fileExtension: "aac", msDuration: 500, uri: nil, metadata: unknown)

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertNil(payload["recordDataBase64"])
        XCTAssertEqual(payload["fileExtension"] as? String, "aac")
        XCTAssertNil(payload["uri"])
    }

    func testWritesMetadataFlat() {
        let metadata = RecordingMetadata(codecs: "mp4a.40.2", sampleRate: 44100, channels: 1, averageBitrate: 64000, sizeBytes: 8000)
        let recordData = RecordData(
            recordDataBase64: "BASE64",
            mimeType: "audio/mp4",
            fileExtension: "m4a",
            msDuration: 1000,
            uri: nil,
            metadata: metadata
        )

        let payload = RecordDataMapper.toDictionary(recordData)

        XCTAssertEqual(payload["codecs"] as? String, "mp4a.40.2")
        XCTAssertEqual(payload["sampleRate"] as? Int, 44100)
        XCTAssertEqual(payload["channels"] as? Int, 1)
        XCTAssertEqual(payload["averageBitrate"] as? Int, 64000)
        XCTAssertEqual(payload["sizeBytes"] as? Int, 8000)
    }

    func testKeepsUnknownMetadataAsNull() {
        let recordData = RecordData(
            recordDataBase64: "BASE64",
            mimeType: "audio/mp4",
            fileExtension: "m4a",
            msDuration: 0,
            uri: nil,
            metadata: unknown
        )

        let payload = RecordDataMapper.toDictionary(recordData)

        for key in ["codecs", "sampleRate", "channels", "averageBitrate"] {
            XCTAssertTrue(payload.keys.contains(key), key)
            XCTAssertTrue(payload[key] is NSNull, key)
        }
        XCTAssertEqual(payload["sizeBytes"] as? Int, 4)
    }
}
