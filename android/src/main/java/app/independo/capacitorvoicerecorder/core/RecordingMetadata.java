package app.independo.capacitorvoicerecorder.core;

import android.media.MediaRecorder;

/**
 * Properties of a produced recording. A value that cannot be determined is {@code null}.
 *
 * @param codecs RFC 6381 codecs string, for example {@code mp4a.40.2}
 * @param sampleRate sample rate of the encoded file in Hz
 * @param channels channel count of the encoded file
 * @param averageBitrate average bitrate of the whole file in bits per second, container overhead included
 * @param sizeBytes size of the file in bytes
 */
public record RecordingMetadata(String codecs, Integer sampleRate, Integer channels, Long averageBitrate, long sizeBytes) {
    /**
     * Builds the metadata of a recording.
     *
     * @param info the file's audio track, or {@code null} when it could not be read
     * @param sizeBytes size of the file in bytes
     * @param msDuration duration in milliseconds
     * @param spec the settings the recording was made with
     */
    public static RecordingMetadata from(AudioTrackInfo info, long sizeBytes, int msDuration, OutputSpec spec) {
        return new RecordingMetadata(
            codecsOf(info, spec),
            info != null ? info.sampleRate() : null,
            info != null ? info.channels() : null,
            averageBitrate(sizeBytes, msDuration),
            sizeBytes
        );
    }

    /** Returns {@code round(sizeBytes * 8000 / msDuration)}, or {@code null} when the duration is not positive. */
    public static Long averageBitrate(long sizeBytes, int msDuration) {
        if (msDuration <= 0) {
            return null;
        }
        return Math.round(sizeBytes * 8000.0 / msDuration);
    }

    /**
     * Returns the codecs string of an AAC track: {@code mp4a.40.<audio object type>}. Without a profile in the
     * file, a track recorded with {@code AudioEncoder.AAC} is AAC-LC, because that encoder value means AAC-LC.
     */
    private static String codecsOf(AudioTrackInfo info, OutputSpec spec) {
        if (info == null || !info.isAac()) {
            return null;
        }
        if (info.aacProfile() != null) {
            return "mp4a.40." + info.aacProfile();
        }
        return spec.audioEncoder() == MediaRecorder.AudioEncoder.AAC ? "mp4a.40.2" : null;
    }
}
