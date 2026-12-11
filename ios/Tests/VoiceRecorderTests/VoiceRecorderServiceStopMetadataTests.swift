import AVFoundation
import XCTest
@testable import VoiceRecorder

/// Tests for the recording metadata that `stopRecording` reports, and for format checks on the produced file.
final class VoiceRecorderServiceStopMetadataTests: XCTestCase {
    private func stop(_ service: VoiceRecorderService) -> Result<RecordData, VoiceRecorderServiceError>? {
        var outcome: Result<RecordData, VoiceRecorderServiceError>?
        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            outcome = result
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
        return outcome
    }

    func testStopRecordingReportsTheFileMetadata() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = 1000
        platform.fileSizeBytes = 8000
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: VoiceRecorderServiceFixtures.FakeRecorder(),
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil, format: .m4a),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let recordData = try XCTUnwrap(try stop(service)?.get())

        XCTAssertEqual(recordData.metadata.codecs, "mp4a.40.2")
        XCTAssertEqual(recordData.metadata.sampleRate, 44100)
        XCTAssertEqual(recordData.metadata.channels, 1)
        XCTAssertEqual(recordData.metadata.averageBitrate, 64000)
        XCTAssertEqual(recordData.metadata.sizeBytes, 8000)
    }

    func testStopRecordingReportsTheBitrateOfTheAudioDataWithoutTheContainer() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = 1000
        platform.fileSizeBytes = 64000
        platform.audioFileInfo = AudioFileInfo(formatID: kAudioFormatMPEG4AAC, sampleRate: 44100, channels: 1,
                                               audioDataBytes: 8000, audioDataSeconds: 1.0)
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: VoiceRecorderServiceFixtures.FakeRecorder(),
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil, format: .m4a),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let recordData = try XCTUnwrap(try stop(service)?.get())

        XCTAssertEqual(recordData.metadata.averageBitrate, 64000)
        XCTAssertEqual(recordData.metadata.sizeBytes, 64000)
    }

    func testStopRecordingSucceedsWhenTheFileCannotBeInspected() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.audioFileInfo = nil
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: VoiceRecorderServiceFixtures.FakeRecorder(),
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil, format: .m4a),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let recordData = try XCTUnwrap(try stop(service)?.get())

        XCTAssertEqual(recordData.recordDataBase64, "BASE64")
        XCTAssertNil(recordData.metadata.codecs)
        XCTAssertNil(recordData.metadata.sampleRate)
    }

    func testStopRecordingFailsWhenAnM4aRecordingHoldsAnotherCodec() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.audioFileInfo = AudioFileInfo(formatID: kAudioFormatOpus, sampleRate: 48000, channels: 1)
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let directory = try AudioFixtures.makeTemporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let outputFile = directory.appendingPathComponent("recording.m4a")
        recorder.outputFile = outputFile
        FileManager.default.createFile(atPath: outputFile.path, contents: Data([0]))
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil, format: .m4a),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        guard case .failure(let error)? = stop(service) else {
            return XCTFail("Expected a failure")
        }
        XCTAssertEqual(error.code, ErrorCodes.failedToFetchRecording)
        XCTAssertEqual(service.getCurrentStatus(), .NONE)
        XCTAssertFalse(FileManager.default.fileExists(atPath: outputFile.path))
    }

    func testStopRecordingFailsWhenTheRecorderHasNoOutputFile() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.outputFile = nil
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        guard case .failure(let error)? = stop(service) else {
            return XCTFail("Expected a failure")
        }
        XCTAssertEqual(error.code, ErrorCodes.failedToFetchRecording)
        XCTAssertEqual(service.getCurrentStatus(), .NONE)
    }

    func testStopRecordingReportsNoBitrateForAZeroDuration() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = 0
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: VoiceRecorderServiceFixtures.FakeRecorder(),
            permissionGranted: true
        )
        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let recordData = try XCTUnwrap(try stop(service)?.get())

        XCTAssertNil(recordData.metadata.averageBitrate)
    }
}
