import Foundation

/// Optional output configuration for recordings.
struct RecordOptions {

    /// Directory name provided by the caller.
    public let directory: String?
    /// Subdirectory name provided by the caller.
    public let subDirectory: String?
    /// Requested output format, or nil for the default.
    public var format: RecordingFormat? = nil

}
