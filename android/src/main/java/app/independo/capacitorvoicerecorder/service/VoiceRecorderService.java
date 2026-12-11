package app.independo.capacitorvoicerecorder.service;

import app.independo.capacitorvoicerecorder.adapters.PermissionChecker;
import app.independo.capacitorvoicerecorder.adapters.RecorderAdapter;
import app.independo.capacitorvoicerecorder.adapters.RecorderPlatform;
import app.independo.capacitorvoicerecorder.core.AudioTrackInfo;
import app.independo.capacitorvoicerecorder.core.CurrentRecordingStatus;
import app.independo.capacitorvoicerecorder.core.ErrorCodes;
import app.independo.capacitorvoicerecorder.core.RecordData;
import app.independo.capacitorvoicerecorder.core.OutputSpec;
import app.independo.capacitorvoicerecorder.core.RecordOptions;
import app.independo.capacitorvoicerecorder.core.RecordingFormat;
import app.independo.capacitorvoicerecorder.core.RecordingMetadata;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** Service layer that orchestrates recording operations. */
public class VoiceRecorderService {

    /** Platform adapter that owns file and recorder creation. */
    private final RecorderPlatform platform;
    /** Permission checker injected from the bridge layer. */
    private final PermissionChecker permissionChecker;
    /** Current recorder instance for an active session. */
    private RecorderAdapter recorder;

    public VoiceRecorderService(RecorderPlatform platform, PermissionChecker permissionChecker) {
        this.platform = platform;
        this.permissionChecker = permissionChecker;
    }

    /** Returns whether the device can record audio. */
    public boolean canDeviceVoiceRecord() {
        return platform.canDeviceVoiceRecord();
    }

    /** Returns whether the app has microphone permission. */
    public boolean hasAudioRecordingPermission() {
        return permissionChecker.hasAudioPermission();
    }

    /** Lists the formats that can be requested; empty when the device cannot record. */
    public List<RecordingFormat> getSupportedFormats() {
        List<RecordingFormat> formats = new ArrayList<>();
        if (!platform.canDeviceVoiceRecord()) {
            return formats;
        }
        for (RecordingFormat format : RecordingFormat.values()) {
            if (platform.isFormatSupported(format)) {
                formats.add(format);
            }
        }
        return formats;
    }

    /** Starts a recording session or throws a service exception. */
    public void startRecording(
        RecordOptions options,
        Runnable onInterruptionBegan,
        Runnable onInterruptionEnded
    ) throws VoiceRecorderServiceException {
        if (!platform.canDeviceVoiceRecord()) {
            throw new VoiceRecorderServiceException(ErrorCodes.DEVICE_CANNOT_VOICE_RECORD);
        }

        if (options.format() != null && !platform.isFormatSupported(options.format())) {
            throw new VoiceRecorderServiceException(ErrorCodes.FORMAT_NOT_SUPPORTED);
        }

        if (!permissionChecker.hasAudioPermission()) {
            throw new VoiceRecorderServiceException(ErrorCodes.MISSING_PERMISSION);
        }

        if (platform.isMicrophoneOccupied()) {
            throw new VoiceRecorderServiceException(ErrorCodes.MICROPHONE_BEING_USED);
        }

        if (recorder != null) {
            throw new VoiceRecorderServiceException(ErrorCodes.ALREADY_RECORDING);
        }

        try {
            recorder = platform.createRecorder(options);
            recorder.setOnInterruptionBegan(onInterruptionBegan);
            recorder.setOnInterruptionEnded(onInterruptionEnded);
            recorder.startRecording();
        } catch (Exception exp) {
            recorder = null;
            throw new VoiceRecorderServiceException(ErrorCodes.FAILED_TO_RECORD, exp);
        }
    }

