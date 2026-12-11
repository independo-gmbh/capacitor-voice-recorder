import {Capacitor} from '@capacitor/core';
import type {Directory, FilesystemPlugin} from '@capacitor/filesystem';

import type {
    Base64String,
    CurrentAmplitude,
    CurrentRecordingStatus,
    FormatCapabilityOptions,
    GenericResponse,
    RecordingData,
    RecordingFormat,
    RecordingOptions,
    SupportedFormatsResult,
} from '../../definitions';
import {calculateAverageBitrate, parseCodecsParameter, resolveCodecs} from '../../core/recording-metadata';

import getBlobAudioInfo from './get-blob-duration';
import {
    alreadyRecordingError,
    couldNotQueryPermissionStatusError,
    deviceCannotVoiceRecordError,
    emptyRecordingError,
    failedToFetchRecordingError,
    failedToRecordError,
    failureResponse,
    formatNotSupportedError,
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

/** How an explicitly requested format is recorded and reported. */
interface FormatOutput {
    /** The MIME types tried for the format, in order. */
    candidates: readonly string[];
    /** The bare MIME type reported in the result. */
    mimeType: string;
    /** The codecs the format requires. */
    codecs: string;
    /** The file extension, without a leading dot. */
    fileExtension: string;
    /** Capture preferences passed to `getUserMedia`. Browsers treat them as hints. */
    audioConstraints: MediaTrackConstraints;
    /** Encoder bitrate preference passed to `MediaRecorder`. Browsers treat it as a hint. */
    audioBitsPerSecond: number;
}

/**
 * What each explicitly requested format records with and reports.
 *
 * `candidates` are the only MIME types tried for the format, in order. They name the codec explicitly: a bare
 * `audio/mp4` lets the browser choose the codec (Chrome may choose Opus), so it is never a candidate.
 */
const FORMAT_OUTPUTS: Record<RecordingFormat, FormatOutput> = {
    m4a: {
        candidates: ['audio/mp4;codecs="mp4a.40.2"', 'audio/mp4;codecs=mp4a.40.2'],
        mimeType: 'audio/mp4',
        codecs: 'mp4a.40.2',
        fileExtension: 'm4a',
        audioConstraints: {channelCount: {ideal: 1}, sampleRate: {ideal: 44100}},
        audioBitsPerSecond: 64000,
    },
};

/** What a recording session records with and reports in its result. */
interface RecordingOutput {
    /** The MIME type the recorder is created with. */
    probeKey: string;
    /** The MIME type reported in the result and used for the Blob. */
    mimeType: string;
    /** The file extension, without a leading dot. */
    fileExtension: string;
}

/** How long `stopRecording()` waits for the browser to deliver the stopped recording before it gives up. */
const STOP_EVENT_TIMEOUT_MS = 5000;

/** How long `startRecording({ format })` waits for the browser's `start` event, which confirms the format. */
const START_EVENT_TIMEOUT_MS = 3000;

/** One recording, from the recorder's creation until the browser has delivered its data after `stop()`. */
interface RecordingSession {
    readonly recorder: MediaRecorder;
    /** Settles with the payload once it has been saved, or with the error that ended the recording. */
    readonly result: Promise<RecordingData>;
    /**
     * Resolves on the browser's `start` event when the type it reports does not contradict a requested format.
     * Rejects with `FORMAT_NOT_SUPPORTED` after discarding the session when it does, or with `FAILED_TO_RECORD` when
     * the recorder fails first.
     */
    readonly started: Promise<void>;
    /** True once `stop()` has been called; the session then waits for the browser's `stop` event. */
    readonly stopping: boolean;
    /** Stops the recorder and the microphone, and arms the stop-event watchdog. Throws if the recorder throws. */
    stop(): void;
    /** Ends the session with `error`: releases it, stops the microphone and rejects `result`. */
    fail(error: Error): void;
    /** Ends a session that never became the current one: stops the recorder, releases it and turns the mic off. */
    discard(): void;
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
     * - at least one supported recording MIME type using {@link getSupportedMimeType}, from the default list or
     *   from the candidates of a requested `format`
     *
     * The optional `requirePlaybackSupport` flag is forwarded to MIME selection and defaults
     * to `true` when omitted.
     */
    public static async canDeviceVoiceRecord(
        options?: Pick<RecordingOptions, 'requirePlaybackSupport' | 'format'>,
    ): Promise<GenericResponse> {
        const canRecordSomething =
            VoiceRecorderImpl.selectOutput({requirePlaybackSupport: options?.requirePlaybackSupport}) != null ||
            (VoiceRecorderImpl.isKnownFormat(options?.format) && VoiceRecorderImpl.selectOutput(options) != null);
        if (navigator?.mediaDevices?.getUserMedia == null || !canRecordSomething) {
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
            if (options?.format != null && !VoiceRecorderImpl.isKnownFormat(options.format)) {
                throw formatNotSupportedError();
            }
            if (options?.directory && VoiceRecorderImpl.getFilesystem() == null) {
                // Without the Filesystem plugin the recording could not be written at stop; fail before recording.
                throw failedToRecordError();
            }
            const deviceCanRecord = await VoiceRecorderImpl.canDeviceVoiceRecord(options);
            if (!deviceCanRecord.value) {
                throw deviceCannotVoiceRecordError();
            }
            if (options?.format != null && VoiceRecorderImpl.selectOutput(options) == null) {
                throw formatNotSupportedError();
            }
            const havingPermission = await VoiceRecorderImpl.hasAudioRecordingPermission().catch(() => successResponse());
            if (!havingPermission.value) {
                throw missingPermissionError();
            }

            const format = options?.format ?? undefined;
            let stream: MediaStream;
            try {
                // Only a requested format asks for its capture preferences; the default keeps the browser's own.
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: format != null ? FORMAT_OUTPUTS[format].audioConstraints : true,
                });
            } catch (ignore) {
                throw failedToRecordError();
            }
            const session = this.createSession(stream, reservation, options);
            if (format != null) {
                // Browsers report the type they actually record only once recording has started.
                await VoiceRecorderImpl.confirmStart(session);
            }
            this.session = session;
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

    /**
     * Waits for the `start` event of a session created for an explicit format. Discards the session and throws when
     * the browser reports another format, the recorder fails, or the event does not arrive in time.
     */
    private static async confirmStart(session: RecordingSession): Promise<void> {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(failedToRecordError()), START_EVENT_TIMEOUT_MS);
        });
        try {
            await Promise.race([session.started, timeout]);
        } catch (error) {
            session.discard();
            throw error;
        } finally {
            clearTimeout(timer);
        }
    }

    /** Returns whether the browser has microphone permission. */
    public static async hasAudioRecordingPermission(): Promise<GenericResponse> {
        // Safari does not support navigator.permissions.query, and some WebViews have no navigator.permissions
        if (!navigator.permissions?.query) {
            if (navigator.mediaDevices !== undefined) {
                return navigator.mediaDevices
                    .getUserMedia({audio: true})
                    .then((stream) => {
                        // The stream only proves access: turn the microphone off again.
                        VoiceRecorderImpl.stopTracks(stream);
                        return successResponse();
                    })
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
            .then((stream) => {
                // The stream only asks for access: turn the microphone off again.
                VoiceRecorderImpl.stopTracks(stream);
                return successResponse();
            })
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
    public static getSupportedMimeType(
        options?: { requirePlaybackSupport?: boolean; candidates?: readonly string[] },
    ): string | null {
        if (typeof MediaRecorder === 'undefined' || MediaRecorder?.isTypeSupported == null) return null;

        const orderedTypes = options?.candidates ?? Object.keys(POSSIBLE_MIME_TYPES);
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

        let firstProbably: string | null = null;
        let firstMaybe: string | null = null;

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

    /**
     * Lists the formats `startRecording({ format })` can produce in this browser, using the same selection as
     * `startRecording`, including `requirePlaybackSupport`. Never asks for permission or opens the microphone.
     * Returns an empty list when the browser offers no microphone access.
     */
    public static async getSupportedFormats(options?: FormatCapabilityOptions): Promise<SupportedFormatsResult> {
        if (navigator?.mediaDevices?.getUserMedia == null) {
            // Without microphone access (for example outside a secure context) nothing can be recorded.
            return { formats: [] };
        }
        const formats = (Object.keys(FORMAT_OUTPUTS) as RecordingFormat[]).filter(
            (format) => VoiceRecorderImpl.selectOutput({ format, requirePlaybackSupport: options?.requirePlaybackSupport }) != null,
        );
        return { formats };
    }

    /** Returns whether `value` is a format this plugin knows. Format names are case-sensitive. */
    public static isKnownFormat(value: unknown): value is RecordingFormat {
        return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FORMAT_OUTPUTS, value);
    }

    /**
     * Returns whether the type a started recorder reports shows it is not producing `format`: another container,
     * or another codec. An empty type, or one without codecs, is no evidence either way.
     */
    public static contradictsFormat(format: RecordingFormat, recorderMimeType: string | undefined): boolean {
        if (recorderMimeType == null || recorderMimeType.trim() === '') {
            return false;
        }
        const output = FORMAT_OUTPUTS[format];
        const container = recorderMimeType.split(';')[0].trim().toLowerCase();
        if (container !== output.mimeType) {
            return true;
        }
        const codecs = parseCodecsParameter(recorderMimeType);
        return codecs != null && codecs.toLowerCase() !== output.codecs;
    }

    /**
     * Chooses what to record with: for a requested format only its own candidates, otherwise the default list.
     * Returns `null` when the browser supports none of them.
     */
    private static selectOutput(options?: Pick<RecordingOptions, 'format' | 'requirePlaybackSupport'>): RecordingOutput | null {
        const format = options?.format;
        const output = format != null ? FORMAT_OUTPUTS[format] : undefined;
        const probeKey = VoiceRecorderImpl.getSupportedMimeType({
            requirePlaybackSupport: options?.requirePlaybackSupport,
            candidates: output?.candidates,
        });
        if (probeKey == null) {
            return null;
        }
        if (output != null) {
            return { probeKey, mimeType: output.mimeType, fileExtension: output.fileExtension };
        }
        return { probeKey, mimeType: probeKey, fileExtension: (POSSIBLE_MIME_TYPES[probeKey] ?? '').replace(/^\./, '') };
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
        const format = options?.format ?? undefined;
        const output = VoiceRecorderImpl.selectOutput(options);
        let recorder: MediaRecorder;
        try {
            if (output == null) {
                throw new Error('No supported recording MIME type.');
            }
            recorder = new MediaRecorder(
                stream,
                format != null
                    ? {mimeType: output.probeKey, audioBitsPerSecond: FORMAT_OUTPUTS[format].audioBitsPerSecond}
                    : {mimeType: output.probeKey},
            );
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

        let resolveStarted: () => void = () => undefined;
        let rejectStarted: (error: Error) => void = () => undefined;
        const started = new Promise<void>((resolve, reject) => {
            resolveStarted = resolve;
            rejectStarted = reject;
        });
        // Only an explicit-format start waits for this; otherwise a rejection must not go unhandled.
        started.catch(() => undefined);

        /**
         * The type the browser reports for what it records: set on `start` and by the data it delivers. The recorder's
         * own `mimeType` is not read at stop, because browsers reset it to the requested type when they stop.
         */
        let recordedMimeType = '';
        const observeMimeType = (type: string | undefined) => {
            if (type) {
                recordedMimeType = type;
            }
        };
        const contradictsRequestedFormat = () =>
            format != null && VoiceRecorderImpl.contradictsFormat(format, recordedMimeType);
        const discard = () => {
            if (!ended) {
                release();
            }
            try {
                if (recorder.state !== 'inactive') {
                    recorder.stop();
                }
            } catch (ignore) {
                // The recorder is discarded either way; its stop event is ignored because the session has ended.
            }
        };

        recorder.onstart = () => {
            observeMimeType(recorder.mimeType);
            if (contradictsRequestedFormat()) {
                // The browser accepted the type but encodes something else: never return a different format.
                discard();
                rejectStarted(formatNotSupportedError());
                return;
            }
            resolveStarted();
        };
        recorder.ondataavailable = (event: BlobEvent) => {
            observeMimeType(event.data?.type);
            chunks.push(event.data);
        };
        recorder.onerror = () => {
            fail(failedToRecordError());
            rejectStarted(failedToRecordError());
        };
        recorder.onstop = () => {
            if (ended) {
                // The watchdog or an error already ended this recording: do not write anything for it.
                return;
            }
            release();
            if (contradictsRequestedFormat()) {
                // The delivered data is not the requested format: fail instead of returning another format.
                rejectResult(failedToFetchRecordingError());
                return;
            }
            VoiceRecorderImpl.saveRecording(chunks, output, recordedMimeType, options).then(resolveResult, rejectResult);
        };
        try {
            recorder.start();
        } catch (ignore) {
            // For example, the browser cannot start the encoder for the chosen type: turn the microphone off again.
            release();
            throw failedToRecordError();
        }

        return {
            recorder,
            result,
            started,
            discard,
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

    /**
     * Builds the payload of a delivered recording: writes the file or encodes base64, then decodes it for the
     * duration and channel count. `recorderMimeType` is the type the browser reported while recording, used only
     * for the codecs.
     */
    private static async saveRecording(
        chunks: Blob[],
        output: RecordingOutput,
        recorderMimeType: string | undefined,
        options?: RecordingOptions,
    ): Promise<RecordingData> {
        // Keep the type chosen at start: browsers may report recorder.mimeType in another form.
        const {mimeType, fileExtension} = output;
        const blobVoiceRecording = new Blob(chunks, {type: mimeType});
        if (blobVoiceRecording.size <= 0) {
            throw emptyRecordingError();
        }

        try {
            let payload: { uri: string } | { recordDataBase64: Base64String };
            if (options?.directory) {
                const subDirectory = options.subDirectory?.match(/^\/?(.+[^/])\/?$/)?.[1] ?? '';
                const path = `${subDirectory}/recording-${new Date().getTime()}.${fileExtension}`;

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

            const { durationSeconds, channels } = await getBlobAudioInfo(blobVoiceRecording);
            const msDuration = durationSeconds * 1000;
            const sizeBytes = blobVoiceRecording.size;
            return {
                value: {
                    ...payload,
                    mimeType,
                    fileExtension,
                    msDuration,
                    // A requested format names its codec and was checked at start; otherwise only the recorder's
                    // own report confirms the codec.
                    codecs: options?.format != null
                        ? resolveCodecs(output.probeKey, recorderMimeType)
                        : parseCodecsParameter(recorderMimeType),
                    // The decoded rate is the AudioContext's, not the file's, so the encoded rate is unknown.
                    sampleRate: null,
                    channels,
                    averageBitrate: calculateAverageBitrate(sizeBytes, msDuration),
                    sizeBytes,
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
