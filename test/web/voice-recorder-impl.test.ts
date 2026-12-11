import { Capacitor } from '@capacitor/core';
import type { Directory } from '@capacitor/filesystem';

import { calculateAverageBitrate } from '../../src/core/recording-metadata';
import getBlobAudioInfo from '../../src/platform/web/get-blob-duration';
import { VoiceRecorderImpl } from '../../src/platform/web/VoiceRecorderImpl';

const CACHE = 'CACHE' as Directory;

/** Stands in for the Filesystem plugin that an app registers by importing `@capacitor/filesystem`. */
const createFakeFilesystem = () => ({
    writeFile: jest.fn(async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` })),
    getUri: jest.fn(async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` })),
});

const pluginRegistry = (): Record<string, unknown> => (Capacitor as unknown as { Plugins: Record<string, unknown> }).Plugins;

jest.mock('../../src/platform/web/get-blob-duration', () => ({
    __esModule: true,
    default: jest.fn(async () => ({ durationSeconds: 1.5, channels: 1 })),
}));

/** A promise together with the functions that settle it, for holding an async step open in a test. */
const deferred = <T>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

/** Lets pending timers and promise callbacks run until `predicate` holds. */
const waitFor = async (predicate: () => boolean): Promise<void> => {
    for (let attempt = 0; attempt < 50 && !predicate(); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(predicate()).toBe(true);
};

/** A media stream whose tracks stay the same objects, so tests can check that they were stopped. */
const createMockStream = () => {
    const tracks = [{ stop: jest.fn() }, { stop: jest.fn() }];
    return { tracks, getTracks: () => tracks };
};

/**
 * Stands in for the browser MediaRecorder. Like browsers, `start()` dispatches the `start` event in a later task,
 * after updating `mimeType` to the type actually recorded, and `stop()` changes the state at once but dispatches
 * the final `dataavailable` and the `stop` event in a later task, then resets `mimeType` to the requested type. Set
 * `holdStopEvent` to keep the stop events back until the test calls `deliverStopEvent()`.
 */
class MockMediaRecorder {
    public static isTypeSupported = jest.fn((type: string) => type === 'audio/aac');
    /** Every recorder created in the current test, in creation order. */
    public static instances: MockMediaRecorder[] = [];
    /** When set, `start()` changes `mimeType` to this value, as a browser that encodes another format would. */
    public static mimeTypeAfterStart: string | undefined;
    /** When set, `start()` throws this error, as a browser that cannot start the encoder would. */
    public static startError: Error | undefined;
    /** When true, `start()` never dispatches the `start` event. */
    public static suppressStartEvent = false;
    public state: 'inactive' | 'recording' | 'paused' = 'inactive';
    public stream: { getTracks: () => { stop: () => void }[] };
    /** Like the browser's `MediaRecorder.mimeType`: the requested type, then the recorded type while recording. */
    public mimeType: string;
    /** The options the recorder was created with. */
    public options: { mimeType?: string; audioBitsPerSecond?: number } | undefined;
    public onerror?: () => void;
    public onstart?: () => void;
    public onstop?: () => void | Promise<void>;
    public ondataavailable?: (event: { data: Blob }) => void;
    public holdStopEvent = false;

    public constructor(
        stream: { getTracks: () => { stop: () => void }[] },
        options?: { mimeType?: string; audioBitsPerSecond?: number },
    ) {
        this.stream = stream;
        this.options = options;
        this.mimeType = options?.mimeType ?? '';
        MockMediaRecorder.instances.push(this);
    }

    public start(): void {
        if (MockMediaRecorder.startError) {
            throw MockMediaRecorder.startError;
        }
        this.state = 'recording';
        const mimeTypeAfterStart = MockMediaRecorder.mimeTypeAfterStart;
        if (MockMediaRecorder.suppressStartEvent) {
            return;
        }
        setTimeout(() => {
            if (mimeTypeAfterStart !== undefined) {
                this.mimeType = mimeTypeAfterStart;
            }
            this.onstart?.();
        }, 0);
    }

    public stop(): void {
        this.state = 'inactive';
        if (!this.holdStopEvent) {
            setTimeout(() => this.deliverStopEvent(), 0);
        }
    }

    /** Dispatches the final `dataavailable` and the `stop` event, as the browser does after `stop()`. */
    public deliverStopEvent(): void {
        this.ondataavailable?.({ data: new Blob(['data'], { type: this.mimeType }) });
        this.mimeType = this.options?.mimeType ?? '';
        void this.onstop?.();
    }

    public pause(): void {
        if (this.state === 'recording') {
            this.state = 'paused';
        }
    }

    public resume(): void {
        if (this.state === 'paused') {
            this.state = 'recording';
        }
    }
}

class MockFileReader {
    public result: string | ArrayBuffer | null = null;
    public onloadend: (() => void) | null = null;

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public readAsDataURL(_blob: Blob): void {
        this.result = 'data:audio/aac;base64,BASE64_DATA';
        if (this.onloadend) {
            this.onloadend();
        }
    }
}

const mockCloseAudioContext = jest.fn().mockResolvedValue(undefined);
const mockGetByteTimeDomainData = jest.fn((samples: Uint8Array) => samples.fill(255));
const mockDisconnectAudioSource = jest.fn();
const mockCreateMediaStreamSource = jest.fn();
const mockCreateAnalyser = jest.fn();
const mockAudioSourceConnect = jest.fn();

class MockAudioContext {
    public state: AudioContextState = 'running';

    public createMediaStreamSource(): MediaStreamAudioSourceNode {
        mockCreateMediaStreamSource();
        const source = {
            connect: mockAudioSourceConnect,
            disconnect: mockDisconnectAudioSource,
        } as any;
        return source;
    }

    public createAnalyser(): AnalyserNode {
        mockCreateAnalyser();
        return {
            fftSize: 2048,
            getByteTimeDomainData: mockGetByteTimeDomainData,
        } as any;
    }

    public close(): Promise<void> {
        this.state = 'closed';
        return mockCloseAudioContext();
    }
}

const setNavigatorMediaDevices = (value: any) => {
    Object.defineProperty(navigator, 'mediaDevices', {
        value,
        configurable: true,
        writable: true,
    });
};

const setNavigatorPermissions = (value: any) => {
    Object.defineProperty(navigator, 'permissions', {
        value,
        configurable: true,
        writable: true,
    });
};

describe('VoiceRecorderImpl.getSupportedMimeType', () => {
    const originalMediaRecorder = (global as any).MediaRecorder;
    let createElementSpy: jest.SpyInstance;
    let originalCreateElement: typeof document.createElement;

    beforeEach(() => {
        originalCreateElement = document.createElement.bind(document);
        createElementSpy = jest.spyOn(document, 'createElement');
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {
                    canPlayType: jest.fn().mockReturnValue(''),
                } as any;
            }
            return originalCreateElement(tagName);
        }) as any);
    });

    afterEach(() => {
        (global as any).MediaRecorder = originalMediaRecorder;
        createElementSpy.mockRestore();
        jest.restoreAllMocks();
    });

    it('returns null when MediaRecorder is undefined', () => {
        (global as any).MediaRecorder = undefined;
        expect(VoiceRecorderImpl.getSupportedMimeType()).toBeNull();
    });

    it('returns first supported mime type when both recording and playback support exist', () => {
        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) => type === 'audio/mp4'),
        } as any;
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {
                    canPlayType: jest.fn((type: string) => (type === 'audio/mp4' ? 'probably' : '')),
                } as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        expect(VoiceRecorderImpl.getSupportedMimeType()).toBe('audio/mp4');
    });

    it('skips recording-supported mime types that are not playable when playback support is required', () => {
        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) =>
                ['audio/aac', 'audio/webm;codecs=opus'].includes(type),
            ),
        } as any;
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {
                    canPlayType: jest.fn((type: string) => {
                        if (type === 'audio/aac') return 'maybe';
                        if (type === 'audio/webm;codecs=opus') return '';
                        return '';
                    }),
                } as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        expect(VoiceRecorderImpl.getSupportedMimeType()).toBe('audio/aac');
    });

    it('prefers the first probably over an earlier maybe without changing global ordering inside each class', () => {
        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) =>
                ['audio/mp4', 'audio/aac'].includes(type),
            ),
        } as any;
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {
                    canPlayType: jest.fn((type: string) => {
                        if (type === 'audio/mp4') return 'maybe';
                        if (type === 'audio/aac') return 'probably';
                        return '';
                    }),
                } as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        expect(VoiceRecorderImpl.getSupportedMimeType()).toBe('audio/aac');
    });

    it('returns first recording-supported mime type when playback support is not required', () => {
        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) =>
                ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus'].includes(type),
            ),
        } as any;
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {
                    canPlayType: jest.fn().mockReturnValue(''),
                } as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        expect(VoiceRecorderImpl.getSupportedMimeType({ requirePlaybackSupport: false })).toBe('audio/mp4');
    });

    it('falls back to record-only probing when audio playback probing is unavailable', () => {
        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) => type === 'audio/aac'),
        } as any;
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return {} as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        expect(VoiceRecorderImpl.getSupportedMimeType()).toBe('audio/aac');
    });
});

