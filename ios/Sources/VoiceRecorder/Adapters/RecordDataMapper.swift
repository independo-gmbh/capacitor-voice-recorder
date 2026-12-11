import Foundation

/// Maps record data into the stopRecording() payload.
struct RecordDataMapper {
    /// Converts record data to the payload shape: duration, MIME type, file extension,
    /// and exactly one of `uri` (as a `file://` URI) or `recordDataBase64`. The metadata fields are always present.
    static func toDictionary(_ recordData: RecordData) -> Dictionary<String, Any> {
        var normalized: Dictionary<String, Any> = [
            "msDuration": recordData.msDuration,
            "mimeType": recordData.mimeType,
            "fileExtension": recordData.fileExtension,
            // Unknown metadata stays in the payload as JSON null.
            "codecs": recordData.metadata.codecs ?? NSNull(),
            "sampleRate": recordData.metadata.sampleRate ?? NSNull(),
            "channels": recordData.metadata.channels ?? NSNull(),
            "averageBitrate": recordData.metadata.averageBitrate ?? NSNull(),
            "sizeBytes": recordData.metadata.sizeBytes,
        ]

        if let uri = normalizedUri(from: recordData.uri) {
            normalized["uri"] = uri
        } else if let base64 = recordData.recordDataBase64, !base64.isEmpty {
            normalized["recordDataBase64"] = base64
        }

        return normalized
    }

    /// Converts plain file paths into file:// URIs.
    private static func normalizedUri(from rawUri: String?) -> String? {
        guard let rawUri = rawUri, !rawUri.isEmpty else {
            return nil
        }

        if rawUri.hasPrefix("file://") {
            return rawUri
        }

        return URL(fileURLWithPath: rawUri).absoluteString
    }
}
