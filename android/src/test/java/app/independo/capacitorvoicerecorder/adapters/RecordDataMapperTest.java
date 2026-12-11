package app.independo.capacitorvoicerecorder.adapters;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.RecordingMetadata;
import com.getcapacitor.JSObject;
import org.junit.Test;

public class RecordDataMapperTest {

    private static final RecordingMetadata UNKNOWN = new RecordingMetadata(null, null, null, null, 4L);

    @Test
    public void toJSObjectPrefersUriOverBase64() {
        RecordData recordData = new RecordData("BASE64", 1200, "audio/aac", "file:///tmp/recording.aac", UNKNOWN);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertTrue(result.has("uri"));
        assertEquals("file:///tmp/recording.aac", result.optString("uri"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("recordDataBase64"));
    }

    @Test
    public void toJSObjectUsesBase64WhenUriMissing() {
        RecordData recordData = new RecordData("BASE64", 1200, "audio/aac", null, UNKNOWN);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertTrue(result.has("recordDataBase64"));
        assertEquals("BASE64", result.optString("recordDataBase64"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("uri"));
    }

    @Test
    public void toJSObjectOmitsEmptyBase64() {
        RecordData recordData = new RecordData("", 1200, "audio/aac", null, UNKNOWN);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertFalse(result.has("recordDataBase64"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("uri"));
    }

    @Test
    public void toJSObjectWritesMetadataFlat() throws Exception {
        RecordingMetadata metadata = new RecordingMetadata("mp4a.40.2", 44100, 1, 64000L, 8000L);
        RecordData recordData = new RecordData("BASE64", 1000, "audio/mp4", "m4a", null, metadata);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertEquals("mp4a.40.2", result.getString("codecs"));
        assertEquals(44100, result.getInt("sampleRate"));
        assertEquals(1, result.getInt("channels"));
        assertEquals(64000L, result.getLong("averageBitrate"));
        assertEquals(8000L, result.getLong("sizeBytes"));
    }

    @Test
    public void toJSObjectKeepsUnknownMetadataAsNull() throws Exception {
        RecordData recordData = new RecordData("BASE64", 0, "audio/aac", "aac", null, UNKNOWN);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        for (String key : new String[] { "codecs", "sampleRate", "channels", "averageBitrate" }) {
            assertTrue(key, result.has(key));
            assertTrue(key, result.isNull(key));
        }
        assertEquals(4L, result.getLong("sizeBytes"));
    }
}
