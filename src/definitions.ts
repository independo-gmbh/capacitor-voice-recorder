import type {PluginListenerHandle} from "@capacitor/core";

/**
 * Represents a Base64 encoded string.
 */
export type Base64String = string;

/**
 * A Capacitor filesystem directory. The values match the `Directory` enum of `@capacitor/filesystem`, so you can pass
 * either an enum member (`Directory.Cache`) or the plain string (`'CACHE'`). The plugin declares its own type so that
 * apps that only record to base64 do not need `@capacitor/filesystem` installed.
 */
export type RecordingDirectory =
    | 'DOCUMENTS'
    | 'DATA'
    | 'LIBRARY'
    | 'CACHE'
    | 'EXTERNAL'
    | 'EXTERNAL_STORAGE'
    | 'EXTERNAL_CACHE'
    | 'LIBRARY_NO_CLOUD'
    | 'TEMPORARY';

/**
 * Output format that `startRecording` can be asked to produce.
 *
 * - `m4a`: AAC-LC (`mp4a.40.2`) in an MP4 container, file extension `m4a`, MIME type `audio/mp4`.
 *   The container and codec are guaranteed. The plugin targets 44.1 kHz, mono and 64 kbps, but the actual
 *   sample rate, channel count and bitrate may differ by platform; see `RecordingMetadata` for the actual values.
 */
export type RecordingFormat = 'm4a';

/**
 * Can be used to specify options for the recording.
 */
export interface RecordingOptions {
    /**
     * The capacitor filesystem directory where the recording should be saved.
     *
     * If not specified, the recording will be stored in a base64 string and returned in the `RecordingData` object.
     *
     * On web, this requires `@capacitor/filesystem` to be installed and imported somewhere in the app, so that the
     * Filesystem plugin is registered. Without it, `startRecording` rejects with `FAILED_TO_RECORD`.
     * @see RecordingData
     */
    directory?: RecordingDirectory;

    /**
     * An optional subdirectory in the specified directory where the recording should be saved.
     */
    subDirectory?: string;

    /**
     * Whether the web implementation should require the selected recording MIME type
     * to also be playable by the browser's native HTML `<audio>` element.
     *
     * Defaults to `true` on web to reduce cases where `MediaRecorder` reports support
     * for a format but the recorded file cannot be played back in the same browser
     * (observed on some Safari/iOS/WKWebView combinations).
     *
     * Native platforms ignore this option.
     */
    requirePlaybackSupport?: boolean;

    /**
     * Output format to produce. When omitted, each platform keeps its current default.
     * When set, a successful result always has exactly this format, and `mimeType` is the bare type
     * (for example `audio/mp4`) with the codec reported in `codecs`.
     *
     * If the platform or browser cannot produce the format, or the value is unknown, `startRecording` rejects with
     * `FORMAT_NOT_SUPPORTED` and leaves the microphone off. Use `getSupportedFormats` to check in advance.
     */
    format?: RecordingFormat;
}

/**
 * Options for `getSupportedFormats`.
 */
export interface FormatCapabilityOptions {
    /** Same meaning as in `RecordingOptions`. Ignored on native platforms. */
    requirePlaybackSupport?: boolean;
}

/**
 * Result of `getSupportedFormats`.
 */
export interface SupportedFormatsResult {
    /** The formats `startRecording({ format })` can be asked to produce on this platform or browser. */
    formats: RecordingFormat[];
}

/**
 * Interface representing the data of a recording.
 */
export interface RecordingData {
    /**
     * The value containing the recording details.
     *
     * It holds exactly one of `recordDataBase64` or `uri`. The other field is absent.
     */
    value: RecordingValue;
}

/**
 * Recording details. Contains `uri` when `RecordingOptions.directory` was set, otherwise `recordDataBase64`.
 */
export type RecordingValue = Base64RecordingValue | UriRecordingValue;

/**
 * Properties of the produced audio, reported on every platform. They are read on a best-effort basis: a value that
 * cannot be determined reliably is `null`, never a guess, and a failure to read them never fails the recording.
 */
