package app.independo.capacitorvoicerecorder.adapters;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import app.independo.capacitorvoicerecorder.core.RecordData;
import com.getcapacitor.JSObject;
import org.junit.Test;

public class RecordDataMapperTest {

    @Test
    public void toJSObjectPrefersUriOverBase64() {
        RecordData recordData = new RecordData("BASE64", 1200, "audio/aac", "file:///tmp/recording.aac");

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertTrue(result.has("uri"));
        assertEquals("file:///tmp/recording.aac", result.optString("uri"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("recordDataBase64"));
    }

    @Test
    public void toJSObjectUsesBase64WhenUriMissing() {
        RecordData recordData = new RecordData("BASE64", 1200, "audio/aac", null);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertTrue(result.has("recordDataBase64"));
        assertEquals("BASE64", result.optString("recordDataBase64"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("uri"));
    }

    @Test
    public void toJSObjectOmitsEmptyBase64() {
        RecordData recordData = new RecordData("", 1200, "audio/aac", null);

        JSObject result = RecordDataMapper.toJSObject(recordData);

        assertFalse(result.has("recordDataBase64"));
        assertEquals("aac", result.optString("fileExtension"));
        assertFalse(result.has("uri"));
    }
}
