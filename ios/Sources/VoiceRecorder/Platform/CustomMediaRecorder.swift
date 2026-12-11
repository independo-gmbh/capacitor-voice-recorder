import Foundation
import AVFoundation

private let m4aFileExtension = "m4a"

protocol AudioSessionProtocol: AnyObject {
    var category: AVAudioSession.Category { get }
    func setCategory(_ category: AVAudioSession.Category) throws
    func setActive(_ active: Bool, options: AVAudioSession.SetActiveOptions) throws
}

protocol AudioRecorderProtocol: AnyObject {
    var isMeteringEnabled: Bool { get set }
    @discardableResult
    func record() -> Bool
    func stop()
    func pause()
    func updateMeters()
    func averagePower(forChannel channelNumber: Int) -> Float
}

typealias AudioRecorderFactory = (_ url: URL, _ settings: [String: Any]) throws -> AudioRecorderProtocol

extension AVAudioSession: AudioSessionProtocol {}
extension AVAudioRecorder: AudioRecorderProtocol {}

/// AVAudioRecorder wrapper that supports interruptions and segment merging.
class CustomMediaRecorder: RecorderAdapter {

    private let audioSessionProvider: () -> AudioSessionProtocol
    private let audioRecorderFactory: AudioRecorderFactory

    /// Options provided by the service layer.
    var options: RecordOptions?
    /// Active audio session for recording.
    private var recordingSession: AudioSessionProtocol?
    /// Active recorder instance for the current segment.
    private var audioRecorder: AudioRecorderProtocol?
    /// Base file path for the merged recording.
    private var baseAudioFilePath: URL?
    /// List of segment files created during interruptions.
    private var audioFileSegments: [URL] = []
    /// Audio session category before recording starts.
    private var originalRecordingSessionCategory: AVAudioSession.Category?
    /// Current recording status.
    private var status = CurrentRecordingStatus.NONE
    /// Notification observer for audio interruptions.
    private var interruptionObserver: NSObjectProtocol?
    /// Callback invoked when interruptions begin.
    var onInterruptionBegan: (() -> Void)?
    /// Callback invoked when interruptions end.
    var onInterruptionEnded: (() -> Void)?

    /// Target bitrate of an m4a recording in bits per second.
    static let m4aBitRate = 64000

    /// Recorder settings chosen at start and used for every segment of the recording.
    private var settings: [String: Any] = CustomMediaRecorder.settings(for: nil)

