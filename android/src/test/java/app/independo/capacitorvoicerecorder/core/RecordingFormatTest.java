package app.independo.capacitorvoicerecorder.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import android.media.MediaRecorder;
import org.junit.Test;

public class RecordingFormatTest {

    @Test
    public void parseReturnsM4aForItsValue() {
        assertEquals(RecordingFormat.M4A, RecordingFormat.parse("m4a"));
        assertEquals("m4a", RecordingFormat.M4A.value());
    }

    @Test
    public void parseReturnsNullWhenAbsent() {
        assertNull(RecordingFormat.parse(null));
    }

    @Test
    public void parseRejectsUnknownValuesCaseSensitively() {
        assertThrows(IllegalArgumentException.class, () -> RecordingFormat.parse("M4A"));
        assertThrows(IllegalArgumentException.class, () -> RecordingFormat.parse("mp3"));
        assertThrows(IllegalArgumentException.class, () -> RecordingFormat.parse(""));
    }

    @Test
    public void defaultOutputSpecKeepsTheAdtsSettings() {
        OutputSpec spec = OutputSpec.forFormat(null);

        assertEquals(MediaRecorder.OutputFormat.AAC_ADTS, spec.outputFormat());
        assertEquals(MediaRecorder.AudioEncoder.AAC, spec.audioEncoder());
        assertEquals(96000, spec.bitRate());
        assertEquals(44100, spec.sampleRate());
        assertNull(spec.channels());
        assertEquals("audio/aac", spec.mimeType());
        assertEquals("aac", spec.fileExtension());
    }

    @Test
    public void m4aOutputSpecRecordsMonoAacInMp4() {
        OutputSpec spec = OutputSpec.forFormat(RecordingFormat.M4A);

        assertEquals(MediaRecorder.OutputFormat.MPEG_4, spec.outputFormat());
        assertEquals(MediaRecorder.AudioEncoder.AAC, spec.audioEncoder());
        assertEquals(64000, spec.bitRate());
        assertEquals(44100, spec.sampleRate());
        assertEquals(Integer.valueOf(1), spec.channels());
        assertEquals("audio/mp4", spec.mimeType());
        assertEquals("m4a", spec.fileExtension());
    }
}
