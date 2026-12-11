package app.independo.capacitorvoicerecorder.platform;

import android.media.MediaExtractor;
import android.media.MediaFormat;
import app.independo.capacitorvoicerecorder.core.AudioTrackInfo;
import java.io.File;
import java.io.IOException;

/** Reads the audio track properties of a recorded file with {@link MediaExtractor}. */
final class MediaExtractorTrackInspector {

    private MediaExtractorTrackInspector() {}

    /** Returns the first audio track's properties, or {@code null} when the file has no audio track. */
    static AudioTrackInfo inspect(File file) throws IOException {
        MediaExtractor extractor = new MediaExtractor();
        try {
            extractor.setDataSource(file.getAbsolutePath());
            for (int index = 0; index < extractor.getTrackCount(); index++) {
                MediaFormat format = extractor.getTrackFormat(index);
                String mime = format.containsKey(MediaFormat.KEY_MIME) ? format.getString(MediaFormat.KEY_MIME) : null;
                if (mime != null && mime.startsWith("audio/")) {
                    return new AudioTrackInfo(
                        mime,
                        integerOrNull(format, MediaFormat.KEY_SAMPLE_RATE),
                        integerOrNull(format, MediaFormat.KEY_CHANNEL_COUNT),
                        integerOrNull(format, MediaFormat.KEY_AAC_PROFILE)
                    );
                }
            }
            return null;
        } finally {
            extractor.release();
        }
    }

    private static Integer integerOrNull(MediaFormat format, String key) {
        return format.containsKey(key) ? format.getInteger(key) : null;
    }
}
