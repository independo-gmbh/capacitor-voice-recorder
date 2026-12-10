import {Capacitor} from '@capacitor/core';
import type {Directory, FilesystemPlugin} from '@capacitor/filesystem';

import type {
    Base64String,
    CurrentAmplitude,
    CurrentRecordingStatus,
    GenericResponse,
    RecordingData,
    RecordingOptions,
} from '../../definitions';

import getBlobDuration from './get-blob-duration';
import {
    alreadyRecordingError,
    couldNotQueryPermissionStatusError,
    deviceCannotVoiceRecordError,
    emptyRecordingError,
    failedToFetchRecordingError,
    failedToRecordError,
    failureResponse,
    missingPermissionError,
    recordingHasNotStartedError,
    successResponse,
} from './predefined-web-responses';

/**
 * Ordered MIME types to probe for audio recording via `MediaRecorder.isTypeSupported()`.
 *
 * ⚠️ The order is intentional and MUST remain stable unless you also update the
 * selection policy in code and test on Safari/iOS + WebViews.
 *
 * ✅ What this list is used for
 * - Selecting a `mimeType` for `new MediaRecorder(stream, { mimeType })`.
 *
 * ❌ What this list does NOT guarantee
 * - It does NOT guarantee that the recorded output will be playable via the
 *   HTML `<audio>` element in the same browser.
 *
 * Real-world caveat (important):
 * - We have observed cases where `MediaRecorder.isTypeSupported('audio/webm;codecs=opus')`
 *   returned `true`, the recorder produced a Blob, but `<audio>` could not play it.
 *   This can happen due to container/codec playback support differences, platform
 *   quirks (especially Safari/iOS / WKWebView), or incomplete WebM playback support.
 *
 * Current selection behavior in this implementation:
 * - By default, MIME selection treats recorder support and playback support as separate
 *   capabilities and probes both:
 *   - Recorder capability: `MediaRecorder.isTypeSupported(type)`
 *   - Playback capability: `audio.canPlayType(type)`
 * - This default can be disabled via `RecordingOptions.requirePlaybackSupport = false`
 *   to fall back to recorder-only probing.
 *
 * Keeping legacy keys:
 * - Some entries are kept even if they overlap (e.g. `audio/mp4` and explicit codec),
 *   to maximize compatibility across differing browser implementations.
 */
const POSSIBLE_MIME_TYPES: Record<string, string> = {
    // ✅ Most universal
    'audio/mp4;codecs="mp4a.40.2"': '.m4a',      // AAC in MP4 (explicit codec helps detection)
    'audio/mp4': '.m4a',                         // (legacy key kept; broad support)
    'audio/aac': '.aac',                         // (legacy key kept; less common in the wild)
    'audio/mpeg': '.mp3',                        // MP3 (universal)
    'audio/wav': '.wav',                         // WAV (universal, big files)

    // ✅ Modern high-quality (very widely supported, but slightly less “universal” than MP3/AAC)
    'audio/webm;codecs="opus"': '.webm',         // Opus in WebM (explicit codec helps detection)
    'audio/webm;codecs=opus': '.webm',           // (legacy key kept)
    'audio/webm': '.webm',                       // (legacy key kept; container-only, codec-dependent)

    // ⚠️ Least universal (Safari/iOS historically the limiting factor)
    'audio/ogg;codecs=opus': '.ogg',             // (legacy key kept)
    'audio/ogg;codecs=vorbis': '.ogg',           // Ogg Vorbis (weakest mainstream support)
};

/** How long `stopRecording()` waits for the browser to deliver the stopped recording before it gives up. */
const STOP_EVENT_TIMEOUT_MS = 5000;

