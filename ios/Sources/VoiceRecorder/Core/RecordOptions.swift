import Foundation

/// Optional output configuration for recordings.
struct RecordOptions {

    /// Directory name provided by the caller.
    let directory: String?
    /// Subdirectory name provided by the caller.
    let subDirectory: String?
    /// Requested output format, or nil for the default.
    var format: RecordingFormat?

}
