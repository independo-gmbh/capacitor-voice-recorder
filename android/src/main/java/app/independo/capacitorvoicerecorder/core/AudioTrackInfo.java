package app.independo.capacitorvoicerecorder.core;

/**
 * Properties of the audio track of a recorded file, as the platform reports them. Each value is {@code null} when
 * the file does not state it.
 *
 * @param mime track MIME type, for example {@code audio/mp4a-latm} for AAC
 * @param sampleRate sample rate in Hz
 * @param channels channel count
 * @param aacProfile AAC audio object type, for example 2 for AAC-LC
 */
public record AudioTrackInfo(String mime, Integer sampleRate, Integer channels, Integer aacProfile) {
    /** Track MIME type of AAC audio. */
    public static final String AAC_MIME = "audio/mp4a-latm";
    /** AAC audio object type of AAC-LC. */
    public static final int AAC_LC_PROFILE = 2;

    /** Returns whether the track holds AAC audio. */
    public boolean isAac() {
        return AAC_MIME.equals(mime);
    }
}
