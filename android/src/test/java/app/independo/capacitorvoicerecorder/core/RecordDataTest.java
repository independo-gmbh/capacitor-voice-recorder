package app.independo.capacitorvoicerecorder.core;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class RecordDataTest {

    @Test
    public void infersFileExtensionFromUri() {
        RecordData recordData = new RecordData(null, 1200, "audio/aac", "file:///tmp/recording.M4A", new RecordingMetadata(null, null, null, null, 4L));

        assertEquals("m4a", recordData.getFileExtension());
    }

    @Test
    public void infersFileExtensionFromMimeTypeWithoutUri() {
        RecordData recordData = new RecordData("BASE64", 100, "audio/aac", null, new RecordingMetadata(null, null, null, null, 4L));

        assertEquals("aac", recordData.getFileExtension());
    }
}