export interface RecordingMetadata {
    /**
     * RFC 6381 codecs string, for example `mp4a.40.2`. `null` when it cannot be determined.
     *
     * Combine it with a bare `mimeType` to get the full type for `<source type>` or `canPlayType`:
     * `` `${mimeType}; codecs="${codecs}"` ``.
     */
    codecs: string | null;
    /**
     * Sample rate of the encoded file in Hz. `null` when it cannot be determined. Always `null` on web, where the
     * browser resamples decoded audio.
     */
    sampleRate: number | null;
    /** Channel count of the encoded file. `null` when it cannot be determined. */
    channels: number | null;
    /**
     * Average bitrate in bits/s. `null` when the duration is zero or invalid.
     *
     * - iOS: the bitrate of the encoded audio alone, container overhead excluded. iOS files also carry about 57 KB of
     *   padding, so `sizeBytes` is larger than the audio. If the audio data size cannot be read, falls back to the
     *   whole-file average below.
     * - Android and web: the average over the whole file, container overhead included:
     *   round(sizeBytes * 8000 / msDuration).
     */
    averageBitrate: number | null;
    /** Size of the produced audio in bytes. */
    sizeBytes: number;
}

/**
 * Recording details returned when no `directory` was set: the audio is inline as base64.
 */
export interface Base64RecordingValue extends RecordingMetadata {
    /**
     * The recorded data as a Base64 encoded string.
     */
    recordDataBase64: Base64String;
    /**
     * Not present when the recording is returned as base64.
     */
    uri?: never;
    /**
     * The duration of the recording in milliseconds.
     */
    msDuration: number;
    /**
     * The MIME type of the recorded file.
     */
    mimeType: string;
    /**
     * The recorded file extension / format without a leading dot (for example: `m4a`, `aac`, `mp3`, `webm`).
     */
    fileExtension: string;
}

/**
 * Recording details returned when a `directory` was set: the audio was written to a file.
 */
export interface UriRecordingValue extends RecordingMetadata {
    /**
     * The URI of the recording file. On iOS and Android this is a `file://` URI;
     * pass it through `Capacitor.convertFileSrc` before using it in the web view.
     */
    uri: string;
    /**
     * Not present when the recording is returned as a file.
     */
    recordDataBase64?: never;
    /**
     * The duration of the recording in milliseconds.
     */
    msDuration: number;
    /**
     * The MIME type of the recorded file.
     */
    mimeType: string;
    /**
     * The recorded file extension / format without a leading dot (for example: `m4a`, `aac`, `mp3`, `webm`).
     */
    fileExtension: string;
}

/**
 * Error codes the plugin rejects with. On every platform, the rejected error has
 * `error.code` set to one of these values, and `error.message` equals `error.code`.
 */
export type VoiceRecorderErrorCode =
    | 'MISSING_PERMISSION'
    | 'ALREADY_RECORDING'
    | 'MICROPHONE_BEING_USED'
    | 'DEVICE_CANNOT_VOICE_RECORD'
    | 'FAILED_TO_RECORD'
    | 'EMPTY_RECORDING'
    | 'RECORDING_HAS_NOT_STARTED'
    | 'FAILED_TO_FETCH_RECORDING'
    | 'FAILED_TO_MERGE_RECORDING'
    | 'COULD_NOT_QUERY_PERMISSION_STATUS'
    | 'FORMAT_NOT_SUPPORTED';

/**
 * Interface representing a generic response with a boolean value.
 */
export interface GenericResponse {
    /**
     * The result of the operation as a boolean value.
     */
    value: boolean;
}

/**
 * Interface representing the current status of the voice recorder.
 */
export interface CurrentRecordingStatus {
    /**
     * The current status of the recorder, which can be one of the following values: 'RECORDING', 'PAUSED', 'INTERRUPTED', 'NONE'.
     */
    status: 'RECORDING' | 'PAUSED' | 'INTERRUPTED' | 'NONE';
}

