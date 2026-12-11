package app.independo.capacitorvoicerecorder.platform;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaRecorder;
import android.os.Environment;
import app.independo.capacitorvoicerecorder.adapters.RecorderAdapter;
import app.independo.capacitorvoicerecorder.core.CurrentRecordingStatus;
import app.independo.capacitorvoicerecorder.core.OutputSpec;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import java.io.File;
import java.io.IOException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** MediaRecorder wrapper that manages audio focus and interruptions. */
public class CustomMediaRecorder implements AudioManager.OnAudioFocusChangeListener, RecorderAdapter {

    /** Maximum amplitude value reported by Android MediaRecorder.getMaxAmplitude(). */
    private static final double MAX_MEDIA_RECORDER_AMPLITUDE = 32767.0;

    interface MediaRecorderFactory {
        MediaRecorder create();
    }

    interface AudioManagerProvider {
        AudioManager getAudioManager(Context context);
    }

    interface DirectoryProvider {
        File getDocumentsDirectory();

        File getFilesDir(Context context);

        File getCacheDir(Context context);

        File getExternalFilesDir(Context context);

        File getExternalStorageDirectory();
    }

    interface AudioFocusRequestFactory {
        AudioFocusRequest create(AudioManager.OnAudioFocusChangeListener listener);
    }

    private static final class DefaultMediaRecorderFactory implements MediaRecorderFactory {
        @Override
        public MediaRecorder create() {
            return new MediaRecorder();
        }
    }

    private static final class DefaultAudioManagerProvider implements AudioManagerProvider {
        @Override
        public AudioManager getAudioManager(Context context) {
            return (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        }
    }

    private static final class DefaultDirectoryProvider implements DirectoryProvider {
        @Override
        public File getDocumentsDirectory() {
            return Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
        }

        @Override
        public File getFilesDir(Context context) {
            return context.getFilesDir();
        }

        @Override
        public File getCacheDir(Context context) {
            return context.getCacheDir();
        }

        @Override
        public File getExternalFilesDir(Context context) {
            return context.getExternalFilesDir(null);
        }

        @Override
        public File getExternalStorageDirectory() {
            return Environment.getExternalStorageDirectory();
        }
    }

    private static final class DefaultAudioFocusRequestFactory implements AudioFocusRequestFactory {
        @Override
        public AudioFocusRequest create(AudioManager.OnAudioFocusChangeListener listener) {
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();

            return new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(audioAttributes)
                .setOnAudioFocusChangeListener(listener)
                .build();
        }
    }

    /** Android context for file paths and system services. */
    private final Context context;
    /** Recording options passed from the service layer. */
    private final RecordOptions options;
    /** Factory for MediaRecorder instances. */
    private final MediaRecorderFactory mediaRecorderFactory;
    /** Directory provider for file output. */
    private final DirectoryProvider directoryProvider;
    /** Audio focus request factory. */
    private final AudioFocusRequestFactory audioFocusRequestFactory;
    /** Active MediaRecorder instance for the session. */
    private MediaRecorder mediaRecorder;
    /** Output file for the current recording session. */
    private File outputFile;
    /** Current session status tracked locally. */
    private CurrentRecordingStatus currentRecordingStatus = CurrentRecordingStatus.NONE;
    /** Audio manager for focus changes. */
    private AudioManager audioManager;
    /** Active audio focus request, held so it can be abandoned. */
    private AudioFocusRequest audioFocusRequest;
    /** Callback invoked when an interruption begins. */
    private Runnable onInterruptionBegan;
    /** Callback invoked when an interruption ends. */
    private Runnable onInterruptionEnded;

    public CustomMediaRecorder(Context context, RecordOptions options) throws IOException {
        this(
            context,
            options,
            new DefaultMediaRecorderFactory(),
            new DefaultAudioManagerProvider(),
            new DefaultDirectoryProvider(),
            new DefaultAudioFocusRequestFactory()
        );
    }

    CustomMediaRecorder(
        Context context,
        RecordOptions options,
        MediaRecorderFactory mediaRecorderFactory,
        AudioManagerProvider audioManagerProvider,
        DirectoryProvider directoryProvider,
        AudioFocusRequestFactory audioFocusRequestFactory
    ) throws IOException {
        this.context = context;
        this.options = options;
        this.mediaRecorderFactory = mediaRecorderFactory;
        this.directoryProvider = directoryProvider;
        this.audioFocusRequestFactory = audioFocusRequestFactory;
        this.audioManager = audioManagerProvider.getAudioManager(context);
        generateMediaRecorder();
    }

