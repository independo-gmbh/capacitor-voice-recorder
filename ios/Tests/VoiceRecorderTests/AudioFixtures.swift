import AVFoundation
import XCTest

/// Writes real AAC audio files for tests that exercise AVFoundation.
enum AudioFixtures {
    /// Upper bound for one AVAssetExportSession merge. Usually under 3 s, but the first exports on a freshly booted CI
    /// simulator with code coverage enabled have taken over 30 s.
    static let mergeTimeout: TimeInterval = 120

    static func makeTemporaryDirectory() throws -> URL {
        let directory = uniqueTemporaryDirectoryURL()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    /// Returns a new, unique directory URL under the temporary directory, without creating it.
    static func uniqueTemporaryDirectoryURL() -> URL {
        return FileManager.default.temporaryDirectory
            .appendingPathComponent("VoiceRecorderTests-\(UUID().uuidString)", isDirectory: true)
    }

    /// Writes a mono 44.1 kHz AAC sine tone of the given length to an `.m4a` file in `directory`.
    static func writeToneSegment(seconds: Double, in directory: URL) throws -> URL {
        let url = directory.appendingPathComponent("segment-\(UUID().uuidString).m4a")
        try writeTone(seconds: seconds, to: url)
        return url
    }

    /// Writes a mono 44.1 kHz AAC sine tone of the given length to `url`, replacing any existing file.
    static func writeTone(seconds: Double, to url: URL) throws {
        let sampleRate = 44_100.0
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 1
        ]
        try autoreleasepool {
            let file = try AVAudioFile(forWriting: url, settings: settings)
            let frameCount = AVAudioFrameCount(seconds * sampleRate)
            guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: frameCount),
                  let samples = buffer.floatChannelData?[0] else {
                throw NSError(domain: "AudioFixtures", code: 1)
            }
            for frame in 0..<Int(frameCount) {
                samples[frame] = Float(sin(2.0 * Double.pi * 440.0 * Double(frame) / sampleRate)) * 0.5
            }
            buffer.frameLength = frameCount
            try file.write(from: buffer)
        }
    }

    /// Reads the duration of an audio file in seconds by decoding its header.
    static func durationSeconds(of url: URL) throws -> Double {
        let file = try AVAudioFile(forReading: url)
        return Double(file.length) / file.processingFormat.sampleRate
    }
}
