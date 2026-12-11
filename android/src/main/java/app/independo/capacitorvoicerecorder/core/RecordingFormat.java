package app.independo.capacitorvoicerecorder.core;

/** Output formats that a caller can request explicitly with the {@code format} option. */
public enum RecordingFormat {
    /** AAC-LC in an MP4 container. */
    M4A("m4a");

    /** Value used by the JavaScript API. */
    private final String value;

    RecordingFormat(String value) {
        this.value = value;
    }

    /** Returns the value used by the JavaScript API. */
    public String value() {
        return value;
    }

    /**
     * Parses the JavaScript value. Returns {@code null} when no format was requested.
     *
     * @throws IllegalArgumentException when the value names no known format; matching is case-sensitive
     */
    public static RecordingFormat parse(String raw) {
        if (raw == null) {
            return null;
        }
        for (RecordingFormat format : values()) {
            if (format.value.equals(raw)) {
                return format;
            }
        }
        throw new IllegalArgumentException("Unknown recording format: " + raw);
    }
}
