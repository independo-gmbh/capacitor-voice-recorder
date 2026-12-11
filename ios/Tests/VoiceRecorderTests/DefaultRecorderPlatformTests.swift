import AVFoundation
import XCTest
@testable import VoiceRecorder

final class DefaultRecorderPlatformTests: XCTestCase {
    private let directory = AudioFixtures.uniqueTemporaryDirectoryURL()
    private let platform = DefaultRecorderPlatform()

    override func setUpWithError() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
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

    func testInspectsAnAacFile() throws {
        let url = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)

        let info = try XCTUnwrap(platform.inspectAudioFile(url))

        XCTAssertEqual(info.formatID, kAudioFormatMPEG4AAC)
        XCTAssertEqual(info.sampleRate, 44100)
        XCTAssertEqual(info.channels, 1)
    }

    func testMeasuresTheEncodedAudioDataWithoutTheContainer() throws {
        let url = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)

        let info = try XCTUnwrap(platform.inspectAudioFile(url))

        let audioDataBytes = try XCTUnwrap(info.audioDataBytes)
        XCTAssertGreaterThan(audioDataBytes, 0)
        XCTAssertLessThan(audioDataBytes, platform.fileSizeBytes(url))
        // The packets include the encoder priming, so they run slightly longer than the 1 s of audio.
        XCTAssertEqual(try XCTUnwrap(info.audioDataSeconds), 1.0, accuracy: 0.1)
    }

    func testInspectingAMissingFileReturnsNil() {
        XCTAssertNil(platform.inspectAudioFile(directory.appendingPathComponent("missing.m4a")))
    }

    func testFileSizeMatchesTheBytesOnDisk() throws {
        let url = try AudioFixtures.writeToneSegment(seconds: 1.0, in: directory)
        let expected = try Data(contentsOf: url).count

        XCTAssertEqual(platform.fileSizeBytes(url), expected)
    }
}
