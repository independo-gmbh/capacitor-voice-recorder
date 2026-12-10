package app.independo.capacitorvoicerecorder;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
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
        setService(plugin, new FixedRecordDataService(new RecordData(null, 1000, "audio/aac", "aac", "file:///x.aac")));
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
        setService(plugin, new FixedRecordDataService(new RecordData("BASE64", 1000, "audio/aac", "aac", null)));
        PluginCall call = mock(PluginCall.class);

        plugin.stopRecording(call);

        verify(call).resolve(
            argThat((JSObject response) -> {
                JSObject value = response.getJSObject("value");
                return value != null && "BASE64".equals(value.optString("recordDataBase64")) && !value.has("uri");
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
}
