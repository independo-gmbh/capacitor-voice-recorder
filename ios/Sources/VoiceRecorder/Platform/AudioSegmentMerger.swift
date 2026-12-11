import Foundation
import AVFoundation

/// Merges recorded audio segments into one m4a file.
enum AudioSegmentMerger {
    /// Merges m4a/aac segments into `outputURL` (m4a), exporting through a temporary file in `tempDirectory`.
    /// Calls `completion` exactly once with `false` on any failure. `outputURL` may be one of the segments: an existing
    /// file there is replaced only after the export succeeded, and it stays unchanged if the replacement fails. The other
    /// segments are left in place.
    static func merge(
        segments: [URL],
        into outputURL: URL,
        tempDirectory: URL,
        fileManager: FileManager = .default,
        completion: @escaping (Bool) -> Void
    ) {
        Task.detached(priority: .userInitiated) {
            guard let composition = await makeComposition(from: segments) else {
                completion(false)
                return
            }
            export(
                composition,
                to: outputURL,
                tempDirectory: tempDirectory,
                fileManager: fileManager,
                completion: completion
            )
        }
    }

    /// Appends every segment's audio track to one composition, in order. Returns nil if any segment cannot be read.
    private static func makeComposition(from segments: [URL]) async -> AVMutableComposition? {
        let composition = AVMutableComposition()
        guard let compositionAudioTrack = composition.addMutableTrack(
            withMediaType: .audio,
            preferredTrackID: kCMPersistentTrackID_Invalid
        ) else {
            return nil
        }

        var insertTime = CMTime.zero
        for segmentURL in segments {
            let asset = AVURLAsset(url: segmentURL)
            do {
                guard let assetTrack = try await asset.loadTracks(withMediaType: .audio).first else {
                    return nil
                }
                let duration = try await asset.load(.duration)
                try compositionAudioTrack.insertTimeRange(
                    CMTimeRange(start: .zero, duration: duration),
                    of: assetTrack,
                    at: insertTime
                )
                insertTime = CMTimeAdd(insertTime, duration)
            } catch {
                return nil
            }
        }
        return composition
    }

    private static func export(
        _ composition: AVComposition,
        to outputURL: URL,
        tempDirectory: URL,
        fileManager: FileManager,
        completion: @escaping (Bool) -> Void
    ) {
        guard let exportSession = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetAppleM4A) else {
            completion(false)
            return
        }

        let tempPath = tempDirectory.appendingPathComponent(
            "temp-merged-\(Int(Date().timeIntervalSince1970 * 1000)).m4a"
        )

        exportSession.outputURL = tempPath
        exportSession.outputFileType = .m4a

        // swiftlint:disable:next todo
        // TODO(capacitor-ios-18): replace with `try await exportSession.export(to:as:)` once the Capacitor iOS minimum is 18.
        exportSession.exportAsynchronously {
            guard exportSession.status == .completed,
                  fileManager.fileExists(atPath: tempPath.path) else {
                completion(false)
                return
            }

            do {
                if fileManager.fileExists(atPath: outputURL.path) {
                    // Swaps the files in one step: if it fails, the existing file (usually the first segment) stays.
                    _ = try fileManager.replaceItemAt(outputURL, withItemAt: tempPath)
                } else {
                    try fileManager.moveItem(at: tempPath, to: outputURL)
                }
                completion(true)
            } catch {
                if fileManager.fileExists(atPath: tempPath.path) {
                    try? fileManager.removeItem(at: tempPath)
                }
                completion(false)
            }
        }
    }
}
