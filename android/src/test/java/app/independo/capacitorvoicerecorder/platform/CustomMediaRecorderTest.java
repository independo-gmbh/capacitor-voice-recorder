package app.independo.capacitorvoicerecorder.platform;

import android.content.Context;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaRecorder;
import app.independo.capacitorvoicerecorder.core.CurrentRecordingStatus;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import java.io.File;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

public class CustomMediaRecorderTest {
    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    private CustomMediaRecorder createRecorder(
        RecordOptions options,
        MediaRecorder mediaRecorder,
        AudioManager audioManager,
        File cacheDir,
        AudioFocusRequest focusRequest
    ) throws Exception {
        Context context = mock(Context.class);
        CustomMediaRecorder.MediaRecorderFactory mediaRecorderFactory = () -> mediaRecorder;
        CustomMediaRecorder.AudioManagerProvider audioManagerProvider = ignored -> audioManager;
        CustomMediaRecorder.DirectoryProvider directoryProvider = new CustomMediaRecorder.DirectoryProvider() {
            @Override
            public File getDocumentsDirectory() {
                return cacheDir;
            }

            @Override
            public File getFilesDir(Context context) {
                return cacheDir;
            }

            @Override
            public File getCacheDir(Context context) {
                return cacheDir;
            }

            @Override
            public File getExternalFilesDir(Context context) {
                return cacheDir;
            }

            @Override
            public File getExternalStorageDirectory() {
                return cacheDir;
            }
        };
        CustomMediaRecorder.AudioFocusRequestFactory audioFocusRequestFactory = ignored -> focusRequest;
        return new CustomMediaRecorder(
            context,
            options,
            mediaRecorderFactory,
            audioManagerProvider,
            directoryProvider,
            audioFocusRequestFactory
        );
    }

    @Test
    public void startRecordingRequestsAudioFocusAndStartsRecorder() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();

