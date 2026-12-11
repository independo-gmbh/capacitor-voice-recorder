package app.independo.capacitorvoicerecorder.service;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import app.independo.capacitorvoicerecorder.core.AudioTrackInfo;
import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import java.io.File;
import java.nio.file.Files;
import org.junit.Test;

public class VoiceRecorderServiceStopTest {

    @Test
    public void stopRecordingThrowsWhenNotStarted() {
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(
            VoiceRecorderServiceFixtures.createPlatform(),
            () -> true
        );

        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.RECORDING_HAS_NOT_STARTED, exception.getCode());
    }

    @Test
    public void stopRecordingThrowsWhenOutputFileMissing() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.recorder.outputFile = null;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.FAILED_TO_FETCH_RECORDING, exception.getCode());
    }

    @Test
    public void stopRecordingReturnsBase64AndDeletesFileForInlineRecording() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.base64Payload = "BASE64";
        platform.durationMs = 1500;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertEquals("BASE64", data.getRecordDataBase64());
        assertEquals("audio/aac", data.getMimeType());
        assertEquals("aac", data.getFileExtension());
        assertEquals(1500, data.getMsDuration());
        assertNull(data.getUri());
        assertTrue(platform.readFileCalled);
        assertFalse(platform.toUriCalled);
        assertTrue(platform.recorder.deleteCalled);
    }

    @Test
    public void stopRecordingReturnsUriWhenDirectoryProvided() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.uri = "file:///tmp/recording.aac";
        platform.durationMs = 2000;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions("CACHE", null), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertNull(data.getRecordDataBase64());
        assertEquals("file:///tmp/recording.aac", data.getUri());
        assertEquals("aac", data.getFileExtension());
        assertFalse(platform.readFileCalled);
        assertTrue(platform.toUriCalled);
        assertFalse(platform.recorder.deleteCalled);
    }

    @Test
    public void stopRecordingThrowsWhenPayloadIsEmpty() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.base64Payload = null;
        platform.durationMs = 1200;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.EMPTY_RECORDING, exception.getCode());
    }

    @Test
    public void stopRecordingThrowsWhenBase64IsEmptyString() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.base64Payload = "";
        platform.durationMs = 1200;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.EMPTY_RECORDING, exception.getCode());
    }

    @Test
    public void stopRecordingThrowsWhenDurationIsInvalid() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.base64Payload = "BASE64";
        platform.durationMs = -1;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.EMPTY_RECORDING, exception.getCode());
    }

    @Test
    public void stopRecordingWrapsUnexpectedExceptions() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.readThrows = true;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(
            VoiceRecorderServiceException.class,
            service::stopRecording
        );

        assertEquals(ErrorCodes.FAILED_TO_FETCH_RECORDING, exception.getCode());
    }

    @Test
    public void stopRecordingReportsMp4ForAnM4aRecording() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null, RecordingFormat.M4A), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertEquals("audio/mp4", data.getMimeType());
        assertEquals("m4a", data.getFileExtension());
    }

    @Test
    public void stopRecordingReportsTheTrackMetadataAndFileSize() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        File file = new File("build/tmp/metadata-recording.m4a");
        file.getParentFile().mkdirs();
        Files.write(file.toPath(), new byte[8000]);
        platform.recorder.outputFile = file;
        platform.durationMs = 1000;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions("CACHE", null, RecordingFormat.M4A), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertEquals("mp4a.40.2", data.getMetadata().codecs());
        assertEquals(Integer.valueOf(44100), data.getMetadata().sampleRate());
        assertEquals(Integer.valueOf(1), data.getMetadata().channels());
        assertEquals(8000L, data.getMetadata().sizeBytes());
        assertEquals(Long.valueOf(64000L), data.getMetadata().averageBitrate());
        file.delete();
    }

    @Test
    public void stopRecordingKeepsTheInlineRecordingWhenTheTrackCannotBeRead() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.inspectThrows = true;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null, RecordingFormat.M4A), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertEquals("BASE64", data.getRecordDataBase64());
        assertNull(data.getMetadata().codecs());
        assertNull(data.getMetadata().sampleRate());
        assertNull(data.getMetadata().channels());
        assertTrue(platform.recorder.deleteCalled);
    }

    @Test
    public void stopRecordingFailsWhenAnM4aRecordingHoldsAnotherCodec() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.trackInfo = new AudioTrackInfo("audio/opus", 48000, 1, null);
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null, RecordingFormat.M4A), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(VoiceRecorderServiceException.class, service::stopRecording);

        assertEquals(ErrorCodes.FAILED_TO_FETCH_RECORDING, exception.getCode());
        assertTrue(platform.recorder.deleteCalled);
    }

    @Test
    public void stopRecordingDoesNotCheckTheCodecWithoutARequestedFormat() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.trackInfo = new AudioTrackInfo("audio/opus", 48000, 1, null);
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertEquals("BASE64", data.getRecordDataBase64());
        assertNull(data.getMetadata().codecs());
    }

    @Test
    public void stopRecordingReportsNoBitrateForAZeroDuration() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.durationMs = 0;
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions(null, null), () -> {}, () -> {});
        RecordData data = service.stopRecording();

        assertNull(data.getMetadata().averageBitrate());
    }

    @Test
    public void stopRecordingFailsWhenAnM4aRecordingHoldsHeAac() throws Exception {
        VoiceRecorderServiceFixtures.FakePlatform platform = VoiceRecorderServiceFixtures.createPlatform();
        platform.trackInfo = new AudioTrackInfo("audio/mp4a-latm", 44100, 1, 5);
        VoiceRecorderService service = VoiceRecorderServiceFixtures.createService(platform, () -> true);

        service.startRecording(new RecordOptions("CACHE", null, RecordingFormat.M4A), () -> {}, () -> {});
        VoiceRecorderServiceException exception = assertThrows(VoiceRecorderServiceException.class, service::stopRecording);

        assertEquals(ErrorCodes.FAILED_TO_FETCH_RECORDING, exception.getCode());
        assertTrue(platform.recorder.deleteCalled);
    }
}
