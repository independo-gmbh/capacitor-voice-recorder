import Foundation

/// Recording payload returned to the bridge layer.
struct RecordData {

    /// Base64-encoded recording data, when no output directory was requested.
    public let recordDataBase64: String?
    /// MIME type of the recorded audio.
    public let mimeType: String
    /// File extension / format without a leading dot (for example: aac, m4a, mp3).
    public let fileExtension: String
    /// Recording duration in milliseconds.
    public let msDuration: Int
    /// File path or URI to the recorded audio.
    public let uri: String?
    /// Properties of the produced audio: codecs, sampleRate, channels, averageBitrate and sizeBytes.
    public let metadata: RecordingMetadata
}