    /** Stops the active recording session and returns the payload. */
    public RecordData stopRecording() throws VoiceRecorderServiceException {
        if (recorder == null) {
            throw new VoiceRecorderServiceException(ErrorCodes.RECORDING_HAS_NOT_STARTED);
        }

        RecordOptions options = recorder.getRecordOptions();

        try {
            recorder.stopRecording();
            File recordedFile = recorder.getOutputFile();
            if (recordedFile == null) {
                throw new VoiceRecorderServiceException(ErrorCodes.FAILED_TO_FETCH_RECORDING);
            }

            String recordDataBase64 = null;
            String uri = null;
            if (options.directory() != null) {
                uri = platform.toUri(recordedFile);
            } else {
                recordDataBase64 = platform.readFileAsBase64(recordedFile);
            }

            int duration = platform.getDurationMs(recordedFile);
            OutputSpec spec = OutputSpec.forFormat(options.format());
            AudioTrackInfo track = inspectTrackOrNull(recordedFile);
            if (options.format() != null && contradictsAacLc(track)) {
                // Evidence that the requested format was not produced: never return a different format, and do not
                // leave the wrong file behind in the caller's directory either.
                recorder.deleteOutputFile();
                throw new VoiceRecorderServiceException(ErrorCodes.FAILED_TO_FETCH_RECORDING);
            }
            RecordingMetadata metadata = RecordingMetadata.from(track, recordedFile.length(), duration, spec);
            RecordData recordData = new RecordData(recordDataBase64, duration, spec.mimeType(), spec.fileExtension(), uri, metadata);
            boolean hasBase64 = recordDataBase64 != null && !recordDataBase64.isEmpty();
            boolean hasUri = uri != null && !uri.isEmpty();
            if ((!hasBase64 && !hasUri) || recordData.getMsDuration() < 0) {
                throw new VoiceRecorderServiceException(ErrorCodes.EMPTY_RECORDING);
            }

            return recordData;
        } catch (VoiceRecorderServiceException exp) {
            throw exp;
        } catch (Exception exp) {
            throw new VoiceRecorderServiceException(ErrorCodes.FAILED_TO_FETCH_RECORDING, exp);
        } finally {
            if (options.directory() == null && recorder != null) {
                recorder.deleteOutputFile();
            }
            recorder = null;
        }
    }

    /** Returns whether the track shows a codec other than AAC-LC. A track that states nothing is no evidence. */
    private static boolean contradictsAacLc(AudioTrackInfo track) {
        if (track == null) {
            return false;
        }
        if (track.mime() != null && !track.isAac()) {
            return true;
        }
        return track.aacProfile() != null && track.aacProfile() != AudioTrackInfo.AAC_LC_PROFILE;
    }

    /**
     * Reads the audio track properties on a best-effort basis: a failure leaves them unknown instead of failing the
     * recording, whose file is deleted when an exception leaves {@link #stopRecording()}.
     */
    private AudioTrackInfo inspectTrackOrNull(File recordedFile) {
        try {
            return platform.inspectTrack(recordedFile);
        } catch (Exception ignore) {
            return null;
        }
    }

    /** Pauses the active recording session. */
    public boolean pauseRecording() throws VoiceRecorderServiceException {
        if (recorder == null) {
            throw new VoiceRecorderServiceException(ErrorCodes.RECORDING_HAS_NOT_STARTED);
        }
        return recorder.pauseRecording();
    }

    /** Resumes a paused recording session. */
    public boolean resumeRecording() throws VoiceRecorderServiceException {
        if (recorder == null) {
            throw new VoiceRecorderServiceException(ErrorCodes.RECORDING_HAS_NOT_STARTED);
        }
        return recorder.resumeRecording();
    }

    /** Returns the current recording status. */
    public CurrentRecordingStatus getCurrentStatus() {
        if (recorder == null) {
            return CurrentRecordingStatus.NONE;
        }
        return recorder.getCurrentStatus();
    }

    /** Returns the current input amplitude normalized to [0, 1]. */
    public double getCurrentAmplitude() {
        if (recorder == null) {
            return 0;
        }
        return recorder.getCurrentAmplitude();
    }
}