/**
 * Interface representing the current input amplitude.
 */
export interface CurrentAmplitude {
    /**
     * The current input amplitude normalized to the `[0, 1]` range.
     */
    value: number;
}

/**
 * Event payload for voiceRecordingInterrupted event (empty - no data).
 */
export type VoiceRecordingInterruptedEvent = Record<string, never>;

/**
 * Event payload for voiceRecordingInterruptionEnded event (empty - no data).
 */
export type VoiceRecordingInterruptionEndedEvent = Record<string, never>;

/**
 * Interface for the VoiceRecorderPlugin which provides methods to record audio.
 */
export interface VoiceRecorderPlugin {
    /**
     * Checks if the current device can record audio.
     * On mobile, this function will always resolve to `{ value: true }`.
     * In a browser, it will resolve to `{ value: true }` or `{ value: false }` based on the browser's ability to record.
     * This method does not take into account the permission status, only if the browser itself is capable of recording at all.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error with code "COULD_NOT_QUERY_PERMISSION_STATUS" if the device cannot query the permission status.
     */
    canDeviceVoiceRecord(): Promise<GenericResponse>;

    /**
     * Requests audio recording permission from the user.
     * If the permission has already been provided, the promise will resolve with `{ value: true }`.
     * Otherwise, the promise will resolve to `{ value: true }` or `{ value: false }` based on the user's response.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error if the permission request fails.
     */
    requestAudioRecordingPermission(): Promise<GenericResponse>;

    /**
     * Checks if audio recording permission has been granted.
     * Will resolve to `{ value: true }` or `{ value: false }` based on the status of the permission.
     * The web implementation of this plugin uses the Permissions API, which is not widespread.
     * If the status of the permission cannot be checked, the promise will reject with `COULD_NOT_QUERY_PERMISSION_STATUS`.
     * In that case, use `requestAudioRecordingPermission` or `startRecording` and capture any exception that is thrown.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error with code "COULD_NOT_QUERY_PERMISSION_STATUS" if the device cannot query the permission status.
     */
    hasAudioRecordingPermission(): Promise<GenericResponse>;

    /**
     * Starts audio recording.
     * On success, the promise will resolve to { value: true }.
     * On error, the promise will reject with one of the following error codes:
     * "MISSING_PERMISSION", "ALREADY_RECORDING", "MICROPHONE_BEING_USED", "DEVICE_CANNOT_VOICE_RECORD", "FAILED_TO_RECORD",
     * or "FORMAT_NOT_SUPPORTED".
     * `FORMAT_NOT_SUPPORTED` means the requested `format` is unknown or this platform or browser cannot produce it.
     * On web, `ALREADY_RECORDING` is also returned while another `startRecording` call is still in progress, and after
     * `stopRecording` until the browser has handed over the stopped recording (usually a few milliseconds). Await
     * `stopRecording` before starting again.
     * @param options The options for the recording.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error with one of the specified error codes if the recording cannot be started.
     */
    startRecording(options?: RecordingOptions): Promise<GenericResponse>;

    /**
     * Stops audio recording.
     * Will stop the recording that has been previously started.
     * If the function `startRecording` has not been called beforehand, the promise will reject with `RECORDING_HAS_NOT_STARTED`.
     * If the recording has been stopped immediately after it has been started, the promise will reject with `EMPTY_RECORDING`.
     * In a case of unknown error, the promise will reject with `FAILED_TO_FETCH_RECORDING`.
     * On iOS, if a recording interrupted by the system cannot be merged, the promise will reject with `FAILED_TO_MERGE_RECORDING`.
     * On web, if the browser does not hand over the stopped recording within 5 seconds, the promise rejects with
     * `FAILED_TO_FETCH_RECORDING`.
     * In case of success, the promise resolves to RecordingData with the duration in milliseconds, the MIME type, the file extension,
     * and either `uri` (when `RecordingOptions.directory` was set) or `recordDataBase64` (otherwise).
     * @returns A promise that resolves to RecordingData.
     * @throws Error with one of the specified error codes if the recording cannot be stopped.
     */
    stopRecording(): Promise<RecordingData>;

