package app.independo.capacitorvoicerecorder.core;

/**
 * Optional output configuration for recordings.
 *
 * @param directory directory name provided by the caller, or {@code null} for an inline base64 result
 * @param subDirectory subdirectory name provided by the caller
 * @param format requested output format, or {@code null} for the default
 */
public record RecordOptions(String directory, String subDirectory, RecordingFormat format) {
    /** Options without an explicit format. */
    public RecordOptions(String directory, String subDirectory) {
        this(directory, subDirectory, null);
    }
}