    /** Sets the callback for interruption begin events. */
    public void setOnInterruptionBegan(Runnable callback) {
        this.onInterruptionBegan = callback;
    }

    /** Sets the callback for interruption end events. */
    public void setOnInterruptionEnded(Runnable callback) {
        this.onInterruptionEnded = callback;
    }

    /** Configures the MediaRecorder with audio settings. */
    private void generateMediaRecorder() throws IOException {
        OutputSpec spec = OutputSpec.forFormat(options.format());
        mediaRecorder = mediaRecorderFactory.create();
        try {
            mediaRecorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            mediaRecorder.setOutputFormat(spec.outputFormat());
            mediaRecorder.setAudioEncoder(spec.audioEncoder());
            mediaRecorder.setAudioEncodingBitRate(spec.bitRate());
            mediaRecorder.setAudioSamplingRate(spec.sampleRate());
            if (spec.channels() != null) {
                mediaRecorder.setAudioChannels(spec.channels());
            }
            setRecorderOutputFile("." + spec.fileExtension());
            mediaRecorder.prepare();
        } catch (IOException | RuntimeException exp) {
            // The caller never gets this recorder, so nothing else would release it or delete its file.
            releaseAfterFailure();
            throw exp;
        }
    }

    /** Releases the native recorder and deletes the incomplete output file after a failed setup or start. */
    private void releaseAfterFailure() {
        if (mediaRecorder != null) {
            try {
                mediaRecorder.release();
            } catch (RuntimeException ignore) {
                // Releasing is best effort; the recorder is discarded either way.
            }
            mediaRecorder = null;
        }
        if (outputFile != null) {
            outputFile.delete();
        }
        currentRecordingStatus = CurrentRecordingStatus.NONE;
    }

    /** Picks a directory and allocates the output file for this session, ending in {@code suffix}. */
    private void setRecorderOutputFile(String suffix) throws IOException {
        File outputDir = directoryProvider.getCacheDir(context);

        String directory = options.directory();
        String subDirectory = options.subDirectory();

        if (directory != null) {
            outputDir = this.getDirectory(directory);
            if (subDirectory != null) {
                Pattern pattern = Pattern.compile("^/?(.+[^/])/?$");
                Matcher matcher = pattern.matcher(subDirectory);
                if (matcher.matches()) {
                    outputDir = new File(outputDir, matcher.group(1));
                    if (!outputDir.exists()) {
                        outputDir.mkdirs();
                    }
                }
            }
        }

        outputFile = File.createTempFile(String.format("recording-%d", System.currentTimeMillis()), suffix, outputDir);

        if (directory == null) {
            outputFile.deleteOnExit();
        }

        mediaRecorder.setOutputFile(outputFile.getAbsolutePath());
    }

    /** Maps directory strings to Android file locations. */
    private File getDirectory(String directory) {
        return switch (directory) {
            case "DOCUMENTS" -> directoryProvider.getDocumentsDirectory();
            case "DATA", "LIBRARY" -> directoryProvider.getFilesDir(context);
            case "CACHE" -> directoryProvider.getCacheDir(context);
            case "EXTERNAL" -> directoryProvider.getExternalFilesDir(context);
            case "EXTERNAL_STORAGE" -> directoryProvider.getExternalStorageDirectory();
            default -> null;
        };
    }

    /** Starts recording and requests audio focus. */
    public void startRecording() {
        requestAudioFocus();
        try {
            mediaRecorder.start();
        } catch (RuntimeException exp) {
            // Undo everything this session holds, so a retry, for example with the default format, starts clean.
            abandonAudioFocus();
            releaseAfterFailure();
            throw exp;
        }
        currentRecordingStatus = CurrentRecordingStatus.RECORDING;
    }

    /** Stops recording and releases audio resources. */
    public void stopRecording() {
        if (mediaRecorder == null) {
            abandonAudioFocus();
            currentRecordingStatus = CurrentRecordingStatus.NONE;
            return;
        }

        try {
            if (currentRecordingStatus == CurrentRecordingStatus.RECORDING
                || currentRecordingStatus == CurrentRecordingStatus.PAUSED
                || currentRecordingStatus == CurrentRecordingStatus.INTERRUPTED) {
                mediaRecorder.stop();
            }
        } catch (IllegalStateException ignore) {
        } finally {
            mediaRecorder.release();
            mediaRecorder = null;
            abandonAudioFocus();
            currentRecordingStatus = CurrentRecordingStatus.NONE;
        }
    }