/** One recording, from the recorder's creation until the browser has delivered its data after `stop()`. */
interface RecordingSession {
    readonly recorder: MediaRecorder;
    /** Settles with the payload once it has been saved, or with the error that ended the recording. */
    readonly result: Promise<RecordingData>;
    /** True once `stop()` has been called; the session then waits for the browser's `stop` event. */
    readonly stopping: boolean;
    /** Stops the recorder and the microphone, and arms the stop-event watchdog. Throws if the recorder throws. */
    stop(): void;
    /** Ends the session with `error`: releases it, stops the microphone and rejects `result`. */
    fail(error: Error): void;
}

/** Browser implementation backed by MediaRecorder and Capacitor Filesystem. */
export class VoiceRecorderImpl {
    /** Default behavior for web MIME selection: require recorder + playback support. */
    private static readonly DEFAULT_REQUIRE_PLAYBACK_SUPPORT = true;
    /**
     * Held from the moment `startRecording()` is called until its session is released, so a start that overlaps
     * another start, or a stop that the browser has not finished yet, is rejected with `ALREADY_RECORDING`.
     */
    private reservation: object | null = null;
    /** The current recording, until the browser has delivered it after `stopRecording()`. */
    private session: RecordingSession | null = null;
    /** AudioContext used for live amplitude metering. */
    private audioContext: AudioContext | null = null;
    /** Web Audio analyser used to sample the active input stream. */
    private amplitudeAnalyser: AnalyserNode | null = null;
    /** Source node that keeps the input stream connected to the analyser. */
    private amplitudeSource: MediaStreamAudioSourceNode | null = null;
    /** Reusable buffer for analyser time-domain samples. */
    private amplitudeSamples: Uint8Array<ArrayBuffer> | null = null;

    /**
     * Returns whether the browser can start a recording session.
     *
     * On web this checks:
     * - `navigator.mediaDevices.getUserMedia`
     * - at least one supported recording MIME type using {@link getSupportedMimeType}
     *
     * The optional `requirePlaybackSupport` flag is forwarded to MIME selection and defaults
     * to `true` when omitted.
     */
    public static async canDeviceVoiceRecord(
        options?: Pick<RecordingOptions, 'requirePlaybackSupport'>,
    ): Promise<GenericResponse> {
        if (
            navigator?.mediaDevices?.getUserMedia == null ||
            VoiceRecorderImpl.getSupportedMimeType({
                requirePlaybackSupport: options?.requirePlaybackSupport,
            }) == null
        ) {
            return failureResponse();
        } else {
            return successResponse();
        }
    }