    /**
     * Pauses the ongoing audio recording.
     * If the recording has not started yet, the promise will reject with an error code `RECORDING_HAS_NOT_STARTED`.
     * On success, the promise will resolve to { value: true } if the pause was successful or { value: false } if the recording is already paused.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error with one of the specified error codes if the recording cannot be paused.
     */
    pauseRecording(): Promise<GenericResponse>;

    /**
     * Resumes a paused or interrupted audio recording.
     * If the recording has not started yet, the promise will reject with an error code `RECORDING_HAS_NOT_STARTED`.
     * On success, the promise will resolve to { value: true } if the resume was successful or { value: false } if the recording is already running.
     * @returns A promise that resolves to a GenericResponse.
     * @throws Error with one of the specified error codes if the recording cannot be resumed.
     */
    resumeRecording(): Promise<GenericResponse>;

    /**
     * Gets the current status of the voice recorder.
     * Will resolve with one of the following values:
     * `{ status: "NONE" }` if the plugin is idle and waiting to start a new recording.
     * `{ status: "RECORDING" }` if the plugin is in the middle of recording.
     * `{ status: "PAUSED" }` if the recording is paused.
     * `{ status: "INTERRUPTED" }` if the recording was paused due to a system interruption.
     * @returns A promise that resolves to a CurrentRecordingStatus.
     * @throws Error if the status cannot be fetched.
     */
    getCurrentStatus(): Promise<CurrentRecordingStatus>;

    /**
     * Gets the current input amplitude.
     *
     * Returns `{ value: 0 }` when no recording is active. The value is normalized
     * to the `[0, 1]` range, but the underlying signal source differs by platform,
     * so consumers may need a platform-specific scaling curve for exact parity.
     *
     * Intended for UI-rate polling. A `60-100ms` interval is a reasonable starting
     * point for meters or waveforms; avoid calling it in a tight loop because each
     * call crosses the JavaScript/native bridge.
     *
     * @returns A promise that resolves to a CurrentAmplitude.
     */
    getCurrentAmplitude(): Promise<CurrentAmplitude>;

    /**
     * Lists the formats this platform or browser reports it can produce with `startRecording({ format })`.
     * This is an advertised capability, not a guarantee that a later recording succeeds.
     *
     * It never requests permission, never activates the microphone and never creates a temporary recording.
     * On web it applies the same selection logic as `startRecording`, including `requirePlaybackSupport`, and
     * returns an empty list when `MediaRecorder` or microphone access is unavailable. iOS and Android list `m4a`
     * (Android only when the device has an AAC encoder).
     *
     * @param options Options that affect format selection on web.
     * @returns A promise that resolves to the supported formats.
     */
    getSupportedFormats(options?: FormatCapabilityOptions): Promise<SupportedFormatsResult>;

    /**
     * Listen for audio recording interruptions (e.g., phone calls, other apps using microphone).
     * Available on iOS and Android only.
     *
     * @param eventName The name of the event to listen for.
     * @param listenerFunc The callback function to invoke when the event occurs.
     * @returns A promise that resolves to a PluginListenerHandle.
     */
    addListener(
        eventName: 'voiceRecordingInterrupted',
        listenerFunc: (event: VoiceRecordingInterruptedEvent) => void,
    ): Promise<PluginListenerHandle>;

    /**
     * Listen for audio recording interruption end events.
     * Available on iOS and Android only.
     *
     * @param eventName The name of the event to listen for.
     * @param listenerFunc The callback function to invoke when the event occurs.
     * @returns A promise that resolves to a PluginListenerHandle.
     */
    addListener(
        eventName: 'voiceRecordingInterruptionEnded',
        listenerFunc: (event: VoiceRecordingInterruptionEndedEvent) => void,
    ): Promise<PluginListenerHandle>;

    /**
     * Remove all listeners for this plugin.
     */
    removeAllListeners(): Promise<void>;
}
