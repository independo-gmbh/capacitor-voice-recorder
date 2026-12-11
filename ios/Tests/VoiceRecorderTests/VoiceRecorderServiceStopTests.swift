import AVFoundation
import XCTest
@testable import VoiceRecorder

final class VoiceRecorderServiceStopTests: XCTestCase {
    func testStopRecordingFailsWhenNotStarted() {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .failure(let error):
                XCTAssertEqual(error.code, ErrorCodes.recordingHasNotStarted)
            case .success:
                XCTFail("Expected stopRecording to fail when not started")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingFailsWhenMergeFails() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.stopSuccess = false
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .failure(let error):
                XCTAssertEqual(error.code, ErrorCodes.failedToMergeRecording)
            case .success:
                XCTFail("Expected stopRecording to fail when merge fails")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingReturnsBase64Payload() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.base64Payload = "BASE64"
        platform.durationMs = 1500
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.outputFile = URL(fileURLWithPath: "/tmp/recording.m4a")
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .success(let recordData):
                XCTAssertEqual(recordData.recordDataBase64, "BASE64")
                XCTAssertEqual(recordData.mimeType, "audio/mp4")
                XCTAssertEqual(recordData.fileExtension, "m4a")
                XCTAssertEqual(recordData.msDuration, 1500)
                XCTAssertNil(recordData.uri)
                XCTAssertTrue(platform.readFileCalled)
            case .failure(let error):
                XCTFail("Unexpected error: \(error)")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingReturnsUriPayloadWhenDirectorySet() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = 2000
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.outputFile = URL(fileURLWithPath: "/tmp/recording.m4a")
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: "CACHE", subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .success(let recordData):
                XCTAssertNil(recordData.recordDataBase64)
                XCTAssertEqual(recordData.uri, "/tmp/recording.m4a")
                XCTAssertEqual(recordData.mimeType, "audio/mp4")
                XCTAssertEqual(recordData.fileExtension, "m4a")
                XCTAssertEqual(recordData.msDuration, 2000)
                XCTAssertFalse(platform.readFileCalled)
            case .failure(let error):
                XCTFail("Unexpected error: \(error)")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingMapsM4aToAudioMp4() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.base64Payload = "BASE64"
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        recorder.outputFile = URL(fileURLWithPath: "/tmp/recording.m4a")
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .success(let recordData):
                XCTAssertEqual(recordData.mimeType, "audio/mp4")
                XCTAssertEqual(recordData.fileExtension, "m4a")
            case .failure(let error):
                XCTFail("Unexpected error: \(error)")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingFailsWhenPayloadEmpty() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.base64Payload = nil
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .failure(let error):
                XCTAssertEqual(error.code, ErrorCodes.emptyRecording)
            case .success:
                XCTFail("Expected stopRecording to fail for empty payload")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingFailsWhenBase64IsEmptyString() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.base64Payload = ""
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .failure(let error):
                XCTAssertEqual(error.code, ErrorCodes.emptyRecording)
            case .success:
                XCTFail("Expected stopRecording to fail for an empty base64 payload")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingFailsWhenDurationInvalid() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        platform.durationMs = -1
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { result in
            switch result {
            case .failure(let error):
                XCTAssertEqual(error.code, ErrorCodes.emptyRecording)
            case .success:
                XCTFail("Expected stopRecording to fail for invalid duration")
            }
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)
    }

    func testStopRecordingClearsRecorderAfterSuccess() throws {
        let platform = VoiceRecorderServiceFixtures.FakePlatform()
        let recorder = VoiceRecorderServiceFixtures.FakeRecorder()
        let service = VoiceRecorderServiceFixtures.makeService(
            platform: platform,
            recorder: recorder,
            permissionGranted: true
        )

        try service.startRecording(options: RecordOptions(directory: nil, subDirectory: nil),
                                   onInterruptionBegan: {},
                                   onInterruptionEnded: {})

        let expectation = XCTestExpectation(description: "stopRecording")
        service.stopRecording { _ in
            expectation.fulfill()
        }
        wait(for: [expectation], timeout: 1)

        XCTAssertEqual(service.getCurrentStatus(), .NONE)
    }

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
        recorder.outputFile = directory.appendingPathComponent("recording.m4a")
        FileManager.default.createFile(atPath: recorder.outputFile.path, contents: Data([0]))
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
        XCTAssertFalse(FileManager.default.fileExists(atPath: recorder.outputFile.path))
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
