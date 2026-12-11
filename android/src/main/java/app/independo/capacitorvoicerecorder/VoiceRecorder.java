package app.independo.capacitorvoicerecorder;

import android.Manifest;
import app.independo.capacitorvoicerecorder.adapters.PermissionChecker;
import app.independo.capacitorvoicerecorder.adapters.RecordDataMapper;
import app.independo.capacitorvoicerecorder.adapters.RecorderPlatform;
import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import app.independo.capacitorvoicerecorder.core.ResponseGenerator;
import app.independo.capacitorvoicerecorder.platform.DefaultRecorderPlatform;
import app.independo.capacitorvoicerecorder.service.VoiceRecorderService;
import app.independo.capacitorvoicerecorder.service.VoiceRecorderServiceException;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "VoiceRecorder",
    permissions = { @Permission(alias = VoiceRecorder.RECORD_AUDIO_ALIAS, strings = { Manifest.permission.RECORD_AUDIO }) }
)
/** Capacitor bridge for the VoiceRecorder plugin. */
public class VoiceRecorder extends Plugin {

    /** Permission alias used by the Capacitor permission API. */
    static final String RECORD_AUDIO_ALIAS = "voice recording";
    /** Service layer that owns recording flows and validation. */
    private VoiceRecorderService service;

    @Override
    public void load() {
        super.load();
        RecorderPlatform platform = new DefaultRecorderPlatform(getContext());
        PermissionChecker permissionChecker = this::doesUserGaveAudioRecordingPermission;
        service = new VoiceRecorderService(platform, permissionChecker);
    }

    /** Checks whether the device can record audio. */
    @PluginMethod
    public void canDeviceVoiceRecord(PluginCall call) {
        call.resolve(ResponseGenerator.fromBoolean(service.canDeviceVoiceRecord()));
    }

    /** Requests microphone permission or returns success if already granted. */
    @PluginMethod
    public void requestAudioRecordingPermission(PluginCall call) {
        if (service.hasAudioRecordingPermission()) {
            call.resolve(ResponseGenerator.successResponse());
        } else {
            requestPermissionForAlias(RECORD_AUDIO_ALIAS, call, "recordAudioPermissionCallback");
        }
    }

    /** Forwards permission results back to the JS call. */
    @PermissionCallback
    private void recordAudioPermissionCallback(PluginCall call) {
        this.hasAudioRecordingPermission(call);
    }

    /** Returns whether the app has microphone permission. */
    @PluginMethod
    public void hasAudioRecordingPermission(PluginCall call) {
        call.resolve(ResponseGenerator.fromBoolean(service.hasAudioRecordingPermission()));
    }

    /** Starts a recording session. */
    @PluginMethod
    public void startRecording(PluginCall call) {
        RecordingFormat format;
        try {
            format = parseFormat(call);
        } catch (IllegalArgumentException exp) {
            call.reject(ErrorCodes.FORMAT_NOT_SUPPORTED, ErrorCodes.FORMAT_NOT_SUPPORTED, exp);
            return;
        }
        try {
            String directory = call.getString("directory");
            String subDirectory = call.getString("subDirectory");
            RecordOptions options = new RecordOptions(directory, subDirectory, format);
            service.startRecording(
                options,
                () -> notifyListeners("voiceRecordingInterrupted", null),
                () -> notifyListeners("voiceRecordingInterruptionEnded", null)
            );
            call.resolve(ResponseGenerator.successResponse());
        } catch (VoiceRecorderServiceException exp) {
            call.reject(exp.getCode(), exp.getCode(), exp);
        }
    }

    /** Stops recording and returns the recording payload. */
    @PluginMethod
    public void stopRecording(PluginCall call) {
        try {
            RecordData recordData = service.stopRecording();
            call.resolve(ResponseGenerator.dataResponse(RecordDataMapper.toJSObject(recordData)));
        } catch (VoiceRecorderServiceException exp) {
            call.reject(exp.getCode(), exp.getCode(), exp);
        }
    }

    /** Pauses an active recording session if supported. */
    @PluginMethod
    public void pauseRecording(PluginCall call) {
        try {
            call.resolve(ResponseGenerator.fromBoolean(service.pauseRecording()));
        } catch (VoiceRecorderServiceException exception) {
            call.reject(exception.getCode(), exception.getCode(), exception);
        }
    }

    /** Resumes a paused recording session if supported. */
    @PluginMethod
    public void resumeRecording(PluginCall call) {
        try {
            call.resolve(ResponseGenerator.fromBoolean(service.resumeRecording()));
        } catch (VoiceRecorderServiceException exception) {
            call.reject(exception.getCode(), exception.getCode(), exception);
        }
    }

    /** Returns the current recording status. */
    @PluginMethod
    public void getCurrentStatus(PluginCall call) {
        call.resolve(ResponseGenerator.statusResponse(service.getCurrentStatus()));
    }

    /** Returns the current input amplitude. */
    @PluginMethod
    public void getCurrentAmplitude(PluginCall call) {
        call.resolve(ResponseGenerator.dataResponse(service.getCurrentAmplitude()));
    }

    /** Lists the formats that {@code startRecording} can be asked to produce. */
    @PluginMethod
    public void getSupportedFormats(PluginCall call) {
        JSArray formats = new JSArray();
        for (RecordingFormat format : service.getSupportedFormats()) {
            formats.put(format.value());
        }
        JSObject result = new JSObject();
        result.put("formats", formats);
        call.resolve(result);
    }

    /**
     * Reads the {@code format} option. {@code getString} returns null for a value that is not a string, so such a
     * value is rejected here instead of silently recording the default format.
     */
    private static RecordingFormat parseFormat(PluginCall call) {
        JSObject data = call.getData();
        if (data != null && data.has("format") && !data.isNull("format") && !(data.opt("format") instanceof String)) {
            throw new IllegalArgumentException("The format option must be a string.");
        }
        return RecordingFormat.parse(call.getString("format"));
    }

    /** Checks whether the app has the RECORD_AUDIO permission. */
    private boolean doesUserGaveAudioRecordingPermission() {
        return getPermissionState(VoiceRecorder.RECORD_AUDIO_ALIAS).equals(PermissionState.GRANTED);
    }
}