    /// Returns the recorder settings for `format`: AAC, 44.1 kHz, mono, plus a pinned bitrate for m4a.
    static func settings(for format: RecordingFormat?) -> [String: Any] {
        var settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue
        ]
        if format == .m4a {
            settings[AVEncoderBitRateKey] = m4aBitRate
        }
        return settings
    }

    init(
        audioSessionProvider: @escaping () -> AudioSessionProtocol = { AVAudioSession.sharedInstance() },
        audioRecorderFactory: @escaping AudioRecorderFactory = { url, settings in
            return try AVAudioRecorder(url: url, settings: settings)
        }
    ) {
        self.audioSessionProvider = audioSessionProvider
        self.audioRecorderFactory = audioRecorderFactory
    }

    /// Resolves the directory where audio files should be saved.
    private func getDirectoryToSaveAudioFile() -> URL {
	if options?.directory != nil,
	   let directory = getDirectory(directory: options?.directory),
           var outputDirURL = FileManager.default.urls(for: directory, in: .userDomainMask).first {
            if let subDirectory = options?.subDirectory?.trimmingCharacters(in: CharacterSet(charactersIn: "/")) {
                outputDirURL = outputDirURL.appendingPathComponent(subDirectory, isDirectory: true)

                do {
                    if !FileManager.default.fileExists(atPath: outputDirURL.path) {
                        try FileManager.default.createDirectory(at: outputDirURL, withIntermediateDirectories: true)
                    }
                } catch {
                    print("Error creating directory: \(error)")
                }
            }

            return outputDirURL
        }

        return URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
    }

    /// Starts recording audio and prepares the session.
    func startRecording(recordOptions: RecordOptions?) -> Bool {
        // Forget earlier segments first: a failed start deletes only files that this start created.
        audioFileSegments = []
        do {
            options = recordOptions
            settings = CustomMediaRecorder.settings(for: recordOptions?.format)
            let session = audioSessionProvider()
            recordingSession = session
            originalRecordingSessionCategory = session.category
            try session.setCategory(AVAudioSession.Category.playAndRecord)
            try session.setActive(true, options: [])
            let outputFile = getDirectoryToSaveAudioFile().appendingPathComponent(
                "recording-\(Int(Date().timeIntervalSince1970 * 1000)).\(m4aFileExtension)"
            )
            baseAudioFilePath = outputFile
            audioFileSegments = [outputFile]
            let recorder = try audioRecorderFactory(outputFile, settings)
            audioRecorder = recorder
            recorder.isMeteringEnabled = true
            setupInterruptionHandling()
            guard recorder.record() else {
                rollBackFailedStart()
                return false
            }
            status = CurrentRecordingStatus.RECORDING
            return true
        } catch {
            rollBackFailedStart()
            return false
        }
    }

    /// Undoes a start that failed part-way: restores the audio session and removes any incomplete output, so a
    /// retry, for example with the default format, starts clean.
    private func rollBackFailedStart() {
        removeInterruptionHandling()
        audioRecorder?.stop()
        audioRecorder = nil
        if let recordingSession = recordingSession {
            try? recordingSession.setActive(false, options: [])
            if let originalCategory = originalRecordingSessionCategory {
                try? recordingSession.setCategory(originalCategory)
            }
        }
        for segment in audioFileSegments {
            try? FileManager.default.removeItem(at: segment)
        }
        audioFileSegments = []
        originalRecordingSessionCategory = nil
        recordingSession = nil
        status = CurrentRecordingStatus.NONE
    }

    /// Stops recording and merges segments if needed.
    func stopRecording(completion: @escaping (Bool) -> Void) {
        removeInterruptionHandling()
        audioRecorder?.stop()

        let finalizeStop: (Bool) -> Void = { [weak self] success in
            guard let self = self else {
                completion(false)
                return
            }

            do {
                try self.recordingSession?.setActive(false, options: [])
                if let originalCategory = self.originalRecordingSessionCategory {
                    try self.recordingSession?.setCategory(originalCategory)
                }
            } catch {
            }

            self.originalRecordingSessionCategory = nil
            self.audioRecorder = nil
            self.recordingSession = nil
            self.status = CurrentRecordingStatus.NONE
            completion(success)
        }

        if audioFileSegments.count > 1 {
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                guard let self = self else {
                    completion(false)
                    return
                }
                self.mergeAudioSegments { success in
                    finalizeStop(success)
                }
            }
        } else {
            finalizeStop(true)
        }
    }

    /// Returns the output file for the recording.
    func getOutputFile() -> URL? {
        return baseAudioFilePath
    }

    /// Maps directory strings to FileManager search paths.
    func getDirectory(directory: String?) -> FileManager.SearchPathDirectory? {
        if let directory = directory {
            switch directory {
            case "CACHE":
                return .cachesDirectory
            case "LIBRARY":
                return .libraryDirectory
            default:
                return .documentDirectory
            }
        }
        return nil
    }

    /// Pauses recording when currently active.
    func pauseRecording() -> Bool {
        if status == CurrentRecordingStatus.RECORDING {
            audioRecorder?.pause()
            status = CurrentRecordingStatus.PAUSED
            return true
        } else {
            return false
        }
    }

    /// Resumes recording after pause or interruption.
    func resumeRecording() -> Bool {
        if status == CurrentRecordingStatus.PAUSED || status == CurrentRecordingStatus.INTERRUPTED,
           let recordingSession = recordingSession {
            let wasInterrupted = status == CurrentRecordingStatus.INTERRUPTED
            do {
                try recordingSession.setActive(true, options: [])
                if status == CurrentRecordingStatus.INTERRUPTED {
                    let directory = getDirectoryToSaveAudioFile()
                    let timestamp = Int(Date().timeIntervalSince1970 * 1000)
                    let segmentNumber = audioFileSegments.count
                    let segmentPath = directory.appendingPathComponent(
                        "recording-\(timestamp)-segment-\(segmentNumber).\(m4aFileExtension)"
                    )
                    let recorder = try audioRecorderFactory(segmentPath, settings)
                    recorder.isMeteringEnabled = true
                    audioRecorder = recorder
                    audioFileSegments.append(segmentPath)
                }
                audioRecorder?.record()
                status = CurrentRecordingStatus.RECORDING
                return true
            } catch {
                if wasInterrupted {
                    try? recordingSession.setActive(false, options: [])
                }
                return false
            }
        }

        return false
    }

    /// Returns the current recording status.
    func getCurrentStatus() -> CurrentRecordingStatus {
        return status
    }
}

