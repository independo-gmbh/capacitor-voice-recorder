import Foundation
import AVFoundation

/// Default platform adapter for file IO and duration lookup.
final class DefaultRecorderPlatform: RecorderPlatform {
    /// Returns whether the device can record audio.
    func canDeviceVoiceRecord() -> Bool {
        return true
    }

    /// Reads a file as base64, returning nil on failure.
    func readFileAsBase64(_ filePath: URL?) -> String? {
        guard let filePath = filePath else {
            return nil
        }

        do {
            let fileData = try Data(contentsOf: filePath)
            return fileData.base64EncodedString(options: NSData.Base64EncodingOptions(rawValue: 0))
        } catch {
            return nil
        }
    }

    /// Returns the file duration in milliseconds, or -1 on failure.
    func getDurationMs(_ filePath: URL?) -> Int {
        // AVAudioFile reads the length from the file header synchronously. AVURLAsset.duration is
        // deprecated, and its replacement `load(.duration)` is async, but callers need the value synchronously.
        guard let filePath = filePath,
              let file = try? AVAudioFile(forReading: filePath),
              file.processingFormat.sampleRate > 0 else {
            return -1
        }

        return Int(Double(file.length) / file.processingFormat.sampleRate * 1000)
    }

    /// Reads the encoded format from the file header with `AVAudioFile`, and the size and duration of the encoded audio
    /// data with Audio File Services.
    func inspectAudioFile(_ filePath: URL) -> AudioFileInfo? {
        guard let file = try? AVAudioFile(forReading: filePath) else {
            return nil
        }
        let format = file.fileFormat
        let description = format.streamDescription.pointee
        let audioData = readAudioDataStats(filePath)
        var audioDataSeconds: Double?
        if let packets = audioData?.packets, description.mFramesPerPacket > 0, format.sampleRate > 0 {
            audioDataSeconds = Double(packets) * Double(description.mFramesPerPacket) / format.sampleRate
        }
        return AudioFileInfo(
            formatID: description.mFormatID,
            sampleRate: format.sampleRate > 0 ? Int(format.sampleRate.rounded()) : nil,
            channels: format.channelCount > 0 ? Int(format.channelCount) : nil,
            audioDataBytes: audioData.map { Int($0.bytes) },
            audioDataSeconds: audioDataSeconds
        )
    }

    /// Reads the size of the encoded audio data and its packet count from the file with Audio File Services. Returns
    /// nil when the file does not state them.
    private func readAudioDataStats(_ filePath: URL) -> (bytes: UInt64, packets: UInt64)? {
        var fileID: AudioFileID?
        guard AudioFileOpenURL(filePath as CFURL, .readPermission, 0, &fileID) == noErr, let fileID = fileID else {
            return nil
        }
        defer { AudioFileClose(fileID) }
        guard let bytes = readUInt64Property(fileID, kAudioFilePropertyAudioDataByteCount),
              let packets = readUInt64Property(fileID, kAudioFilePropertyAudioDataPacketCount) else {
            return nil
        }
        return (bytes, packets)
    }

    private func readUInt64Property(_ fileID: AudioFileID, _ property: AudioFilePropertyID) -> UInt64? {
        var value: UInt64 = 0
        var size = UInt32(MemoryLayout<UInt64>.size)
        guard AudioFileGetProperty(fileID, property, &size, &value) == noErr else {
            return nil
        }
        return value
    }

    /// Returns the file size in bytes, or 0 when it cannot be read.
    func fileSizeBytes(_ filePath: URL) -> Int {
        let attributes = try? FileManager.default.attributesOfItem(atPath: filePath.path)
        return (attributes?[.size] as? NSNumber)?.intValue ?? 0
    }
}