    /**
     * Starts a recording session using `MediaRecorder`.
     *
     * The selected MIME type is resolved once at start time (using the optional
     * `requirePlaybackSupport` flag from `RecordingOptions`) and reused for the final Blob
     * and file extension to keep the recording payload internally consistent.
     *
     * The plugin is reserved before the first `await`, so a second call made while this one is still checking
     * permissions or waiting for the microphone rejects with `ALREADY_RECORDING`.
     */
    public async startRecording(options?: RecordingOptions): Promise<GenericResponse> {
        if (this.reservation != null) {
            throw alreadyRecordingError();
        }
        const reservation = {};
        this.reservation = reservation;
        try {
            if (options?.directory && VoiceRecorderImpl.getFilesystem() == null) {
                // Without the Filesystem plugin the recording could not be written at stop; fail before recording.
                throw failedToRecordError();
            }
            const deviceCanRecord = await VoiceRecorderImpl.canDeviceVoiceRecord(options);
            if (!deviceCanRecord.value) {
                throw deviceCannotVoiceRecordError();
            }
            const havingPermission = await VoiceRecorderImpl.hasAudioRecordingPermission().catch(() => successResponse());
            if (!havingPermission.value) {
                throw missingPermissionError();
            }

            let stream: MediaStream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({audio: true});
            } catch (ignore) {
                throw failedToRecordError();
            }
            this.session = this.createSession(stream, reservation, options);
            this.startAmplitudeMeter(stream);
            return successResponse();
        } catch (error) {
            this.releaseReservation(reservation);
            throw error;
        }
    }

    /**
     * Stops the current recording and resolves the pending payload.
     *
     * The browser delivers the last data and the `stop` event after `MediaRecorder.stop()` returns. Until then the
     * plugin stays reserved: `startRecording()` rejects with `ALREADY_RECORDING`, and pause, resume or another stop
     * reject with `RECORDING_HAS_NOT_STARTED`. If the event does not arrive within {@link STOP_EVENT_TIMEOUT_MS},
     * the recording fails with `FAILED_TO_FETCH_RECORDING`. Once the data is delivered the plugin is free again;
     * saving the payload (file write or base64 conversion, duration read) runs on its own and settles only this
     * call's promise.
     */
    public async stopRecording(): Promise<RecordingData> {
        const session = this.session;
        if (session == null || session.stopping) {
            throw recordingHasNotStartedError();
        }
        try {
            session.stop();
        } catch (ignore) {
            // No stop event follows a failed stop(), so nothing else would release the session.
            session.fail(failedToFetchRecordingError());
            throw failedToFetchRecordingError();
        }
        return session.result;
    }

    /** Returns whether the browser has microphone permission. */
    public static async hasAudioRecordingPermission(): Promise<GenericResponse> {
        // Safari does not support navigator.permissions.query, and some WebViews have no navigator.permissions
        if (!navigator.permissions?.query) {
            if (navigator.mediaDevices !== undefined) {
                return navigator.mediaDevices
                    .getUserMedia({audio: true})
                    .then(() => successResponse())
                    .catch(() => {
                        throw couldNotQueryPermissionStatusError();
                    });
            }
            throw couldNotQueryPermissionStatusError();
        }
        return navigator.permissions
            .query({name: 'microphone' as any})
            .then((result) => ({value: result.state === 'granted'}))
            .catch(() => {
                throw couldNotQueryPermissionStatusError();
            });
    }

    /** Requests microphone permission from the browser. */
    public static async requestAudioRecordingPermission(): Promise<GenericResponse> {
        const havingPermission = await VoiceRecorderImpl.hasAudioRecordingPermission().catch(() => failureResponse());
        if (havingPermission.value) {
            return successResponse();
        }

        return navigator.mediaDevices
            .getUserMedia({audio: true})
            .then(() => successResponse())
            .catch(() => failureResponse());
    }

    /** Pauses the recording session when supported. */
    public pauseRecording(): Promise<GenericResponse> {
        if (this.mediaRecorder == null || this.session?.stopping) {
            throw recordingHasNotStartedError();
        } else if (this.mediaRecorder.state === 'recording') {
            this.mediaRecorder.pause();
            return Promise.resolve(successResponse());
        } else {
            return Promise.resolve(failureResponse());
        }
    }

    /** Resumes a paused recording session when supported. */
    public resumeRecording(): Promise<GenericResponse> {
        if (this.mediaRecorder == null || this.session?.stopping) {
            throw recordingHasNotStartedError();
        } else if (this.mediaRecorder.state === 'paused') {
            this.mediaRecorder.resume();
            return Promise.resolve(successResponse());
        } else {
            return Promise.resolve(failureResponse());
        }
    }

    /** Returns the current recording status from MediaRecorder. */
    public getCurrentStatus(): Promise<CurrentRecordingStatus> {
        if (this.mediaRecorder == null) {
            return Promise.resolve({status: 'NONE'});
        } else if (this.mediaRecorder.state === 'recording') {
            return Promise.resolve({status: 'RECORDING'});
        } else if (this.mediaRecorder.state === 'paused') {
            return Promise.resolve({status: 'PAUSED'});
        } else {
            return Promise.resolve({status: 'NONE'});
        }
    }

    /** Returns the current input amplitude normalized to the [0, 1] range. */
    public getCurrentAmplitude(): Promise<CurrentAmplitude> {
        if (this.mediaRecorder?.state !== 'recording' || this.amplitudeAnalyser == null || this.amplitudeSamples == null) {
            return Promise.resolve({value: 0});
        }

        this.amplitudeAnalyser.getByteTimeDomainData(this.amplitudeSamples);
        let sumOfSquares = 0;
        for (const sample of this.amplitudeSamples) {
            const centered = (sample - 128) / 128;
            sumOfSquares += centered * centered;
        }

        return Promise.resolve({
            value: VoiceRecorderImpl.clampAmplitude(Math.sqrt(sumOfSquares / this.amplitudeSamples.length)),
        });
    }

    /**
     * Returns the first MIME type (key of {@link POSSIBLE_MIME_TYPES}) that the current
     * environment reports as supported for recording via `MediaRecorder.isTypeSupported()`,
     * optionally requiring native HTML `<audio>` playback support too.
     *
     * The search order is the iteration order of {@link POSSIBLE_MIME_TYPES}.
     *
     * @typeParam T - A MIME type string that exists as a key in {@link POSSIBLE_MIME_TYPES}.
     *
     * @returns The first supported MIME type for `MediaRecorder`, or `null` if:
     * - `MediaRecorder` is unavailable, or
     * - no configured MIME types are supported.
     *
     * ⚠️ Important: `MediaRecorder` support ≠ `<audio>` playback support
     *
     * Some browsers/platforms can claim support for recording a format (notably WebM/Opus)
     * but still fail to play the resulting Blob through the native HTML audio pipeline.
     * This mismatch is especially likely on Safari/iOS / WKWebView variants, so the default
     * behavior also probes `HTMLAudioElement.canPlayType(type)` when available.
     *
     * Selection policy when playback probing is enabled:
     * - keep the global priority order from {@link POSSIBLE_MIME_TYPES}
     * - among recordable types, prefer the first `"probably"` playable candidate
     * - otherwise return the first `"maybe"` playable candidate
     * - treat `""` as not playable
     *
     * Note: The <audio> element is never attached to the DOM, so it won't appear to users or assistive tech.
     *
     * Fallback behavior:
     * - If `document` / `audio.canPlayType` is unavailable (e.g. SSR-like environments),
     *   this falls back to record-only probing.
     */
    public static getSupportedMimeType<T extends keyof typeof POSSIBLE_MIME_TYPES>(
        options?: { requirePlaybackSupport?: boolean },
    ): T | null {
        if (MediaRecorder?.isTypeSupported == null) return null;

        const orderedTypes = Object.keys(POSSIBLE_MIME_TYPES) as T[];
        const recordSupportedTypes = orderedTypes.filter((type) => MediaRecorder.isTypeSupported(type));
        if (recordSupportedTypes.length === 0) return null;

        const requirePlaybackSupport =
            options?.requirePlaybackSupport ?? VoiceRecorderImpl.DEFAULT_REQUIRE_PLAYBACK_SUPPORT;
        if (!requirePlaybackSupport) {
            return recordSupportedTypes[0] ?? null;
        }

        if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
            return recordSupportedTypes[0] ?? null;
        }

        const audioElement = document.createElement('audio') as Partial<HTMLAudioElement>;
        if (typeof audioElement.canPlayType !== 'function') {
            return recordSupportedTypes[0] ?? null;
        }

        let firstProbably: T | null = null;
        let firstMaybe: T | null = null;

        for (const type of recordSupportedTypes) {
            const playbackSupport = audioElement.canPlayType(type);
            if (playbackSupport === 'probably') {
                firstProbably = type;
                break;
            }
            if (playbackSupport === 'maybe' && firstMaybe == null) {
                firstMaybe = type;
            }
        }

        return firstProbably ?? firstMaybe ?? null;
    }

    /** The recorder of the current session, if any. */
    private get mediaRecorder(): MediaRecorder | null {
        return this.session?.recorder ?? null;
    }

    /**
     * Creates the recorder for `stream` and wires up its handlers. The handlers use this session's own recorder,
     * chunks and microphone, and release the shared state only while `reservation` is still the current one, so a
     * late event from an earlier recording cannot touch a newer one. Stops the microphone if no recorder can be made.
     */
    private createSession(stream: MediaStream, reservation: object, options?: RecordingOptions): RecordingSession {
        const mimeType = VoiceRecorderImpl.getSupportedMimeType({
            requirePlaybackSupport: options?.requirePlaybackSupport,
        });
        let recorder: MediaRecorder;
        try {
            if (mimeType == null) {
                throw new Error('No supported recording MIME type.');
            }
            recorder = new MediaRecorder(stream, {mimeType});
        } catch (ignore) {
            VoiceRecorderImpl.stopTracks(stream);
            throw failedToRecordError();
        }

        let resolveResult: (data: RecordingData) => void = () => undefined;
        let rejectResult: (error: Error) => void = () => undefined;
        const result = new Promise<RecordingData>((resolve, reject) => {
            resolveResult = resolve;
            rejectResult = reject;
        });
        // A recording can fail before anyone calls stopRecording(); that must not surface as an unhandled rejection.
        result.catch(() => undefined);

        const chunks: Blob[] = [];
        let stopping = false;
        /** True once the browser has delivered the data, or the session has failed: later events are ignored. */
        let ended = false;
        let watchdog: ReturnType<typeof setTimeout> | undefined;
        const release = () => {
            ended = true;
            clearTimeout(watchdog);
            VoiceRecorderImpl.stopTracks(stream);
            this.releaseReservation(reservation);
        };
        const fail = (error: Error) => {
            if (ended) {
                return;
            }
            release();
            rejectResult(error);
        };

        recorder.ondataavailable = (event: BlobEvent) => chunks.push(event.data);
        recorder.onerror = () => fail(failedToRecordError());
        recorder.onstop = () => {
            if (ended) {
                // The watchdog or an error already ended this recording: do not write anything for it.
                return;
            }
            release();
            VoiceRecorderImpl.saveRecording(chunks, mimeType, options).then(resolveResult, rejectResult);
        };
        recorder.start();

        return {
            recorder,
            result,
            get stopping() {
                return stopping;
            },
            stop: () => {
                recorder.stop();
                stopping = true;
                VoiceRecorderImpl.stopTracks(stream);
                watchdog = setTimeout(() => fail(failedToFetchRecordingError()), STOP_EVENT_TIMEOUT_MS);
            },
            fail,
        };
    }

    /** Builds the payload of a delivered recording: writes the file or encodes base64, then reads the duration. */
    private static async saveRecording(
        chunks: Blob[],
        mimeType: keyof typeof POSSIBLE_MIME_TYPES,
        options?: RecordingOptions,
    ): Promise<RecordingData> {
        // Keep the type chosen at start: browsers may report recorder.mimeType in another form.
        const blobVoiceRecording = new Blob(chunks, {type: mimeType});
        if (blobVoiceRecording.size <= 0) {
            throw emptyRecordingError();
        }

        try {
            const fileExtension = (POSSIBLE_MIME_TYPES[mimeType] ?? '').replace(/^\./, '');
            let payload: { uri: string } | { recordDataBase64: Base64String };
            if (options?.directory) {
                const subDirectory = options.subDirectory?.match(/^\/?(.+[^/])\/?$/)?.[1] ?? '';
                const path = `${subDirectory}/recording-${new Date().getTime()}${POSSIBLE_MIME_TYPES[mimeType]}`;

                const filesystem = VoiceRecorderImpl.getFilesystem();
                if (filesystem == null) {
                    throw new Error('The Filesystem plugin is no longer registered.');
                }
                // RecordingDirectory holds the same string values as the Filesystem Directory enum.
                const directory = options.directory as Directory;
                await filesystem.writeFile({
                    path,
                    directory,
                    data: blobVoiceRecording,
                    recursive: true,
                });

                const {uri} = await filesystem.getUri({directory, path});
                payload = {uri};
            } else {
                payload = {recordDataBase64: await VoiceRecorderImpl.blobToBase64(blobVoiceRecording)};
            }

            const recordingDuration = await getBlobDuration(blobVoiceRecording);
            return {
                value: {
                    ...payload,
                    mimeType,
                    fileExtension,
                    msDuration: recordingDuration * 1000,
                },
            };
        } catch (error) {
            // Writing the file, looking up its uri or reading the duration failed: settle the
            // pending result instead of leaving stopRecording() hanging.
            throw failedToFetchRecordingError(error);
        }
    }

    /** Stops every track of `stream`, which turns the microphone off. */
    private static stopTracks(stream: MediaStream): void {
        stream.getTracks().forEach((track) => track.stop());
    }

    /**
     * Returns the Filesystem plugin if the app registered it by importing `@capacitor/filesystem`.
     * The plugin reads Capacitor's registry instead of importing the package, so apps that never
     * record to a directory do not need to install it.
     */
    private static getFilesystem(): FilesystemPlugin | undefined {
        const plugins = (Capacitor as unknown as {Plugins?: Record<string, unknown>}).Plugins;
        return plugins?.Filesystem as FilesystemPlugin | undefined;
    }

    /** Converts a Blob payload into a base64 string. */
    private static blobToBase64(blob: Blob): Promise<Base64String> {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const recordingResult = String(reader.result);
                const splitResult = recordingResult.split('base64,');
                const toResolve = splitResult.length > 1 ? splitResult[1] : recordingResult;
                resolve(toResolve.trim());
            };
            reader.readAsDataURL(blob);
        });
    }

    /** Connects the recording stream to a lightweight Web Audio analyser for amplitude polling. */
    private startAmplitudeMeter(stream: MediaStream): void {
        try {
            const AudioContextConstructor =
                window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioContextConstructor == null) {
                return;
            }

            this.audioContext = new AudioContextConstructor();
            this.amplitudeSource = this.audioContext.createMediaStreamSource(stream);
            this.amplitudeAnalyser = this.audioContext.createAnalyser();
            this.amplitudeAnalyser.fftSize = 2048;
            this.amplitudeSamples = new Uint8Array(this.amplitudeAnalyser.fftSize);
            this.amplitudeSource.connect(this.amplitudeAnalyser);
        } catch (ignore) {
            this.audioContext = null;
            this.amplitudeAnalyser = null;
            this.amplitudeSource = null;
            this.amplitudeSamples = null;
        }
    }

    /** Clamps platform-specific amplitude calculations into the public range. */
    private static clampAmplitude(value: number): number {
        if (!Number.isFinite(value)) return 0;
        return Math.min(1, Math.max(0, value));
    }

    /** Resets the shared state if `reservation` still owns it; a stale reservation changes nothing. */
    private releaseReservation(reservation: object): void {
        if (this.reservation === reservation) {
            this.prepareInstanceForNextOperation();
        }
    }

    /** Resets state for the next recording attempt. */
    private prepareInstanceForNextOperation(): void {
        if (this.mediaRecorder != null && this.mediaRecorder.state === 'recording') {
            try {
                this.mediaRecorder.stop();
            } catch (ignore) {
                console.warn('Failed to stop recording during cleanup');
            }
        }
        if (this.amplitudeSource != null) {
            try {
                this.amplitudeSource.disconnect();
            } catch (ignore) {
                // The node may already be disconnected during recorder cleanup.
            }
        }
        if (this.audioContext != null && this.audioContext.state !== 'closed') {
            void this.audioContext.close().catch(() => undefined);
        }
        this.audioContext = null;
        this.amplitudeAnalyser = null;
        this.amplitudeSource = null;
        this.amplitudeSamples = null;
        this.session = null;
        this.reservation = null;
    }
}