        verify(audioManager).requestAudioFocus(focusRequest);
        verify(mediaRecorder).start();
        assertEquals(CurrentRecordingStatus.RECORDING, recorder.getCurrentStatus());
    }

    @Test
    public void stopRecordingReleasesRecorderAndAbandonsFocus() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-stop");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();
        recorder.stopRecording();

        verify(mediaRecorder).stop();
        verify(mediaRecorder).release();
        verify(audioManager).abandonAudioFocusRequest(focusRequest);
        assertEquals(CurrentRecordingStatus.NONE, recorder.getCurrentStatus());
    }

    @Test
    public void stopRecordingReleasesRecorderWhenStopThrows() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-stop-fail");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );
        doThrow(new IllegalStateException("stop failed")).when(mediaRecorder).stop();

        recorder.startRecording();
        recorder.stopRecording();

        verify(mediaRecorder).release();
        assertEquals(CurrentRecordingStatus.NONE, recorder.getCurrentStatus());
    }

    @Test
    public void getCurrentAmplitudeReturnsZeroWhenNotRecording() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-amplitude-idle");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        assertEquals(0, recorder.getCurrentAmplitude(), 0);
    }

    @Test
    public void getCurrentAmplitudeNormalizesMaxAmplitude() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        when(mediaRecorder.getMaxAmplitude()).thenReturn(16384);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-amplitude");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();

        assertEquals(16384 / 32767.0, recorder.getCurrentAmplitude(), 0.0001);
    }

    @Test
    public void getCurrentAmplitudeClampsAboveMaximum() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        when(mediaRecorder.getMaxAmplitude()).thenReturn(40000);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-amplitude-clamp");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();

        assertEquals(1, recorder.getCurrentAmplitude(), 0);
    }

    @Test
    public void getCurrentAmplitudeReturnsZeroWhenRecorderThrows() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        when(mediaRecorder.getMaxAmplitude()).thenThrow(new RuntimeException("metering failed"));
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-amplitude-throws");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();

        assertEquals(0, recorder.getCurrentAmplitude(), 0);
    }

    @Test
    public void pauseRecordingUpdatesStatusAndCallsPause() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-pause");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();
        boolean paused = recorder.pauseRecording();

        assertTrue(paused);
        verify(mediaRecorder).pause();
        assertEquals(CurrentRecordingStatus.PAUSED, recorder.getCurrentStatus());
    }

    @Test
    public void resumeRecordingRequestsAudioFocusAndCallsResume() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-resume");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        recorder.startRecording();
        recorder.pauseRecording();
        boolean resumed = recorder.resumeRecording();

        assertTrue(resumed);
        verify(audioManager, times(2)).requestAudioFocus(focusRequest);
        verify(mediaRecorder).resume();
        assertEquals(CurrentRecordingStatus.RECORDING, recorder.getCurrentStatus());
    }

    @Test
    public void onAudioFocusChangeLossPausesAndNotifies() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-focus-loss");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );
        Runnable interruption = mock(Runnable.class);
        recorder.setOnInterruptionBegan(interruption);

        recorder.startRecording();
        recorder.onAudioFocusChange(AudioManager.AUDIOFOCUS_LOSS);

        verify(mediaRecorder).pause();
        verify(interruption).run();
        assertEquals(CurrentRecordingStatus.INTERRUPTED, recorder.getCurrentStatus());
    }

    @Test
    public void audioFocusLossTransientPausesAndNotifies() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-focus-loss-transient");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );
        Runnable interruption = mock(Runnable.class);
        recorder.setOnInterruptionBegan(interruption);

        recorder.startRecording();
        recorder.onAudioFocusChange(AudioManager.AUDIOFOCUS_LOSS_TRANSIENT);

        verify(mediaRecorder).pause();
        verify(interruption).run();
        assertEquals(CurrentRecordingStatus.INTERRUPTED, recorder.getCurrentStatus());
    }

    @Test
    public void onAudioFocusChangeGainNotifiesWhenInterrupted() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-focus-gain");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );
        Runnable interruptionEnded = mock(Runnable.class);
        recorder.setOnInterruptionEnded(interruptionEnded);

        recorder.startRecording();
        recorder.onAudioFocusChange(AudioManager.AUDIOFOCUS_LOSS);
        recorder.onAudioFocusChange(AudioManager.AUDIOFOCUS_GAIN);

        verify(interruptionEnded).run();
        assertEquals(CurrentRecordingStatus.INTERRUPTED, recorder.getCurrentStatus());
    }

    @Test
    public void setRecorderOutputFileUsesSubDirectory() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-output");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions("CACHE", "/voice-tests/"),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        File outputFile = recorder.getOutputFile();
        File parentDir = outputFile.getParentFile();

        assertEquals("voice-tests", parentDir.getName());
        assertTrue(parentDir.exists());
        verify(mediaRecorder).setOutputFile(outputFile.getAbsolutePath());
    }

    @Test
    public void defaultRecordingKeepsAdtsAt96kbpsWithoutSettingChannels() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null),
            mediaRecorder,
            mock(AudioManager.class),
            tempFolder.newFolder("cache-default-format"),
            mock(AudioFocusRequest.class)
        );

        verify(mediaRecorder).setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS);
        verify(mediaRecorder).setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
        verify(mediaRecorder).setAudioEncodingBitRate(96000);
        verify(mediaRecorder).setAudioSamplingRate(44100);
        verify(mediaRecorder, never()).setAudioChannels(anyInt());
        assertTrue(recorder.getOutputFile().getName().endsWith(".aac"));
    }

    @Test
    public void m4aRecordingUsesMonoAacInMp4At64kbps() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null, RecordingFormat.M4A),
            mediaRecorder,
            mock(AudioManager.class),
            tempFolder.newFolder("cache-m4a"),
            mock(AudioFocusRequest.class)
        );

        verify(mediaRecorder).setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
        verify(mediaRecorder).setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
        verify(mediaRecorder).setAudioEncodingBitRate(64000);
        verify(mediaRecorder).setAudioSamplingRate(44100);
        verify(mediaRecorder).setAudioChannels(1);
        assertTrue(recorder.getOutputFile().getName().endsWith(".m4a"));
    }

    @Test
    public void failedPrepareReleasesTheRecorderAndDeletesTheFile() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        doThrow(new java.io.IOException("prepare failed")).when(mediaRecorder).prepare();
        File cacheDir = tempFolder.newFolder("cache-prepare-fail");

        org.junit.Assert.assertThrows(
            java.io.IOException.class,
            () -> createRecorder(
                new RecordOptions(null, null, RecordingFormat.M4A),
                mediaRecorder,
                mock(AudioManager.class),
                cacheDir,
                mock(AudioFocusRequest.class)
            )
        );

        verify(mediaRecorder).release();
        assertEquals(0, cacheDir.listFiles().length);

        CustomMediaRecorder retry = createRecorder(
            new RecordOptions(null, null),
            mock(MediaRecorder.class),
            mock(AudioManager.class),
            cacheDir,
            mock(AudioFocusRequest.class)
        );
        retry.startRecording();
        assertEquals(CurrentRecordingStatus.RECORDING, retry.getCurrentStatus());
    }

    @Test
    public void failedStartAbandonsFocusReleasesTheRecorderAndDeletesTheFile() throws Exception {
        MediaRecorder mediaRecorder = mock(MediaRecorder.class);
        doThrow(new IllegalStateException("start failed")).when(mediaRecorder).start();
        AudioManager audioManager = mock(AudioManager.class);
        AudioFocusRequest focusRequest = mock(AudioFocusRequest.class);
        File cacheDir = tempFolder.newFolder("cache-start-fail");
        CustomMediaRecorder recorder = createRecorder(
            new RecordOptions(null, null, RecordingFormat.M4A),
            mediaRecorder,
            audioManager,
            cacheDir,
            focusRequest
        );

        org.junit.Assert.assertThrows(IllegalStateException.class, recorder::startRecording);

        verify(audioManager).abandonAudioFocusRequest(focusRequest);
        verify(mediaRecorder).release();
        assertEquals(0, cacheDir.listFiles().length);
        assertEquals(CurrentRecordingStatus.NONE, recorder.getCurrentStatus());
    }
}
