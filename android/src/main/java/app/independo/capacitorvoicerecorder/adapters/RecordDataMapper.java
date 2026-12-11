package app.independo.capacitorvoicerecorder.adapters;

import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.RecordingMetadata;
import com.getcapacitor.JSObject;
import org.json.JSONObject;

/** Maps internal record data into the JS payload of stopRecording(). */
public final class RecordDataMapper {

    private RecordDataMapper() {}

    /**
     * Converts record data to the payload shape: duration, MIME type, file extension, and exactly one of
     * {@code uri} or {@code recordDataBase64}. Empty or null values of those are omitted. The metadata fields are
     * always present; an unknown value is JSON {@code null}.
     */
    public static JSObject toJSObject(RecordData recordData) {
        JSObject payload = new JSObject();
        payload.put("msDuration", recordData.getMsDuration());
        payload.put("mimeType", recordData.getMimeType());
        payload.put("fileExtension", recordData.getFileExtension());

        RecordingMetadata metadata = recordData.getMetadata();
        // JSONObject.put(key, null) removes the key, so unknown values are written as JSONObject.NULL.
        payload.put("codecs", orNull(metadata.codecs()));
        payload.put("sampleRate", orNull(metadata.sampleRate()));
        payload.put("channels", orNull(metadata.channels()));
        payload.put("averageBitrate", orNull(metadata.averageBitrate()));
        payload.put("sizeBytes", metadata.sizeBytes());

        String uri = recordData.getUri();
        String recordDataBase64 = recordData.getRecordDataBase64();
        if (uri != null && !uri.isEmpty()) {
            payload.put("uri", uri);
        } else if (recordDataBase64 != null && !recordDataBase64.isEmpty()) {
            payload.put("recordDataBase64", recordDataBase64);
        }

        return payload;
    }

    private static Object orNull(Object value) {
        return value != null ? value : JSONObject.NULL;
    }
}
