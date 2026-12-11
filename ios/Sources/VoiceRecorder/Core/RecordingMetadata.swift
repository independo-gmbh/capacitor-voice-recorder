import AVFoundation
import Foundation

/// Format of a recorded file, as `AVAudioFile` reports it. A value is nil when the file does not state it.
struct AudioFileInfo {
    /// Core Audio format ID of the encoded audio, for example `kAudioFormatMPEG4AAC`.
    let formatID: AudioFormatID
    /// Sample rate of the encoded file in Hz.
    let sampleRate: Int?
    /// Channel count of the encoded file.
    let channels: Int?
    /// Bytes of encoded audio in the file, without container structures and padding.
    var audioDataBytes: Int? = nil
    /// Duration of the encoded audio packets in seconds, encoder priming included, so it matches `audioDataBytes`.
    var audioDataSeconds: Double? = nil
}

/// Properties of a produced recording. A value that cannot be determined is nil.
struct RecordingMetadata {
    /// RFC 6381 codecs string, for example `mp4a.40.2`.
    let codecs: String?
    /// Sample rate of the encoded file in Hz.
    let sampleRate: Int?
    /// Channel count of the encoded file.
    let channels: Int?
    /// Average bitrate of the encoded audio in bits per second, container overhead excluded when the file states its
    /// audio data size, else the average over the whole file.
    let averageBitrate: Int?
    /// Size of the file in bytes.
    let sizeBytes: Int

    /// Builds the metadata of a recording from its file format, or from its size alone when `info` is nil.
    static func make(info: AudioFileInfo?, sizeBytes: Int, msDuration: Int) -> RecordingMetadata {
        return RecordingMetadata(
            codecs: info.flatMap { codecs(of: $0.formatID) },
            sampleRate: info?.sampleRate,
            channels: info?.channels,
            averageBitrate: info.flatMap(audioBitrate(of:))
                ?? averageBitrate(sizeBytes: sizeBytes, msDuration: msDuration),
            sizeBytes: sizeBytes
        )
    }

    /// Returns `round(sizeBytes * 8000 / msDuration)`, or nil when the duration is not positive.
    static func averageBitrate(sizeBytes: Int, msDuration: Int) -> Int? {
        guard msDuration > 0 else {
            return nil
        }
        return Int((Double(sizeBytes) * 8000 / Double(msDuration)).rounded())
    }

    /// Returns `round(audioDataBytes * 8 / audioDataSeconds)`: the bitrate of the encoded audio alone. `AVAudioRecorder`
    /// reserves about 57 KB of padding in every file, so the whole-file average would overstate short recordings
    /// several times. Returns nil when the file does not state its audio data size or duration.
    static func audioBitrate(of info: AudioFileInfo) -> Int? {
        guard let bytes = info.audioDataBytes,
              let seconds = info.audioDataSeconds,
              seconds.isFinite,
              seconds > 0 else {
            return nil
        }
        return Int((Double(bytes) * 8 / seconds).rounded())
    }

    /// Returns the codecs string of an AAC format ID, or nil for any other format.
    private static func codecs(of formatID: AudioFormatID) -> String? {
        switch formatID {
        case kAudioFormatMPEG4AAC:
            return "mp4a.40.2"
        case kAudioFormatMPEG4AAC_HE:
            return "mp4a.40.5"
        default:
            return nil
        }
    }
}
