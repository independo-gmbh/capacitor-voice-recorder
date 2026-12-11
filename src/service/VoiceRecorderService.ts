import { toCanonicalError } from '../core/error-codes';
import { normalizeRecordingData } from '../core/recording-contract';
import type {
    CurrentAmplitude,
    CurrentRecordingStatus,
    FormatCapabilityOptions,
    GenericResponse,
    RecordingData,
    RecordingOptions,
    SupportedFormatsResult,
    VoiceRecorderErrorCode,
} from '../definitions';

/** Platform abstraction used by the service layer. */
export interface VoiceRecorderPlatform {
    /** Checks whether the device can record audio. */
    canDeviceVoiceRecord(): Promise<GenericResponse>;
    /** Returns whether microphone permission is currently granted. */
    hasAudioRecordingPermission(): Promise<GenericResponse>;
    /** Requests microphone permission from the user. */
    requestAudioRecordingPermission(): Promise<GenericResponse>;
    /** Starts a recording session. */
    startRecording(options?: RecordingOptions): Promise<GenericResponse>;
    /** Stops the current recording session and returns the payload. */
    stopRecording(): Promise<RecordingData>;
    /** Pauses the recording session when supported. */
    pauseRecording(): Promise<GenericResponse>;
    /** Resumes a paused recording session when supported. */
    resumeRecording(): Promise<GenericResponse>;
    /** Returns the current recording state. */
    getCurrentStatus(): Promise<CurrentRecordingStatus>;
    /** Returns the current input amplitude. */
    getCurrentAmplitude(): Promise<CurrentAmplitude>;
    /** Lists the formats the platform can be asked to produce. */
    getSupportedFormats(options?: FormatCapabilityOptions): Promise<SupportedFormatsResult>;
}

/**
 * Orchestrates platform calls and enforces the plugin contract: normalized recording payloads,
 * and rejections that always carry a canonical `code` equal to `message`.
 */
export class VoiceRecorderService {
    /** Platform adapter that performs the actual recording work. */
    private readonly platform: VoiceRecorderPlatform;

    public constructor(platform: VoiceRecorderPlatform) {
        this.platform = platform;
    }

    /** Checks whether the device can record audio. */
    public canDeviceVoiceRecord(): Promise<GenericResponse> {
        return this.execute('DEVICE_CANNOT_VOICE_RECORD', () => this.platform.canDeviceVoiceRecord());
    }

    /** Returns whether microphone permission is currently granted. */
    public hasAudioRecordingPermission(): Promise<GenericResponse> {
        return this.execute('COULD_NOT_QUERY_PERMISSION_STATUS', () => this.platform.hasAudioRecordingPermission());
    }

    /** Requests microphone permission from the user. */
    public requestAudioRecordingPermission(): Promise<GenericResponse> {
        return this.execute('COULD_NOT_QUERY_PERMISSION_STATUS', () => this.platform.requestAudioRecordingPermission());
    }

    /** Starts a recording session. */
    public startRecording(options?: RecordingOptions): Promise<GenericResponse> {
        return this.execute('FAILED_TO_RECORD', () => this.platform.startRecording(options));
    }

    /** Stops the recording session and returns the normalized payload. */
    public async stopRecording(): Promise<RecordingData> {
        return this.execute('FAILED_TO_FETCH_RECORDING', async () => normalizeRecordingData(await this.platform.stopRecording()));
    }

    /** Pauses the recording session when supported. */
    public pauseRecording(): Promise<GenericResponse> {
        return this.execute('FAILED_TO_RECORD', () => this.platform.pauseRecording());
    }

    /** Resumes a paused recording session when supported. */
    public resumeRecording(): Promise<GenericResponse> {
        return this.execute('FAILED_TO_RECORD', () => this.platform.resumeRecording());
    }

    /** Returns the current recording state. */
    public getCurrentStatus(): Promise<CurrentRecordingStatus> {
        return this.execute('FAILED_TO_RECORD', () => this.platform.getCurrentStatus());
    }

    /** Returns the current input amplitude. */
    public getCurrentAmplitude(): Promise<CurrentAmplitude> {
        return this.execute('FAILED_TO_RECORD', () => this.platform.getCurrentAmplitude());
    }

    /** Lists the formats the platform can be asked to produce. */
    public getSupportedFormats(options?: FormatCapabilityOptions): Promise<SupportedFormatsResult> {
        return this.execute('DEVICE_CANNOT_VOICE_RECORD', () => this.platform.getSupportedFormats(options));
    }

    /**
     * Runs a platform call and turns every failure, including a synchronous throw, into a rejection
     * with a canonical code. Canonical errors pass through unchanged; anything else becomes `fallback`
     * with the original error as `cause`.
     */
    private async execute<T>(fallback: VoiceRecorderErrorCode, fn: () => Promise<T>): Promise<T> {
        try {
            return await fn();
        } catch (error) {
            throw toCanonicalError(error, fallback);
        }
    }
}
