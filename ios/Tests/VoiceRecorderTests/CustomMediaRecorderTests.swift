import AVFoundation
import XCTest
@testable import VoiceRecorder

final class CustomMediaRecorderTests: XCTestCase {
    func testGetDirectoryMapsStrings() {
        let recorder = CustomMediaRecorder()

        XCTAssertEqual(recorder.getDirectory(directory: "CACHE"), .cachesDirectory)
        XCTAssertEqual(recorder.getDirectory(directory: "LIBRARY"), .libraryDirectory)
        XCTAssertEqual(recorder.getDirectory(directory: "DOCS"), .documentDirectory)
        XCTAssertNil(recorder.getDirectory(directory: nil))
    }

    func testStartRecordingUsesDirectoryAndStartsRecorder() throws {
        let session = FakeAudioSession(category: .soloAmbient)
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        let options = RecordOptions(directory: "CACHE", subDirectory: "voice-tests/")

        XCTAssertTrue(recorder.startRecording(recordOptions: options))
        XCTAssertEqual(recorder.getCurrentStatus(), .RECORDING)
        XCTAssertEqual(factory.createdRecorders.count, 1)
        XCTAssertEqual(factory.createdRecorders.first?.recordCallCount, 1)
        XCTAssertEqual(factory.createdRecorders.first?.isMeteringEnabled, true)
        XCTAssertEqual(session.setCategoryCalls.first, .playAndRecord)
        XCTAssertEqual(session.setActiveCalls.first, true)

        let outputFile = try XCTUnwrap(recorder.getOutputFile())
        let expectedDirectory = FileManager.default
            .urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("voice-tests", isDirectory: true)
        XCTAssertTrue(outputFile.path.hasPrefix(expectedDirectory.path))
        XCTAssertEqual(outputFile.pathExtension, "m4a")
    }

    func testStartRecordingReturnsFalseWhenRecorderFactoryThrows() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        factory.shouldThrow = true
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertFalse(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        XCTAssertEqual(recorder.getCurrentStatus(), .NONE)
    }

    func testPauseRecordingReturnsFalseWhenNotRecording() {
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { FakeAudioSession() },
            audioRecorderFactory: AudioRecorderFactorySpy().makeRecorder
        )

