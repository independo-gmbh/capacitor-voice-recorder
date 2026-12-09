package app.independo.capacitorvoicerecorder.adapters;

import app.independo.capacitorvoicerecorder.core.RecordData;
import com.getcapacitor.JSObject;

/** Maps internal record data into the JS payload of stopRecording(). */
public final class RecordDataMapper {

    private RecordDataMapper() {}

    /**
     * Converts record data to the payload shape: duration, MIME type, file extension, and exactly one of
     * {@code uri} or {@code recordDataBase64}. Empty or null values are omitted.
     */
    public static JSObject toJSObject(RecordData recordData) {
        JSObject payload = new JSObject();
        payload.put("msDuration", recordData.getMsDuration());
        payload.put("mimeType", recordData.getMimeType());
        payload.put("fileExtension", recordData.getFileExtension());

        String uri = recordData.getUri();
        String recordDataBase64 = recordData.getRecordDataBase64();
        if (uri != null && !uri.isEmpty()) {
            payload.put("uri", uri);
        } else if (recordDataBase64 != null && !recordDataBase64.isEmpty()) {
            payload.put("recordDataBase64", recordDataBase64);
        }

        return payload;
    }
}
