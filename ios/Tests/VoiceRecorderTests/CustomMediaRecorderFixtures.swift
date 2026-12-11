import AVFoundation
@testable import VoiceRecorder

/// Test doubles for `CustomMediaRecorder`: an audio session, a recorder and a recorder factory that records its calls.

enum CustomMediaRecorderTestError: Error {
    case sessionFailure
    case recorderFailure
}

final class FakeAudioSession: AudioSessionProtocol {
    var category: AVAudioSession.Category
    var setCategoryCalls: [AVAudioSession.Category] = []
    var setActiveCalls: [Bool] = []
    var setActiveOptionsCalls: [AVAudioSession.SetActiveOptions] = []
    var setCategoryShouldThrow = false
    var setActiveShouldThrow = false

    init(category: AVAudioSession.Category = .ambient) {
        self.category = category
    }

    func setCategory(_ category: AVAudioSession.Category) throws {
        setCategoryCalls.append(category)
        if setCategoryShouldThrow {
            throw CustomMediaRecorderTestError.sessionFailure
        }
        self.category = category
    }

    func setActive(_ active: Bool, options: AVAudioSession.SetActiveOptions) throws {
        setActiveCalls.append(active)
        setActiveOptionsCalls.append(options)
        if setActiveShouldThrow {
            throw CustomMediaRecorderTestError.sessionFailure
        }
    }
}

final class FakeAudioRecorder: AudioRecorderProtocol {
    var isMeteringEnabled = false
    var recordCallCount = 0
    var stopCallCount = 0
    var pauseCallCount = 0
    var updateMetersCallCount = 0
    var averagePower: Float = -6
    var recordResult = true

    func record() -> Bool {
        recordCallCount += 1
        return recordResult
    }

    func stop() {
        stopCallCount += 1
    }

    func pause() {
        pauseCallCount += 1
    }

    func updateMeters() {
        updateMetersCallCount += 1
    }

    func averagePower(forChannel channelNumber: Int) -> Float {
        return averagePower
    }
}

final class AudioRecorderFactorySpy {
    var createdRecorders: [FakeAudioRecorder] = []
    var receivedURLs: [URL] = []
    var receivedSettings: [[String: Any]] = []
    var shouldThrow = false
    var recordResult = true

    func makeRecorder(url: URL, settings: [String: Any]) throws -> AudioRecorderProtocol {
        if shouldThrow {
            throw CustomMediaRecorderTestError.recorderFailure
        }
        receivedURLs.append(url)
        receivedSettings.append(settings)
        let recorder = FakeAudioRecorder()
        recorder.recordResult = recordResult
        createdRecorders.append(recorder)
        return recorder
    }
}

extension FakeAudioSession {
    /// Posts an audio session interruption notification for this session.
    func postInterruption(_ type: AVAudioSession.InterruptionType) {
        NotificationCenter.default.post(
            name: AVAudioSession.interruptionNotification,
            object: self,
            userInfo: [AVAudioSessionInterruptionTypeKey: type.rawValue]
        )
    }
}