describe('VoiceRecorderImpl permissions', () => {
    const originalMediaDevices = (navigator as any).mediaDevices;
    const originalPermissions = (navigator as any).permissions;

    afterEach(() => {
        setNavigatorMediaDevices(originalMediaDevices);
        setNavigatorPermissions(originalPermissions);
    });

    it('uses navigator.permissions when available', async () => {
        const query = jest.fn().mockResolvedValue({ state: 'granted' });
        setNavigatorPermissions({ query });

        const result = await VoiceRecorderImpl.hasAudioRecordingPermission();

        expect(query).toHaveBeenCalledWith({ name: 'microphone' });
        expect(result).toEqual({ value: true });
    });

    it('falls back to getUserMedia when permissions are unavailable and turns the microphone off again', async () => {
        const stream = createMockStream();
        const getUserMedia = jest.fn().mockResolvedValue(stream);
        setNavigatorPermissions({});
        setNavigatorMediaDevices({ getUserMedia });

        const result = await VoiceRecorderImpl.hasAudioRecordingPermission();

        expect(getUserMedia).toHaveBeenCalled();
        expect(result).toEqual({ value: true });
        stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
    });

    it('falls back to getUserMedia when navigator.permissions is absent', async () => {
        const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
        setNavigatorPermissions(undefined);
        setNavigatorMediaDevices({ getUserMedia });

        await expect(VoiceRecorderImpl.hasAudioRecordingPermission()).resolves.toEqual({ value: true });
    });

    it('rejects with COULD_NOT_QUERY_PERMISSION_STATUS when the permissions API and mediaDevices are absent', async () => {
        setNavigatorPermissions(undefined);
        setNavigatorMediaDevices(undefined);

        await expect(VoiceRecorderImpl.hasAudioRecordingPermission()).rejects.toMatchObject({
            message: 'COULD_NOT_QUERY_PERMISSION_STATUS',
            code: 'COULD_NOT_QUERY_PERMISSION_STATUS',
        });
    });

    it('throws a permission error when getUserMedia fails in fallback', async () => {
        const getUserMedia = jest.fn().mockRejectedValue(new Error('nope'));
        setNavigatorPermissions({});
        setNavigatorMediaDevices({ getUserMedia });

        await expect(VoiceRecorderImpl.hasAudioRecordingPermission()).rejects.toThrow(
            'COULD_NOT_QUERY_PERMISSION_STATUS',
        );
    });

    it('avoids prompting when permission is already granted', async () => {
        const hasPermissionSpy = jest
            .spyOn(VoiceRecorderImpl, 'hasAudioRecordingPermission')
            .mockResolvedValue({ value: true });
        const getUserMedia = jest.fn().mockResolvedValue({});
        setNavigatorMediaDevices({ getUserMedia });

        const result = await VoiceRecorderImpl.requestAudioRecordingPermission();

        expect(result).toEqual({ value: true });
        expect(getUserMedia).not.toHaveBeenCalled();
        hasPermissionSpy.mockRestore();
    });

    it('prompts when permission is not granted and turns the microphone off again', async () => {
        const hasPermissionSpy = jest
            .spyOn(VoiceRecorderImpl, 'hasAudioRecordingPermission')
            .mockResolvedValue({ value: false });
        const stream = createMockStream();
        const getUserMedia = jest.fn().mockResolvedValue(stream);
        setNavigatorMediaDevices({ getUserMedia });

        try {
            const result = await VoiceRecorderImpl.requestAudioRecordingPermission();

            expect(getUserMedia).toHaveBeenCalled();
            expect(result).toEqual({ value: true });
            stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
        } finally {
            hasPermissionSpy.mockRestore();
        }
    });

    it('canDeviceVoiceRecord honors requirePlaybackSupport=false on web', async () => {
        const originalMediaRecorder = (global as any).MediaRecorder;
        const createElementSpy = jest.spyOn(document, 'createElement');
        const originalCreateElement = document.createElement.bind(document);

        (global as any).MediaRecorder = {
            isTypeSupported: jest.fn((type: string) => type === 'audio/webm;codecs=opus'),
        } as any;
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue({}) });
        createElementSpy.mockImplementation(((tagName: string) => {
            if (tagName === 'audio') {
                return { canPlayType: jest.fn().mockReturnValue('') } as any;
            }
            return originalCreateElement(tagName);
        }) as any);

        await expect(VoiceRecorderImpl.canDeviceVoiceRecord()).resolves.toEqual({ value: false });
        await expect(
            VoiceRecorderImpl.canDeviceVoiceRecord({ requirePlaybackSupport: false }),
        ).resolves.toEqual({ value: true });

        createElementSpy.mockRestore();
        (global as any).MediaRecorder = originalMediaRecorder;
    });
});

