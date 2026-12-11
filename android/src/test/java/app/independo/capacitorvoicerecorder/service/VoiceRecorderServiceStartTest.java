package app.independo.capacitorvoicerecorder.service;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import app.independo.capacitorvoicerecorder.core.CurrentRecordingStatus;
import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class VoiceRecorderServiceStartTest {

    @Test
    public void startRecordingThrowsWhenDeviceCannotRecord() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.canDeviceVoiceRecord = false;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.DEVICE_CANNOT_VOICE_RECORD, exception.getCode());
    }

    @Test
    public void startRecordingThrowsWhenPermissionMissing() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> false);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.MISSING_PERMISSION, exception.getCode());
    }

    @Test
    public void startRecordingThrowsWhenMicrophoneInUse() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.microphoneOccupied = true;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.MICROPHONE_BEING_USED, exception.getCode());
    }

    @Test
    public void startRecordingThrowsWhenAlreadyRecording() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.ALREADY_RECORDING, exception.getCode());
    }

    @Test
    public void startRecordingThrowsWhenRecorderCreationFails() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.createThrows = true;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.FAILED_TO_RECORD, exception.getCode());
    }

    @Test
    public void startRecordingThrowsWhenRecorderStartFails() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.recorder.startThrows = true;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.FAILED_TO_RECORD, exception.getCode());
    }

    @Test
    public void startRecordingSetsInterruptionCallbacks() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});

        assertNotNull(platform.recorder.onInterruptionBegan);
        assertNotNull(platform.recorder.onInterruptionEnded);
    }

    @Test
    public void startRecordingUpdatesStatus() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});

        assertEquals(CurrentRecordingStatus.RECORDING, service.getCurrentStatus());
    }

    @Test
    public void startRecordingThrowsFormatNotSupportedBeforeCreatingARecorder() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.formatSupported = false;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> false);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null, RecordingFormat.M4A), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.FORMAT_NOT_SUPPORTED, exception.getCode());
        assertNull(platform.recorder.options);
        assertEquals(CurrentRecordingStatus.NONE, service.getCurrentStatus());
    }

    @Test
    public void startRecordingReportsDeviceCannotRecordBeforeFormatNotSupported() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.canDeviceVoiceRecord = false;
        platform.formatSupported = false;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            () -> service.startRecording(new RecordOptions(null, null, RecordingFormat.M4A), () -> {}, () -> {})
        );

        assertEquals(ErrorCodes.DEVICE_CANNOT_VOICE_RECORD, exception.getCode());
    }

    @Test
    public void startRecordingIgnoresFormatSupportWithoutAFormat() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.formatSupported = false;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});

        assertEquals(CurrentRecordingStatus.RECORDING, service.getCurrentStatus());
    }

    @Test
    public void getSupportedFormatsListsM4aWhenTheEncoderExists() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> false);

        assertEquals(List.of(RecordingFormat.M4A), service.getSupportedFormats());
    }

    @Test
    public void getSupportedFormatsIsEmptyWhenTheEncoderOrDeviceIsMissing() {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        platform.formatSupported = false;
        assertEquals(Collections.emptyList(), service.getSupportedFormats());

        platform.formatSupported = true;
        platform.canDeviceVoiceRecord = false;
        assertEquals(Collections.emptyList(), service.getSupportedFormats());
    }
}
