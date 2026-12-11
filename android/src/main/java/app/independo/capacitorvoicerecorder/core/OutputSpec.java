package app.independo.capacitorvoicerecorder.core;

import android.media.MediaRecorder;

/**
 * Encoder settings and reported type of a recording.
 *
 * @param outputFormat {@code MediaRecorder.OutputFormat} value
 * @param audioEncoder {@code MediaRecorder.AudioEncoder} value
 * @param bitRate target bitrate in bits per second
 * @param sampleRate target sample rate in Hz
 * @param channels target channel count, or {@code null} to keep the recorder's default
 * @param mimeType MIME type reported for the recording
 * @param fileExtension file extension without a leading dot
 */
public record OutputSpec(
    int outputFormat,
    int audioEncoder,
    int bitRate,
    int sampleRate,
    Integer channels,
    String mimeType,
    String fileExtension
) {
    /** Target bitrate of an m4a recording in bits per second. */
    public static final int M4A_BIT_RATE = 64000;

    /** Settings used when no format was requested: AAC in an ADTS stream, readable even if recording is cut off. */
    private static final OutputSpec DEFAULT = new OutputSpec(
        MediaRecorder.OutputFormat.AAC_ADTS,
        MediaRecorder.AudioEncoder.AAC,
        96000,
        44100,
        null,
        "audio/aac",
        "aac"
    );

    /** Settings for an m4a recording: mono AAC-LC in MP4. */
    private static final OutputSpec M4A = new OutputSpec(
        MediaRecorder.OutputFormat.MPEG_4,
        MediaRecorder.AudioEncoder.AAC,
        M4A_BIT_RATE,
        44100,
        1,
        "audio/mp4",
        "m4a"
    );

    /** Returns the settings for {@code format}, or the default settings when it is {@code null}. */
    public static OutputSpec forFormat(RecordingFormat format) {
        if (format == null) {
            return DEFAULT;
        }
        return switch (format) {
            case M4A -> M4A;
        };
    }
}