// MARK: - Amplitude, interruptions and segment merging

extension CustomMediaRecorder {

    /// Returns the current input amplitude normalized to [0, 1].
    func getCurrentAmplitude() -> Double {
        guard status == CurrentRecordingStatus.RECORDING, let audioRecorder = audioRecorder else {
            return 0
        }

        audioRecorder.updateMeters()
        let power = audioRecorder.averagePower(forChannel: 0)
        if power <= -160 {
            return 0
        }
        return clampAmplitude(pow(10, Double(power) / 20))
    }

    /// Clamps platform-specific amplitude calculations into the public range.
    private func clampAmplitude(_ value: Double) -> Double {
        if !value.isFinite {
            return 0
        }
        return min(1, max(0, value))
    }

    /// Registers for interruption notifications.
    private func setupInterruptionHandling() {
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: recordingSession,
            queue: .main
        ) { [weak self] notification in
            self?.handleInterruption(notification: notification)
        }
    }

    /// Removes interruption observers.
    private func removeInterruptionHandling() {
        if let observer = interruptionObserver {
            NotificationCenter.default.removeObserver(observer)
            interruptionObserver = nil
        }
    }

    /// Handles audio session interruptions.
    private func handleInterruption(notification: Notification) {
        guard let userInfo = notification.userInfo,
              let interruptionTypeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
              let interruptionType = AVAudioSession.InterruptionType(rawValue: interruptionTypeValue) else {
            return
        }

        switch interruptionType {
        case .began:
            if status == CurrentRecordingStatus.RECORDING {
                audioRecorder?.stop()
                status = CurrentRecordingStatus.INTERRUPTED
                onInterruptionBegan?()
            }

        case .ended:
            if status == CurrentRecordingStatus.INTERRUPTED {
                onInterruptionEnded?()
            }

        @unknown default:
            break
        }
    }

    /// Merges recorded segments into a single file when interruptions occur.
    private func mergeAudioSegments(completion: @escaping (Bool) -> Void) {
        if audioFileSegments.count <= 1 {
            completion(true)
            return
        }
        guard let baseAudioFilePath = baseAudioFilePath else {
            completion(false)
            return
        }

        let mergedFilePath = baseAudioFilePath.deletingPathExtension().appendingPathExtension(m4aFileExtension)
        let segmentURLs = audioFileSegments

        AudioSegmentMerger.merge(
            segments: segmentURLs,
            into: mergedFilePath,
            tempDirectory: getDirectoryToSaveAudioFile()
        ) { [weak self] success in
            guard success, let self = self else {
                completion(false)
                return
            }

            for segmentURL in segmentURLs where segmentURL != mergedFilePath {
                if FileManager.default.fileExists(atPath: segmentURL.path) {
                    try? FileManager.default.removeItem(at: segmentURL)
                }
            }
            self.baseAudioFilePath = mergedFilePath
            completion(true)
        }
    }

}
