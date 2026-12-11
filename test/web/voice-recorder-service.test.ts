import { Directory } from '@capacitor/filesystem';

import { VoiceRecorderService } from '../../src/service/VoiceRecorderService';
import type { VoiceRecorderPlatform } from '../../src/service/VoiceRecorderService';

const createPlatform = (overrides: Partial<VoiceRecorderPlatform> = {}): VoiceRecorderPlatform => {
    return {
        canDeviceVoiceRecord: jest.fn().mockResolvedValue({ value: true }),
        hasAudioRecordingPermission: jest.fn().mockResolvedValue({ value: true }),
        requestAudioRecordingPermission: jest.fn().mockResolvedValue({ value: true }),
        startRecording: jest.fn().mockResolvedValue({ value: true }),
        stopRecording: jest
            .fn()
            .mockResolvedValue({
                value: {
                    recordDataBase64: '',
                    msDuration: 1234,
                    mimeType: 'audio/aac',
                    fileExtension: 'aac',
                    uri: 'file:///tmp/recording.aac',
                },
            }),
        pauseRecording: jest.fn().mockResolvedValue({ value: true }),
        resumeRecording: jest.fn().mockResolvedValue({ value: true }),
        getCurrentStatus: jest.fn().mockResolvedValue({ status: 'NONE' }),
        getCurrentAmplitude: jest.fn().mockResolvedValue({ value: 0.5 }),
        getSupportedFormats: jest.fn().mockResolvedValue({ formats: ['m4a'] }),
        ...overrides,
    };
};

describe('VoiceRecorderService', () => {
    it('delegates to the platform for simple calls', async () => {
        const platform = createPlatform();
        const service = new VoiceRecorderService(platform);

        await service.canDeviceVoiceRecord();
        await service.hasAudioRecordingPermission();
        await service.requestAudioRecordingPermission();
        await service.startRecording({ directory: Directory.Cache, subDirectory: 'tests' });
        await service.pauseRecording();
        await service.resumeRecording();
        await service.getCurrentStatus();
        await service.getCurrentAmplitude();
        await expect(service.getSupportedFormats({ requirePlaybackSupport: false })).resolves.toEqual({ formats: ['m4a'] });

        expect(platform.canDeviceVoiceRecord).toHaveBeenCalledTimes(1);
        expect(platform.hasAudioRecordingPermission).toHaveBeenCalledTimes(1);
        expect(platform.requestAudioRecordingPermission).toHaveBeenCalledTimes(1);
        expect(platform.startRecording).toHaveBeenCalledWith({ directory: Directory.Cache, subDirectory: 'tests' });
        expect(platform.pauseRecording).toHaveBeenCalledTimes(1);
        expect(platform.resumeRecording).toHaveBeenCalledTimes(1);
        expect(platform.getCurrentStatus).toHaveBeenCalledTimes(1);
        expect(platform.getCurrentAmplitude).toHaveBeenCalledTimes(1);
        expect(platform.getSupportedFormats).toHaveBeenCalledWith({ requirePlaybackSupport: false });
    });

    it('returns the uri without an empty recordDataBase64', async () => {
        const platform = createPlatform({
            stopRecording: jest.fn().mockResolvedValue({
                value: {
                    recordDataBase64: '',
                    msDuration: 42,
                    mimeType: 'audio/aac',
                    fileExtension: 'aac',
                    uri: 'file:///tmp/recording.aac',
                    codecs: 'opus',
                    sampleRate: null,
                    channels: 1,
                    averageBitrate: 1000,
                    sizeBytes: 5,
                },
            }),
        });
        const service = new VoiceRecorderService(platform);

        const result = await service.stopRecording();

        expect(result.value).toEqual({
            msDuration: 42,
            mimeType: 'audio/aac',
            fileExtension: 'aac',
            uri: 'file:///tmp/recording.aac',
            codecs: 'opus',
            sampleRate: null,
            channels: 1,
            averageBitrate: 1000,
            sizeBytes: 5,
        });
    });

    it('returns recordDataBase64 without uri, and null for metadata the platform did not report', async () => {
        const platform = createPlatform({
            stopRecording: jest.fn().mockResolvedValue({
                value: {
                    recordDataBase64: 'BASE64',
                    msDuration: 42,
                    mimeType: 'audio/webm',
                    fileExtension: 'webm',
                    sizeBytes: 5,
                },
            }),
        });
        const service = new VoiceRecorderService(platform);

        const result = await service.stopRecording();

        expect(result.value).toStrictEqual({
            recordDataBase64: 'BASE64',
            msDuration: 42,
            mimeType: 'audio/webm',
            fileExtension: 'webm',
            codecs: null,
            sampleRate: null,
            channels: null,
            averageBitrate: null,
            sizeBytes: 5,
        });
    });

    it('rejects with EMPTY_RECORDING when the platform returns neither uri nor base64', async () => {
        const platform = createPlatform({
            stopRecording: jest.fn().mockResolvedValue({
                value: { recordDataBase64: '', msDuration: 42, mimeType: 'audio/webm', fileExtension: 'webm' },
            }),
        });
        const service = new VoiceRecorderService(platform);

        await expect(service.stopRecording()).rejects.toMatchObject({
            message: 'EMPTY_RECORDING',
            code: 'EMPTY_RECORDING',
        });
    });

    it('passes platform errors through unchanged', async () => {
        const error = Object.assign(new Error('MISSING_PERMISSION'), { code: 'MISSING_PERMISSION' });
        const platform = createPlatform({
            startRecording: jest.fn().mockRejectedValue(error),
        });
        const service = new VoiceRecorderService(platform);

        await expect(service.startRecording()).rejects.toBe(error);
        expect(error.code).toBe('MISSING_PERMISSION');
    });
});