describe('VoiceRecorderImpl recording flow', () => {
    const originalMediaRecorder = (global as any).MediaRecorder;
    const originalFileReader = (global as any).FileReader;
    const originalMediaDevices = (navigator as any).mediaDevices;
    const originalPermissions = (navigator as any).permissions;
    const originalAudioContext = (window as any).AudioContext;
    let canPlayTypeSpy: jest.SpyInstance | undefined;
    let filesystem: ReturnType<typeof createFakeFilesystem>;

    beforeEach(() => {
        filesystem = createFakeFilesystem();
        pluginRegistry().Filesystem = filesystem;
        (global as any).MediaRecorder = MockMediaRecorder as any;
        MockMediaRecorder.instances = [];
        MockMediaRecorder.mimeTypeAfterStart = undefined;
        MockMediaRecorder.startError = undefined;
        MockMediaRecorder.suppressStartEvent = false;
        MockMediaRecorder.isTypeSupported.mockImplementation((type: string) => type === 'audio/aac');
        (global as any).FileReader = MockFileReader;
        (window as any).AudioContext = MockAudioContext;
        mockCloseAudioContext.mockClear();
        mockGetByteTimeDomainData.mockClear();
        mockDisconnectAudioSource.mockClear();
        mockCreateMediaStreamSource.mockClear();
        mockCreateAnalyser.mockClear();
        mockAudioSourceConnect.mockClear();
        setNavigatorPermissions({ query: jest.fn().mockResolvedValue({ state: 'granted' }) });
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue(createMockStream()) });
        if (
            typeof HTMLMediaElement !== 'undefined' &&
            typeof HTMLMediaElement.prototype.canPlayType === 'function'
        ) {
            canPlayTypeSpy = jest.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
        }
    });

    afterEach(() => {
        (global as any).MediaRecorder = originalMediaRecorder;
        (global as any).FileReader = originalFileReader;
        (window as any).AudioContext = originalAudioContext;
        setNavigatorMediaDevices(originalMediaDevices);
        setNavigatorPermissions(originalPermissions);
        canPlayTypeSpy?.mockRestore();
        canPlayTypeSpy = undefined;
        delete pluginRegistry().Filesystem;
        jest.restoreAllMocks();
    });

    it('records, pauses, resumes, and stops with base64 payload', async () => {
        const recorder = new VoiceRecorderImpl();

        const startResponse = await recorder.startRecording();
        expect(startResponse).toEqual({ value: true });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });

        await expect(recorder.pauseRecording()).resolves.toEqual({ value: true });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'PAUSED' });

        await expect(recorder.resumeRecording()).resolves.toEqual({ value: true });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });

        const data = await recorder.stopRecording();
        expect(data.value.recordDataBase64).toBe('BASE64_DATA');
        expect(data.value.mimeType).toBe('audio/aac');
        expect(data.value.fileExtension).toBe('aac');
        expect(data.value.msDuration).toBe(1500);
        expect('uri' in data.value).toBe(false);
        const size = new Blob(['data']).size;
        expect(data.value.sizeBytes).toBe(size);
        expect(data.value.channels).toBe(1);
        expect(data.value.sampleRate).toBeNull();
        expect(data.value.codecs).toBeNull();
        expect(data.value.averageBitrate).toBe(calculateAverageBitrate(size, 1500));

        expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
    });

    it('records to base64 without Filesystem available', async () => {
        delete pluginRegistry().Filesystem;
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();
        const data = await recorder.stopRecording();

        expect(data.value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('rejects startRecording with FAILED_TO_RECORD when directory is set but Filesystem is not available', async () => {
        delete pluginRegistry().Filesystem;
        const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
        setNavigatorMediaDevices({ getUserMedia });
        const recorder = new VoiceRecorderImpl();

        await expect(recorder.startRecording({ directory: CACHE })).rejects.toMatchObject({
            message: 'FAILED_TO_RECORD',
            code: 'FAILED_TO_RECORD',
        });
        expect(getUserMedia).not.toHaveBeenCalled();
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
    });

    it('writes the recording blob with Filesystem.writeFile when a directory is set', async () => {
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE, subDirectory: 'voice' });
        const data = await recorder.stopRecording();

        expect(filesystem.writeFile).toHaveBeenCalledTimes(1);
        const options = filesystem.writeFile.mock.calls[0][0] as unknown as {
            data: Blob;
            directory: string;
            path: string;
            recursive: boolean;
        };
        expect(options.data).toBeInstanceOf(Blob);
        expect(options.data.size).toBe(new Blob(['data']).size);
        expect(options.directory).toBe('CACHE');
        expect(options.path).toMatch(/^voice\/recording-\d+\.aac$/);
        expect(options.recursive).toBe(true);
        expect(filesystem.getUri).toHaveBeenCalledWith({ directory: 'CACHE', path: options.path });
        expect(data.value.uri).toBe(`file:///cache/${options.path}`);
    });

    it('returns only the uri when recording to a directory', async () => {
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE, subDirectory: 'voice' });
        const data = await recorder.stopRecording();

        expect(data.value.uri).toMatch(/^file:\/\/\/cache\/voice\/recording-\d+\.aac$/);
        expect('recordDataBase64' in data.value).toBe(false);
        expect(data.value.mimeType).toBe('audio/aac');
        expect(data.value.fileExtension).toBe('aac');
        expect(data.value.msDuration).toBe(1500);
        const size = new Blob(['data']).size;
        expect(data.value.sizeBytes).toBe(size);
        expect(data.value.channels).toBe(1);
        expect(data.value.sampleRate).toBeNull();
        expect(data.value.codecs).toBeNull();
        expect(data.value.averageBitrate).toBe(calculateAverageBitrate(size, 1500));
    });

    it('keeps the MIME type chosen at start when the browser reports it in another form', async () => {
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE, subDirectory: 'voice' });
        // Browsers may normalize the type string after start(), so it no longer matches the plugin's own key.
        (MockMediaRecorder.instances[0] as unknown as { mimeType: string }).mimeType = 'audio/aac;codecs=foo';
        const data = await recorder.stopRecording();

        expect(data.value.uri).toMatch(/^file:\/\/\/cache\/voice\/recording-\d+\.aac$/);
        expect(data.value.mimeType).toBe('audio/aac');
        expect(data.value.fileExtension).toBe('aac');
        expect(data.value.codecs).toBe('foo');
    });

    it('returns normalized current amplitude while recording and zero otherwise', async () => {
        const recorder = new VoiceRecorderImpl();

        expect(await recorder.getCurrentAmplitude()).toEqual({ value: 0 });

        await recorder.startRecording();
        const amplitude = await recorder.getCurrentAmplitude();

        expect(amplitude.value).toBeGreaterThan(0);
        expect(amplitude.value).toBeLessThanOrEqual(1);
        expect(mockGetByteTimeDomainData).toHaveBeenCalledTimes(1);

        await recorder.pauseRecording();
        expect(await recorder.getCurrentAmplitude()).toEqual({ value: 0 });

        await recorder.resumeRecording();
        await recorder.stopRecording();
        expect(await recorder.getCurrentAmplitude()).toEqual({ value: 0 });
        expect(mockDisconnectAudioSource).toHaveBeenCalled();
        expect(mockCloseAudioContext).toHaveBeenCalled();
    });

    it('returns zero amplitude when Web Audio is unavailable', async () => {
        (window as any).AudioContext = undefined;
        (window as any).webkitAudioContext = undefined;
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();

        expect(await recorder.getCurrentAmplitude()).toEqual({ value: 0 });
        expect(mockCreateMediaStreamSource).not.toHaveBeenCalled();

        await recorder.stopRecording();
    });

    it('keeps recording when Web Audio metering setup fails', async () => {
        class ThrowingAudioContext extends MockAudioContext {
            public createMediaStreamSource(): MediaStreamAudioSourceNode {
                throw new Error('metering failed');
            }
        }
        (window as any).AudioContext = ThrowingAudioContext;
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();

        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });
        expect(await recorder.getCurrentAmplitude()).toEqual({ value: 0 });

        await recorder.stopRecording();
    });

    it('ignores source disconnect failures during cleanup', async () => {
        mockDisconnectAudioSource.mockImplementationOnce(() => {
            throw new Error('already disconnected');
        });
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();
        await recorder.stopRecording();

        expect(mockDisconnectAudioSource).toHaveBeenCalled();
        expect(mockCloseAudioContext).toHaveBeenCalled();
    });

    it('rejects with FAILED_TO_FETCH_RECORDING when writing the file fails', async () => {
        const cause = new Error('QuotaExceededError');
        filesystem.writeFile.mockRejectedValueOnce(cause);
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE });

        await expect(recorder.stopRecording()).rejects.toMatchObject({
            message: 'FAILED_TO_FETCH_RECORDING',
            code: 'FAILED_TO_FETCH_RECORDING',
            cause,
        });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
    });

    it('rejects with FAILED_TO_FETCH_RECORDING when the uri lookup fails', async () => {
        filesystem.getUri.mockRejectedValueOnce(new Error('getUri failed'));
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE });

        await expect(recorder.stopRecording()).rejects.toMatchObject({
            message: 'FAILED_TO_FETCH_RECORDING',
            code: 'FAILED_TO_FETCH_RECORDING',
        });
    });

    it('rejects with FAILED_TO_FETCH_RECORDING when the duration cannot be read', async () => {
        (getBlobAudioInfo as jest.Mock).mockRejectedValueOnce(new Error('decode failed'));
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();

        await expect(recorder.stopRecording()).rejects.toMatchObject({
            message: 'FAILED_TO_FETCH_RECORDING',
            code: 'FAILED_TO_FETCH_RECORDING',
        });
    });

    it('throws when starting while already recording', async () => {
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording();
        await expect(recorder.startRecording()).rejects.toMatchObject({ message: 'ALREADY_RECORDING', code: 'ALREADY_RECORDING' });
    });

    it('rejects a second start while the first is still waiting for the microphone', async () => {
        const access = deferred<ReturnType<typeof createMockStream>>();
        const getUserMedia = jest.fn().mockReturnValueOnce(access.promise);
        setNavigatorMediaDevices({ getUserMedia });
        const recorder = new VoiceRecorderImpl();

        const startA = recorder.startRecording();
        await expect(recorder.startRecording()).rejects.toMatchObject({
            message: 'ALREADY_RECORDING',
            code: 'ALREADY_RECORDING',
        });

        access.resolve(createMockStream());
        await expect(startA).resolves.toEqual({ value: true });
        expect(getUserMedia).toHaveBeenCalledTimes(1);
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });
        expect((await recorder.stopRecording()).value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('releases only its own reservation when microphone access fails', async () => {
        const access = deferred<ReturnType<typeof createMockStream>>();
        const getUserMedia = jest.fn().mockReturnValueOnce(access.promise).mockResolvedValue(createMockStream());
        setNavigatorMediaDevices({ getUserMedia });
        const recorder = new VoiceRecorderImpl();

        const startA = recorder.startRecording();
        await expect(recorder.startRecording()).rejects.toMatchObject({ code: 'ALREADY_RECORDING' });

        access.reject(new Error('NotAllowedError'));
        await expect(startA).rejects.toMatchObject({ message: 'FAILED_TO_RECORD', code: 'FAILED_TO_RECORD' });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });

        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
        expect((await recorder.stopRecording()).value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('stops the microphone when no recording format is left after access is granted', async () => {
        const stream = createMockStream();
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue(stream) });
        jest.spyOn(VoiceRecorderImpl, 'getSupportedMimeType').mockReturnValueOnce('audio/aac').mockReturnValueOnce(null);
        const recorder = new VoiceRecorderImpl();

        await expect(recorder.startRecording()).rejects.toMatchObject({ code: 'FAILED_TO_RECORD' });

        stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
        expect(MockMediaRecorder.instances).toHaveLength(0);
        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
    });

    it('rejects start, pause, resume and a second stop until the browser delivers the stopped recording', async () => {
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording();
        const recorderA = MockMediaRecorder.instances[0];
        recorderA.holdStopEvent = true;
        const stopSpy = jest.spyOn(recorderA, 'stop');

        const stopA = recorder.stopRecording();

        await expect(recorder.startRecording()).rejects.toMatchObject({
            message: 'ALREADY_RECORDING',
            code: 'ALREADY_RECORDING',
        });
        const notStarted = { message: 'RECORDING_HAS_NOT_STARTED', code: 'RECORDING_HAS_NOT_STARTED' };
        // pauseRecording() and resumeRecording() throw synchronously; the async wrapper turns that into a rejection.
        await expect((async () => recorder.pauseRecording())()).rejects.toMatchObject(notStarted);
        await expect((async () => recorder.resumeRecording())()).rejects.toMatchObject(notStarted);
        await expect(recorder.stopRecording()).rejects.toMatchObject(notStarted);
        expect(stopSpy).toHaveBeenCalledTimes(1);

        recorderA.deliverStopEvent();
        expect((await stopA).value.recordDataBase64).toBe('BASE64_DATA');
        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
    });

    it('fails the stopped recording when the browser does not deliver it in time', async () => {
        const recorder = new VoiceRecorderImpl();
        const streamA = createMockStream();
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValueOnce(streamA).mockResolvedValue(createMockStream()) });
        await recorder.startRecording({ directory: CACHE });
        const recorderA = MockMediaRecorder.instances[0];
        recorderA.holdStopEvent = true;

        jest.useFakeTimers();
        let stopA: Promise<unknown>;
        try {
            stopA = recorder.stopRecording();
            jest.advanceTimersByTime(5000);
        } finally {
            jest.useRealTimers();
        }

        await expect(stopA).rejects.toMatchObject({
            message: 'FAILED_TO_FETCH_RECORDING',
            code: 'FAILED_TO_FETCH_RECORDING',
        });
        streamA.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());

        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
        // A stop event that arrives after all must neither write A nor touch B.
        recorderA.deliverStopEvent();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(filesystem.writeFile).not.toHaveBeenCalled();
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });
        expect((await recorder.stopRecording()).value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('starts the next recording while the previous one is still being written', async () => {
        const write = deferred<{ uri: string }>();
        filesystem.writeFile.mockReturnValueOnce(write.promise);
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE, subDirectory: 'voice' });
        const stopA = recorder.stopRecording();
        await waitFor(() => filesystem.writeFile.mock.calls.length === 1);

        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });

        write.resolve({ uri: 'unused' });
        expect((await stopA).value.uri).toMatch(/^file:\/\/\/cache\/voice\/recording-\d+\.aac$/);
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });

        const dataB = await recorder.stopRecording();
        expect(dataB.value.recordDataBase64).toBe('BASE64_DATA');
        expect('uri' in dataB.value).toBe(false);
    });

    it('keeps recording normally while a previous write never settles', async () => {
        filesystem.writeFile.mockReturnValueOnce(new Promise(() => undefined));
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording({ directory: CACHE });
        void recorder.stopRecording();
        await waitFor(() => filesystem.writeFile.mock.calls.length === 1);

        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
        expect((await recorder.stopRecording()).value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('starts the next recording while the previous duration read is pending', async () => {
        const duration = deferred<{ durationSeconds: number; channels: number | null }>();
        (getBlobAudioInfo as jest.Mock).mockReturnValueOnce(duration.promise);
        const recorder = new VoiceRecorderImpl();

        await recorder.startRecording();
        const durationReads = (getBlobAudioInfo as jest.Mock).mock.calls.length;
        const stopA = recorder.stopRecording();
        await waitFor(() => (getBlobAudioInfo as jest.Mock).mock.calls.length > durationReads);

        await expect(recorder.startRecording()).resolves.toEqual({ value: true });

        duration.resolve({ durationSeconds: 2, channels: 1 });
        expect((await stopA).value.msDuration).toBe(2000);
        expect((await recorder.stopRecording()).value.msDuration).toBe(1500);
    });

    it('a late error from the previous recorder does not stop the next recording', async () => {
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording();
        await recorder.stopRecording();

        await recorder.startRecording();
        MockMediaRecorder.instances[0].onerror?.();

        expect(await recorder.getCurrentStatus()).toEqual({ status: 'RECORDING' });
        expect(MockMediaRecorder.instances[1].state).toBe('recording');
        expect((await recorder.stopRecording()).value.recordDataBase64).toBe('BASE64_DATA');
    });

    it('releases the microphone when the recorder fails while recording', async () => {
        const stream = createMockStream();
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue(stream) });
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording();

        MockMediaRecorder.instances[0].onerror?.();

        stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
        expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
    });

    it('an error before the stop event fails the recording and writes nothing', async () => {
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording({ directory: CACHE });
        const recorderA = MockMediaRecorder.instances[0];
        recorderA.holdStopEvent = true;

        const stopA = recorder.stopRecording();
        recorderA.onerror?.();
        recorderA.deliverStopEvent();

        await expect(stopA).rejects.toMatchObject({ message: 'FAILED_TO_RECORD', code: 'FAILED_TO_RECORD' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(filesystem.writeFile).not.toHaveBeenCalled();
        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
    });

    it('cleans up and releases the microphone when MediaRecorder.stop throws', async () => {
        const stream = createMockStream();
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue(stream) });
        const recorder = new VoiceRecorderImpl();
        await recorder.startRecording();
        jest.spyOn(MockMediaRecorder.instances[0], 'stop').mockImplementation(() => {
            throw new Error('InvalidStateError');
        });
        // The cleanup tries stop() once more and logs that it failed.
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        await expect(recorder.stopRecording()).rejects.toMatchObject({
            message: 'FAILED_TO_FETCH_RECORDING',
            code: 'FAILED_TO_FETCH_RECORDING',
        });
        expect(warn).toHaveBeenCalledWith('Failed to stop recording during cleanup');
        stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
        await expect(recorder.startRecording()).resolves.toEqual({ value: true });
    });

    it('throws when stopping without an active recording', async () => {
        const recorder = new VoiceRecorderImpl();
        await expect(recorder.stopRecording()).rejects.toMatchObject({ message: 'RECORDING_HAS_NOT_STARTED', code: 'RECORDING_HAS_NOT_STARTED' });
    });

    it('throws when device cannot record', async () => {
        const canRecordSpy = jest
            .spyOn(VoiceRecorderImpl, 'canDeviceVoiceRecord')
            .mockResolvedValue({ value: false });
        const recorder = new VoiceRecorderImpl();

        await expect(recorder.startRecording()).rejects.toMatchObject({ message: 'DEVICE_CANNOT_VOICE_RECORD', code: 'DEVICE_CANNOT_VOICE_RECORD' });

        canRecordSpy.mockRestore();
    });

    it('throws when microphone permission is missing', async () => {
        const canRecordSpy = jest
            .spyOn(VoiceRecorderImpl, 'canDeviceVoiceRecord')
            .mockResolvedValue({ value: true });
        const hasPermissionSpy = jest
            .spyOn(VoiceRecorderImpl, 'hasAudioRecordingPermission')
            .mockResolvedValue({ value: false });
        const recorder = new VoiceRecorderImpl();

        await expect(recorder.startRecording()).rejects.toMatchObject({ message: 'MISSING_PERMISSION', code: 'MISSING_PERMISSION' });

        canRecordSpy.mockRestore();
        hasPermissionSpy.mockRestore();
    });

    it('throws when getUserMedia fails', async () => {
        setNavigatorMediaDevices({ getUserMedia: jest.fn().mockRejectedValue(new Error('nope')) });
        const recorder = new VoiceRecorderImpl();

        await expect(recorder.startRecording()).rejects.toMatchObject({ message: 'FAILED_TO_RECORD', code: 'FAILED_TO_RECORD' });
    });

    describe('with format m4a', () => {
        const AAC_IN_MP4 = 'audio/mp4;codecs="mp4a.40.2"';

        const supportTypes = (...types: string[]) =>
            MockMediaRecorder.isTypeSupported.mockImplementation((type: string) => types.includes(type));

        it('records AAC in MP4 and reports a bare MIME type with the codecs separately', async () => {
            supportTypes('audio/aac', AAC_IN_MP4);
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a' });
            const data = await recorder.stopRecording();

            expect(MockMediaRecorder.instances[0].mimeType).toBe(AAC_IN_MP4);
            expect(data.value.mimeType).toBe('audio/mp4');
            expect(data.value.fileExtension).toBe('m4a');
            expect(data.value.codecs).toBe('mp4a.40.2');
        });

        it('names the written file .m4a', async () => {
            supportTypes(AAC_IN_MP4);
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a', directory: CACHE, subDirectory: 'voice' });
            const data = await recorder.stopRecording();

            expect(data.value.uri).toMatch(/^file:\/\/\/cache\/voice\/recording-\d+\.m4a$/);
            expect(data.value.mimeType).toBe('audio/mp4');
        });

        it('accepts the unquoted codecs key', async () => {
            supportTypes('audio/mp4;codecs=mp4a.40.2');
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a' });
            const data = await recorder.stopRecording();

            expect(MockMediaRecorder.instances[0].mimeType).toBe('audio/mp4;codecs=mp4a.40.2');
            expect(data.value.mimeType).toBe('audio/mp4');
            expect(data.value.codecs).toBe('mp4a.40.2');
        });

        it('does not use the bare audio/mp4 key, whose codec the browser chooses', async () => {
            supportTypes('audio/mp4', 'audio/aac');
            const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
            setNavigatorMediaDevices({ getUserMedia });
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({
                message: 'FORMAT_NOT_SUPPORTED',
                code: 'FORMAT_NOT_SUPPORTED',
            });
            expect(getUserMedia).not.toHaveBeenCalled();
        });

        it('rejects before using the microphone when the browser cannot record MP4, and a default retry works', async () => {
            supportTypes('audio/webm;codecs=opus');
            const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
            setNavigatorMediaDevices({ getUserMedia });
            const query = jest.fn().mockResolvedValue({ state: 'granted' });
            setNavigatorPermissions({ query });
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({
                message: 'FORMAT_NOT_SUPPORTED',
                code: 'FORMAT_NOT_SUPPORTED',
            });
            expect(getUserMedia).not.toHaveBeenCalled();
            expect(query).not.toHaveBeenCalled();
            expect(MockMediaRecorder.instances).toHaveLength(0);
            expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });

            await expect(recorder.startRecording()).resolves.toEqual({ value: true });
            expect((await recorder.stopRecording()).value.mimeType).toBe('audio/webm;codecs=opus');
        });

        it.each(['mp3', 'M4A', ''])('rejects the unknown format %p before anything else', async (format) => {
            const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
            setNavigatorMediaDevices({ getUserMedia });
            delete pluginRegistry().Filesystem;
            const recorder = new VoiceRecorderImpl();

            await expect(
                recorder.startRecording({ format: format as never, directory: CACHE }),
            ).rejects.toMatchObject({ message: 'FORMAT_NOT_SUPPORTED', code: 'FORMAT_NOT_SUPPORTED' });
            expect(getUserMedia).not.toHaveBeenCalled();
            expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
        });

        it('reports DEVICE_CANNOT_VOICE_RECORD rather than FORMAT_NOT_SUPPORTED when nothing can be recorded', async () => {
            supportTypes();
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({
                code: 'DEVICE_CANNOT_VOICE_RECORD',
            });
        });

        it('rejects and releases everything when the started recorder reports another codec', async () => {
            supportTypes('audio/aac', AAC_IN_MP4);
            const stream = createMockStream();
            setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValueOnce(stream).mockResolvedValue(createMockStream()) });
            MockMediaRecorder.mimeTypeAfterStart = 'audio/mp4;codecs=opus';
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({
                message: 'FORMAT_NOT_SUPPORTED',
                code: 'FORMAT_NOT_SUPPORTED',
            });
            stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
            expect(MockMediaRecorder.instances[0].state).toBe('inactive');
            expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(filesystem.writeFile).not.toHaveBeenCalled();

            MockMediaRecorder.mimeTypeAfterStart = undefined;
            await expect(recorder.startRecording()).resolves.toEqual({ value: true });
            expect((await recorder.stopRecording()).value.mimeType).toBe(AAC_IN_MP4);
        });

        it('requests the m4a capture and encoder preferences', async () => {
            supportTypes(AAC_IN_MP4);
            const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
            setNavigatorMediaDevices({ getUserMedia });
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a' });

            expect(getUserMedia).toHaveBeenCalledWith({
                audio: { channelCount: { ideal: 1 }, sampleRate: { ideal: 44100 } },
            });
            expect(MockMediaRecorder.instances[0].options).toEqual({ mimeType: AAC_IN_MP4, audioBitsPerSecond: 64000 });
            await recorder.stopRecording();
        });

        it('keeps the browser defaults without a format', async () => {
            const getUserMedia = jest.fn().mockResolvedValue(createMockStream());
            setNavigatorMediaDevices({ getUserMedia });
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording();

            expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
            expect(MockMediaRecorder.instances[0].options).toEqual({ mimeType: 'audio/aac' });
            await recorder.stopRecording();
        });

        it('turns every microphone stream off when the format check fails without a Permissions API', async () => {
            supportTypes(AAC_IN_MP4);
            setNavigatorPermissions(undefined);
            const permissionStream = createMockStream();
            const recordingStream = createMockStream();
            setNavigatorMediaDevices({
                getUserMedia: jest
                    .fn()
                    .mockResolvedValueOnce(permissionStream)
                    .mockResolvedValueOnce(recordingStream)
                    .mockResolvedValue(createMockStream()),
            });
            MockMediaRecorder.mimeTypeAfterStart = 'audio/mp4;codecs=opus';
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({ code: 'FORMAT_NOT_SUPPORTED' });

            [...permissionStream.tracks, ...recordingStream.tracks].forEach((track) => expect(track.stop).toHaveBeenCalled());
            MockMediaRecorder.mimeTypeAfterStart = undefined;
            await expect(recorder.startRecording()).resolves.toEqual({ value: true });
            await recorder.stopRecording();
        });

        it('fails the recording when the delivered data is not the requested format', async () => {
            supportTypes(AAC_IN_MP4);
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a', directory: CACHE });
            MockMediaRecorder.instances[0].mimeType = 'audio/mp4;codecs=opus';

            await expect(recorder.stopRecording()).rejects.toMatchObject({ code: 'FAILED_TO_FETCH_RECORDING' });
            expect(filesystem.writeFile).not.toHaveBeenCalled();
            await expect(recorder.startRecording()).resolves.toEqual({ value: true });
            await recorder.stopRecording();
        });

        it('keeps the recorded codecs although the browser resets mimeType at stop', async () => {
            supportTypes('audio/webm');
            MockMediaRecorder.mimeTypeAfterStart = 'audio/webm;codecs=opus';
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording();
            const data = await recorder.stopRecording();

            expect(MockMediaRecorder.instances[0].mimeType).toBe('audio/webm');
            expect(data.value.codecs).toBe('opus');
        });

        it('rejects and turns the microphone off when the start event does not arrive in time', async () => {
            supportTypes(AAC_IN_MP4);
            MockMediaRecorder.suppressStartEvent = true;
            const stream = createMockStream();
            setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValueOnce(stream).mockResolvedValue(createMockStream()) });
            const recorder = new VoiceRecorderImpl();

            jest.useFakeTimers();
            try {
                const start = recorder.startRecording({ format: 'm4a' });
                const outcome = expect(start).rejects.toMatchObject({ code: 'FAILED_TO_RECORD' });
                await jest.advanceTimersByTimeAsync(3000);
                await outcome;
            } finally {
                jest.useRealTimers();
            }

            stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
            expect(MockMediaRecorder.instances[0].state).toBe('inactive');
            MockMediaRecorder.suppressStartEvent = false;
            await expect(recorder.startRecording()).resolves.toEqual({ value: true });
            await recorder.stopRecording();
        });

        it('rejects when the started recorder reports another container', async () => {
            supportTypes(AAC_IN_MP4);
            MockMediaRecorder.mimeTypeAfterStart = 'audio/webm;codecs=opus';
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({ code: 'FORMAT_NOT_SUPPORTED' });
        });

        it('treats a null format like an omitted one', async () => {
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: null as never });
            const data = await recorder.stopRecording();

            expect(data.value.mimeType).toBe('audio/aac');
        });

        it('turns the microphone off when the recorder cannot start', async () => {
            supportTypes(AAC_IN_MP4);
            const stream = createMockStream();
            setNavigatorMediaDevices({ getUserMedia: jest.fn().mockResolvedValue(stream) });
            MockMediaRecorder.startError = new Error('NotSupportedError');
            const recorder = new VoiceRecorderImpl();

            await expect(recorder.startRecording({ format: 'm4a' })).rejects.toMatchObject({ code: 'FAILED_TO_RECORD' });
            stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled());
            expect(await recorder.getCurrentStatus()).toEqual({ status: 'NONE' });
        });

        it('reports the codecs of a default recording only when the recorder confirms them', async () => {
            supportTypes('audio/webm;codecs=opus');
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording();
            MockMediaRecorder.instances[0].mimeType = 'audio/webm';
            const data = await recorder.stopRecording();

            expect(data.value.mimeType).toBe('audio/webm;codecs=opus');
            expect(data.value.codecs).toBeNull();
        });

        it('accepts a started recorder that reports MP4 without codecs', async () => {
            supportTypes(AAC_IN_MP4);
            MockMediaRecorder.mimeTypeAfterStart = 'audio/mp4';
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording({ format: 'm4a' });
            const data = await recorder.stopRecording();

            expect(data.value.mimeType).toBe('audio/mp4');
            expect(data.value.codecs).toBe('mp4a.40.2');
        });

        it('keeps the default MIME type with codec parameters when no format is requested', async () => {
            supportTypes(AAC_IN_MP4, 'audio/aac');
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording();
            const data = await recorder.stopRecording();

            expect(data.value.mimeType).toBe(AAC_IN_MP4);
            expect(data.value.fileExtension).toBe('m4a');
        });

        it('a late stop event of a default recording does not change the next m4a recording', async () => {
            supportTypes('audio/aac', AAC_IN_MP4);
            // Playback probing keeps AAC in MP4 out of the default selection, so the two recordings differ.
            canPlayTypeSpy?.mockImplementation((type: string) => (type === 'audio/aac' ? 'probably' : 'maybe'));
            const recorder = new VoiceRecorderImpl();

            await recorder.startRecording();
            const first = MockMediaRecorder.instances[0];
            first.holdStopEvent = true;
            const stopA = recorder.stopRecording();
            first.deliverStopEvent();
            const dataA = await stopA;

            await recorder.startRecording({ format: 'm4a' });
            first.deliverStopEvent();
            const dataB = await recorder.stopRecording();

            expect(dataA.value.mimeType).toBe('audio/aac');
            expect(dataB.value.mimeType).toBe('audio/mp4');
            expect(dataB.value.codecs).toBe('mp4a.40.2');
        });
    });
});