        XCTAssertFalse(recorder.pauseRecording())
    }

    func testGetCurrentAmplitudeReturnsZeroWhenNotRecording() {
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { FakeAudioSession() },
            audioRecorderFactory: AudioRecorderFactorySpy().makeRecorder
        )

        XCTAssertEqual(recorder.getCurrentAmplitude(), 0)
    }

    func testGetCurrentAmplitudeUsesAveragePowerWhileRecording() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        factory.createdRecorders.first?.averagePower = -6

        XCTAssertEqual(recorder.getCurrentAmplitude(), pow(10, -6.0 / 20.0), accuracy: 0.0001)
        XCTAssertEqual(factory.createdRecorders.first?.updateMetersCallCount, 1)
    }

    func testGetCurrentAmplitudeReturnsZeroForSilenceFloor() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        factory.createdRecorders.first?.averagePower = -160

        XCTAssertEqual(recorder.getCurrentAmplitude(), 0)
    }

    func testGetCurrentAmplitudeClampsAboveMaximum() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        factory.createdRecorders.first?.averagePower = 6

        XCTAssertEqual(recorder.getCurrentAmplitude(), 1)
    }

    func testPauseRecordingUpdatesStatusAndCallsPause() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        XCTAssertTrue(recorder.pauseRecording())

        XCTAssertEqual(factory.createdRecorders.first?.pauseCallCount, 1)
        XCTAssertEqual(recorder.getCurrentStatus(), .PAUSED)
    }

    func testResumeRecordingFromPausedReusesRecorder() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        XCTAssertTrue(recorder.pauseRecording())
        XCTAssertTrue(recorder.resumeRecording())

        XCTAssertEqual(factory.createdRecorders.count, 1)
        XCTAssertEqual(factory.createdRecorders.first?.recordCallCount, 2)
        XCTAssertEqual(session.setActiveCalls.last, true)
        XCTAssertEqual(recorder.getCurrentStatus(), .RECORDING)
    }

    func testResumeRecordingReturnsFalseWhenNotPausedOrInterrupted() {
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { FakeAudioSession() },
            audioRecorderFactory: AudioRecorderFactorySpy().makeRecorder
        )

        XCTAssertFalse(recorder.resumeRecording())
    }

    func testInterruptionBeganStopsRecorderAndUpdatesStatus() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        let expectation = expectation(description: "interruption began")

        recorder.onInterruptionBegan = {
            expectation.fulfill()
        }

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        session.postInterruption(.began)

        wait(for: [expectation], timeout: 1.0)
        XCTAssertEqual(factory.createdRecorders.first?.stopCallCount, 1)
        XCTAssertEqual(recorder.getCurrentStatus(), .INTERRUPTED)
    }

    func testInterruptionEndedCallsCallbackWhenInterrupted() {
        let session = FakeAudioSession()
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        let beganExpectation = expectation(description: "interruption began")
        let endedExpectation = expectation(description: "interruption ended")

        recorder.onInterruptionBegan = {
            beganExpectation.fulfill()
        }
        recorder.onInterruptionEnded = {
            endedExpectation.fulfill()
        }

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        session.postInterruption(.began)
        wait(for: [beganExpectation], timeout: 1.0)

        session.postInterruption(.ended)
        wait(for: [endedExpectation], timeout: 1.0)

        XCTAssertEqual(recorder.getCurrentStatus(), .INTERRUPTED)
    }

    func testResumeRecordingFromInterruptedCreatesNewSegmentRecorder() {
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

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        session.postInterruption(.began)
        wait(for: [interruptionExpectation], timeout: 1.0)

        XCTAssertTrue(recorder.resumeRecording())
        XCTAssertEqual(factory.createdRecorders.count, 2)
        XCTAssertEqual(factory.createdRecorders.last?.recordCallCount, 1)
        guard let lastPathComponent = factory.receivedURLs.last?.lastPathComponent else {
            XCTFail("Expected a second segment URL")
            return
        }
        XCTAssertTrue(lastPathComponent.contains("segment-1"))
        XCTAssertEqual(recorder.getCurrentStatus(), .RECORDING)
    }

    func testStopAfterInterruptionMergesSegmentsAndRemovesThem() throws {
        let session = FakeAudioSession()
        var segmentURLs: [URL] = []
        let segmentSeconds = [1.0, 0.5]
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: { url, _ in
                // Stand in for AVAudioRecorder: each segment file holds real audio.
                try AudioFixtures.writeTone(seconds: segmentSeconds[segmentURLs.count], to: url)
                segmentURLs.append(url)
                return FakeAudioRecorder()
            }
        )
        let interruptionExpectation = expectation(description: "interruption began")
        recorder.onInterruptionBegan = {
            interruptionExpectation.fulfill()
        }

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))
        session.postInterruption(.began)
        wait(for: [interruptionExpectation], timeout: 1.0)
        XCTAssertTrue(recorder.resumeRecording())

        let stopExpectation = expectation(description: "stop completion")
        var stopSucceeded = false
        recorder.stopRecording { success in
            stopSucceeded = success
            stopExpectation.fulfill()
        }
        wait(for: [stopExpectation], timeout: AudioFixtures.mergeTimeout)
        defer { segmentURLs.forEach { try? FileManager.default.removeItem(at: $0) } }

        XCTAssertTrue(stopSucceeded)
        XCTAssertEqual(segmentURLs.count, 2)
        let output = try XCTUnwrap(recorder.getOutputFile())
        XCTAssertEqual(output, segmentURLs[0])
        XCTAssertEqual(output.pathExtension, "m4a")
        XCTAssertEqual(try AudioFixtures.durationSeconds(of: output), 1.5, accuracy: 0.1)
        XCTAssertFalse(FileManager.default.fileExists(atPath: segmentURLs[1].path))
    }

    func testStopRecordingResetsSessionAndStatus() {
        let session = FakeAudioSession(category: .playback)
        let factory = AudioRecorderFactorySpy()
        let recorder = CustomMediaRecorder(
            audioSessionProvider: { session },
            audioRecorderFactory: factory.makeRecorder
        )
        let expectation = expectation(description: "stop completion")

        XCTAssertTrue(recorder.startRecording(recordOptions: RecordOptions(directory: nil, subDirectory: nil)))

        recorder.stopRecording { success in
            XCTAssertTrue(success)
            expectation.fulfill()
        }

        wait(for: [expectation], timeout: 1.0)
        XCTAssertEqual(recorder.getCurrentStatus(), .NONE)
        XCTAssertEqual(factory.createdRecorders.first?.stopCallCount, 1)
        XCTAssertEqual(session.setActiveCalls.last, false)
        XCTAssertEqual(session.setCategoryCalls.last, .playback)
    }
}
