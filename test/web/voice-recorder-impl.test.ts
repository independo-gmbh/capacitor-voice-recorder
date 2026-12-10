import { Capacitor } from '@capacitor/core';
import type { Directory } from '@capacitor/filesystem';

import getBlobDuration from '../../src/platform/web/get-blob-duration';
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
    default: jest.fn(async () => 1.5),
}));

/** A media stream whose tracks stay the same objects, so tests can check that they were stopped. */
const createMockStream = () => {
    const tracks = [{ stop: jest.fn() }, { stop: jest.fn() }];
    return { tracks, getTracks: () => tracks };
};

/**
 * Stands in for the browser MediaRecorder. Like browsers, `stop()` changes the state at once but dispatches
 * the final `dataavailable` and the `stop` event in a later task, after `stop()` has returned. Set
 * `holdStopEvent` to keep those events back until the test calls `deliverStopEvent()`.
 */
class MockMediaRecorder {
    public static isTypeSupported = jest.fn((type: string) => type === 'audio/aac');
    /** Every recorder created in the current test, in creation order. */
    public static instances: MockMediaRecorder[] = [];
    public state: 'inactive' | 'recording' | 'paused' = 'inactive';
    public stream: { getTracks: () => { stop: () => void }[] };
    public onerror?: () => void;
    public onstop?: () => void | Promise<void>;
    public ondataavailable?: (event: { data: Blob }) => void;
    public holdStopEvent = false;

    public constructor(stream: { getTracks: () => { stop: () => void }[] }) {
        this.stream = stream;
        MockMediaRecorder.instances.push(this);
    }

    public start(): void {
        this.state = 'recording';
    }

    public stop(): void {
        this.state = 'inactive';
        if (!this.holdStopEvent) {
            setTimeout(() => this.deliverStopEvent(), 0);
        }
    }

    /** Dispatches the final `dataavailable` and the `stop` event, as the browser does after `stop()`. */
    public deliverStopEvent(): void {
        this.ondataavailable?.({ data: new Blob(['data'], { type: 'audio/aac' }) });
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

    it('falls back to getUserMedia when permissions are unavailable', async () => {
        const getUserMedia = jest.fn().mockResolvedValue({});
        setNavigatorPermissions({});
        setNavigatorMediaDevices({ getUserMedia });

        const result = await VoiceRecorderImpl.hasAudioRecordingPermission();

        expect(getUserMedia).toHaveBeenCalled();
        expect(result).toEqual({ value: true });
    });

    it('falls back to getUserMedia when navigator.permissions is absent', async () => {
        const getUserMedia = jest.fn().mockResolvedValue({});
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

    it('prompts when permission is not granted', async () => {
        const hasPermissionSpy = jest
            .spyOn(VoiceRecorderImpl, 'hasAudioRecordingPermission')
            .mockResolvedValue({ value: false });
        const getUserMedia = jest.fn().mockResolvedValue({});
        setNavigatorMediaDevices({ getUserMedia });

        const result = await VoiceRecorderImpl.requestAudioRecordingPermission();

        expect(getUserMedia).toHaveBeenCalled();
        expect(result).toEqual({ value: true });
        hasPermissionSpy.mockRestore();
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
        (getBlobDuration as jest.Mock).mockRejectedValueOnce(new Error('decode failed'));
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
});