describe('VoiceRecorderImpl.getSupportedFormats', () => {
    const originalMediaRecorder = (global as any).MediaRecorder;
    const originalMediaDevices = (navigator as any).mediaDevices;
    const originalPermissions = (navigator as any).permissions;
    let canPlayType: jest.Mock;
    let getUserMedia: jest.Mock;
    let query: jest.Mock;

    const supportTypes = (...types: string[]) => {
        (global as any).MediaRecorder = { isTypeSupported: jest.fn((type: string) => types.includes(type)) };
    };

    beforeEach(() => {
        canPlayType = jest.fn().mockReturnValue('probably');
        const originalCreateElement = document.createElement.bind(document);
        jest.spyOn(document, 'createElement').mockImplementation(((tagName: string) =>
            tagName === 'audio' ? ({ canPlayType } as any) : originalCreateElement(tagName)) as any);
        getUserMedia = jest.fn();
        query = jest.fn();
        setNavigatorMediaDevices({ getUserMedia });
        setNavigatorPermissions({ query });
    });

    afterEach(() => {
        (global as any).MediaRecorder = originalMediaRecorder;
        setNavigatorMediaDevices(originalMediaDevices);
        setNavigatorPermissions(originalPermissions);
        jest.restoreAllMocks();
        expect(getUserMedia).not.toHaveBeenCalled();
        expect(query).not.toHaveBeenCalled();
    });

    it('lists m4a when the browser records AAC in MP4', async () => {
        supportTypes('audio/mp4;codecs="mp4a.40.2"');
        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: ['m4a'] });
    });

    it('lists nothing when the browser records only WebM', async () => {
        supportTypes('audio/webm;codecs=opus');
        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: [] });
    });

    it('lists nothing when the browser records only bare audio/mp4', async () => {
        supportTypes('audio/mp4');
        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: [] });
    });

    it('applies requirePlaybackSupport like startRecording', async () => {
        supportTypes('audio/mp4;codecs="mp4a.40.2"');
        canPlayType.mockReturnValue('');

        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: [] });
        await expect(VoiceRecorderImpl.getSupportedFormats({ requirePlaybackSupport: true })).resolves.toEqual({ formats: [] });
        await expect(VoiceRecorderImpl.getSupportedFormats({ requirePlaybackSupport: false })).resolves.toEqual({
            formats: ['m4a'],
        });
    });

    it('lists nothing without microphone access', async () => {
        supportTypes('audio/mp4;codecs="mp4a.40.2"');
        setNavigatorMediaDevices(undefined);

        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: [] });
    });

    it('lists nothing when MediaRecorder is unavailable', async () => {
        (global as any).MediaRecorder = undefined;
        await expect(VoiceRecorderImpl.getSupportedFormats()).resolves.toEqual({ formats: [] });
    });
});