    /** Returns the output file for the current session. */
    public File getOutputFile() {
        return outputFile;
    }

    /** Returns the options provided at start time. */
    public RecordOptions getRecordOptions() {
        return options;
    }

    /** Pauses an active recording. */
    public boolean pauseRecording() {
        if (currentRecordingStatus == CurrentRecordingStatus.RECORDING) {
            mediaRecorder.pause();
            currentRecordingStatus = CurrentRecordingStatus.PAUSED;
            return true;
        } else {
            return false;
        }
    }

    /** Resumes a paused or interrupted recording session. */
    public boolean resumeRecording() {
        if (currentRecordingStatus == CurrentRecordingStatus.PAUSED || currentRecordingStatus == CurrentRecordingStatus.INTERRUPTED) {
            requestAudioFocus();
            mediaRecorder.resume();
            currentRecordingStatus = CurrentRecordingStatus.RECORDING;
            return true;
        } else {
            return false;
        }
    }

    /** Returns the current recording status. */
    public CurrentRecordingStatus getCurrentStatus() {
        return currentRecordingStatus;
    }

    /** Returns the current input amplitude normalized to [0, 1]. */
    public double getCurrentAmplitude() {
        if (currentRecordingStatus != CurrentRecordingStatus.RECORDING || mediaRecorder == null) {
            return 0;
        }

        try {
            return clampAmplitude(mediaRecorder.getMaxAmplitude() / MAX_MEDIA_RECORDER_AMPLITUDE);
        } catch (RuntimeException ignore) {
            return 0;
        }
    }

    /** Deletes the output file from disk. */
    public boolean deleteOutputFile() {
        return outputFile.delete();
    }

    /** Simple capability check used for device validation. */
    public static boolean canPhoneCreateMediaRecorder(Context context) {
        return true;
    }

    /** Attempts to record a short sample to validate permission and hardware. */
    private static boolean canPhoneCreateMediaRecorderWhileHavingPermission(Context context) {
        CustomMediaRecorder tempMediaRecorder = null;
        try {
            tempMediaRecorder = new CustomMediaRecorder(context, new RecordOptions(null, null));
            tempMediaRecorder.startRecording();
            tempMediaRecorder.stopRecording();
            return true;
        } catch (Exception exp) {
            return exp.getMessage().startsWith("stop failed");
        } finally {
            if (tempMediaRecorder != null) tempMediaRecorder.deleteOutputFile();
        }
    }

    /** Requests audio focus for the recording session. */
    private void requestAudioFocus() {
        if (audioManager == null) {
            return;
        }

        audioFocusRequest = audioFocusRequestFactory.create(this);
        audioManager.requestAudioFocus(audioFocusRequest);
    }

    /** Releases audio focus when recording completes. */
    private void abandonAudioFocus() {
        if (audioManager == null || audioFocusRequest == null) {
            return;
        }

        audioManager.abandonAudioFocusRequest(audioFocusRequest);
        audioFocusRequest = null;
    }

    /** Clamps platform-specific amplitude calculations into the public range. */
    private static double clampAmplitude(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0;
        }
        return Math.min(1, Math.max(0, value));
    }

    /** Handles audio focus changes as recording interruptions. */
    @Override
    public void onAudioFocusChange(int focusChange) {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                // For voice recording, ducking still degrades captured audio, so treat all loss types as interruptions.
                if (currentRecordingStatus == CurrentRecordingStatus.RECORDING) {
                    try {
                        mediaRecorder.pause();
                        currentRecordingStatus = CurrentRecordingStatus.INTERRUPTED;
                        if (onInterruptionBegan != null) {
                            onInterruptionBegan.run();
                        }
                    } catch (Exception ignore) {
                    }
                }
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                if (currentRecordingStatus == CurrentRecordingStatus.INTERRUPTED) {
                    if (onInterruptionEnded != null) {
                        onInterruptionEnded.run();
                    }
                }
                break;
            default:
                break;
        }
    }
}