describe('VoiceRecorderService error boundary', () => {
    const unexpected = () => new TypeError("Cannot read properties of undefined (reading 'query')");

    it.each([
        ['canDeviceVoiceRecord', 'DEVICE_CANNOT_VOICE_RECORD'],
        ['hasAudioRecordingPermission', 'COULD_NOT_QUERY_PERMISSION_STATUS'],
        ['requestAudioRecordingPermission', 'COULD_NOT_QUERY_PERMISSION_STATUS'],
        ['startRecording', 'FAILED_TO_RECORD'],
        ['stopRecording', 'FAILED_TO_FETCH_RECORDING'],
        ['pauseRecording', 'FAILED_TO_RECORD'],
        ['resumeRecording', 'FAILED_TO_RECORD'],
        ['getCurrentStatus', 'FAILED_TO_RECORD'],
        ['getCurrentAmplitude', 'FAILED_TO_RECORD'],
        ['getSupportedFormats', 'DEVICE_CANNOT_VOICE_RECORD'],
    ] as const)('maps an unexpected %s exception to %s and keeps the cause', async (method, code) => {
        const cause = unexpected();
        const platform = createPlatform({ [method]: jest.fn().mockRejectedValue(cause) });
        const service = new VoiceRecorderService(platform);

        await expect((service[method] as () => Promise<unknown>)()).rejects.toMatchObject({ message: code, code, cause });
    });

    it('turns synchronous platform throws into rejections and keeps canonical errors', async () => {
        const canonical = Object.assign(new Error('RECORDING_HAS_NOT_STARTED'), { code: 'RECORDING_HAS_NOT_STARTED' });
        const platform = createPlatform({
            pauseRecording: jest.fn(() => {
                throw canonical;
            }),
        });
        const service = new VoiceRecorderService(platform);

        const result = service.pauseRecording();

        expect(result).toBeInstanceOf(Promise);
        await expect(result).rejects.toBe(canonical);
    });

    it('wraps an error whose message is a code but has no code property', async () => {
        const cause = new Error('FAILED_TO_RECORD');
        const platform = createPlatform({ startRecording: jest.fn().mockRejectedValue(cause) });
        const service = new VoiceRecorderService(platform);

        await expect(service.startRecording()).rejects.toMatchObject({
            message: 'FAILED_TO_RECORD',
            code: 'FAILED_TO_RECORD',
        });
    });
});
