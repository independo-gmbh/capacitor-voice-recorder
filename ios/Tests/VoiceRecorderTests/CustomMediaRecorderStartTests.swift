import AVFoundation
import XCTest
@testable import VoiceRecorder

/// Tests for the recording format settings and for starts that fail part-way.
final class CustomMediaRecorderStartTests: XCTestCase {
    func testDefaultRecordingKeepsTheSettingsWithoutABitrate() {
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { FakeAudioSession() },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))

        let settings = factory.receivedSettings.first
        XCTAssertEqual(settings?[AVFormatIDKey] as? Int, Int(kAudioFormatMPEG4AAC))
        XCTAssertEqual(settings?[AVSampleRateKey] as? Int, 44100)
        XCTAssertEqual(settings?[AVNumberOfChannelsKey] as? Int, 1)
        XCTAssertNil(settings?[AVEncoderBitRateKey])
    }

    func testM4aRecordingPinsTheBitrate() {
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { FakeAudioSession() },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil, format: .m4a)))

        let settings = factory.receivedSettings.first
        XCTAssertEqual(settings?[AVFormatIDKey] as? Int, Int(kAudioFormatMPEG4AAC))
        XCTAssertEqual(settings?[AVSampleRateKey] as? Int, 44100)
        XCTAssertEqual(settings?[AVNumberOfChannelsKey] as? Int, 1)
        XCTAssertEqual(settings?[AVEncoderBitRateKey] as? Int, 64000)
        XCTAssertEqual(recorder.getOutputFile()?.pathExtension, "m4a")
    }

    func testResumedSegmentUsesTheSettingsChosenAtStart() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        let interruptionExpectation = expectation(description: "interruption began")
        recorder.onInterruptionBegan = {
            interruptionExpectation.fulfill()
        }

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil, format: .m4a)))
        session.postInterruption(.began)
        wait(for: [interruptionExpectation], timeout: 1.0)
        XCTAssertTrue(recorder.resumeRecording())

        XCTAssertEqual(factory.receivedSettings.count, 2)
        XCTAssertEqual(factory.receivedSettings[1][AVEncoderBitRateKey] as? Int, 64000)
        XCTAssertEqual(
            NSDictionary(dictionary: factory.receivedSettings[0]),
            NSDictionary(dictionary: factory.receivedSettings[1])
        )
    }

    func testFailedRecorderCreationRestoresTheAudioSessionAndAllowsARetry() {
        let session = FakeAudioSession(category: .soloAmbient)
        let factory = AudioRecorderFactorySpy()
        factory.shouldThrow = true
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertFalse(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil, format: .m4a)))

        XCTAssertEqual(session.setActiveCalls, [true, false])
        XCTAssertEqual(session.category, .soloAmbient)
        XCTAssertEqual(recorder.getCurrentStatus(), .NONE)

        factory.shouldThrow = false
        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        XCTAssertEqual(recorder.getCurrentStatus(), .RECORDING)
    }

    func testRecorderThatDoesNotStartIsReportedAsAFailureAndRolledBack() {
        let session = FakeAudioSession(category: .soloAmbient)
        let factory = AudioRecorderFactorySpy()
        factory.recordResult = false
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertFalse(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil, format: .m4a)))

        XCTAssertEqual(factory.createdRecorders.first?.stopCallCount, 1)
        XCTAssertEqual(session.setActiveCalls, [true, false])
        XCTAssertEqual(session.category, .soloAmbient)
        XCTAssertEqual(recorder.getCurrentStatus(), .NONE)

        factory.recordResult = true
        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        XCTAssertEqual(recorder.getCurrentStatus(), .RECORDING)
    }

    func testFailedStartRemovesTheInterruptionObserver() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        factory.recordResult = false
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        var interruptions = 0
        recorder.onInterruptionBegan = {
            interruptions += 1
        }

        XCTAssertFalse(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        session.postInterruption(.began)
        RunLoop.main.run(until: Date().addingTimeInterval(0.1))

        XCTAssertEqual(interruptions, 0)
    }
}
