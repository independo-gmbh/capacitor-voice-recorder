package app.independo.capacitorvoicerecorder;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import app.independo.capacitorvoicerecorder.core.RecordingMetadata;
import java.util.List;
import org.json.JSONArray;
import app.independo.capacitorvoicerecorder.service.VoiceRecorderService;
import app.independo.capacitorvoicerecorder.service.VoiceRecorderServiceException;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.lang.reflect.Field;
import org.junit.Test;

public class VoiceRecorderTest {

    @Test
    public void getCurrentAmplitudeResolvesServiceValue() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        setService(plugin, new FixedAmplitudeService(0.42));
        PluginCall call = mock(PluginCall.class);

        plugin.getCurrentAmplitude(call);

        verify(call).resolve(argThat((JSObject response) -> response.optDouble("value") == 0.42));
    }

    @Test
    public void startRecordingRejectsWithCanonicalCodeAsMessage() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        setService(plugin, new FailingStartService(ErrorCodes.DEVICE_CANNOT_VOICE_RECORD));
        PluginCall call = mock(PluginCall.class);

        plugin.startRecording(call);

        verify(call).reject(eq("DEVICE_CANNOT_VOICE_RECORD"), eq("DEVICE_CANNOT_VOICE_RECORD"), any(Exception.class));
    }

    @Test
    public void stopRecordingResolvesUriWithoutBase64() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        setService(plugin, new FixedRecordDataService(new RecordData(null, 1000, "audio/aac", "aac", "file:///x.aac", new RecordingMetadata(null, null, null, null, 4L))));
        PluginCall call = mock(PluginCall.class);

        plugin.stopRecording(call);

        verify(call).resolve(
            argThat((JSObject response) -> {
                JSObject value = response.getJSObject("value");
                return value != null && "file:///x.aac".equals(value.optString("uri")) && !value.has("recordDataBase64");
            })
        );
    }

    @Test
    public void stopRecordingResolvesBase64WithoutUri() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        setService(plugin, new FixedRecordDataService(new RecordData("BASE64", 1000, "audio/aac", "aac", null, new RecordingMetadata(null, null, null, null, 4L))));
        PluginCall call = mock(PluginCall.class);

        plugin.stopRecording(call);

        verify(call).resolve(
            argThat((JSObject response) -> {
                JSObject value = response.getJSObject("value");
                return value != null && "BASE64".equals(value.optString("recordDataBase64")) && !value.has("uri");
            })
        );
    }

    @Test
    public void startRecordingRejectsAnUnknownFormatWithoutCallingTheService() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        RecordingOptionsService service = new RecordingOptionsService();
        setService(plugin, service);
        PluginCall call = mock(PluginCall.class);
        when(call.getString("format")).thenReturn("mp3");

        plugin.startRecording(call);

        verify(call).reject(eq("FORMAT_NOT_SUPPORTED"), eq("FORMAT_NOT_SUPPORTED"), any(Exception.class));
        verify(call, never()).resolve(any());
        org.junit.Assert.assertNull(service.options);
    }

    @Test
    public void startRecordingRejectsAFormatThatIsNotAString() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        RecordingOptionsService service = new RecordingOptionsService();
        setService(plugin, service);
        PluginCall call = mock(PluginCall.class);
        JSObject data = new JSObject();
        data.put("format", 1);
        when(call.getData()).thenReturn(data);

        plugin.startRecording(call);

        verify(call).reject(eq("FORMAT_NOT_SUPPORTED"), eq("FORMAT_NOT_SUPPORTED"), any(Exception.class));
        org.junit.Assert.assertNull(service.options);
    }

    @Test
    public void startRecordingPassesTheParsedFormat() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        RecordingOptionsService service = new RecordingOptionsService();
        setService(plugin, service);
        PluginCall call = mock(PluginCall.class);
        when(call.getString("format")).thenReturn("m4a");

        plugin.startRecording(call);

        org.junit.Assert.assertEquals(RecordingFormat.M4A, service.options.format());
    }

    @Test
    public void getSupportedFormatsResolvesTheFormatValues() throws Exception {
        VoiceRecorder plugin = new VoiceRecorder();
        setService(plugin, new FixedFormatsService(List.of(RecordingFormat.M4A)));
        PluginCall call = mock(PluginCall.class);

        plugin.getSupportedFormats(call);

        verify(call).resolve(
            argThat((JSObject response) -> {
                JSONArray formats = response.optJSONArray("formats");
                return formats != null && formats.length() == 1 && "m4a".equals(formats.optString(0));
            })
        );
    }

    private static void setService(VoiceRecorder plugin, VoiceRecorderService service) throws Exception {
        Field serviceField = VoiceRecorder.class.getDeclaredField("service");
        serviceField.setAccessible(true);
        serviceField.set(plugin, service);
    }

    private static final class FixedAmplitudeService extends VoiceRecorderService {
        private final double amplitude;

        FixedAmplitudeService(double amplitude) {
            super(null, null);
            this.amplitude = amplitude;
        }

        @Override
        public double getCurrentAmplitude() {
            return amplitude;
        }
    }

    private static final class FailingStartService extends VoiceRecorderService {
        private final String code;

        FailingStartService(String code) {
            super(null, null);
            this.code = code;
        }

        @Override
        public void startRecording(RecordOptions options, Runnable onInterruptionBegan, Runnable onInterruptionEnded)
            throws VoiceRecorderServiceException {
            throw new VoiceRecorderServiceException(code);
        }
    }

    private static final class FixedRecordDataService extends VoiceRecorderService {
        private final RecordData recordData;

        FixedRecordDataService(RecordData recordData) {
            super(null, null);
            this.recordData = recordData;
        }

        @Override
        public RecordData stopRecording() {
            return recordData;
        }
    }

    private static final class RecordingOptionsService extends VoiceRecorderService {
        RecordOptions options;

        RecordingOptionsService() {
            super(null, null);
        }

        @Override
        public void startRecording(RecordOptions options, Runnable onInterruptionBegan, Runnable onInterruptionEnded) {
            this.options = options;
        }
    }

    private static final class FixedFormatsService extends VoiceRecorderService {
        private final List<RecordingFormat> formats;

        FixedFormatsService(List<RecordingFormat> formats) {
            super(null, null);
            this.formats = formats;
        }

        @Override
        public List<RecordingFormat> getSupportedFormats() {
            return formats;
        }
    }
}
