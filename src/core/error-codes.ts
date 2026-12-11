import type { VoiceRecorderErrorCode } from '../definitions';

/** Error carrying a canonical code; the message equals the code. */
export type VoiceRecorderError = Error & { code: VoiceRecorderErrorCode; cause?: unknown };

/** Every canonical error code, at runtime. Kept equal to `VoiceRecorderErrorCode` by the contract tests. */
export const VOICE_RECORDER_ERROR_CODES: readonly VoiceRecorderErrorCode[] = [
    'MISSING_PERMISSION',
    'ALREADY_RECORDING',
    'MICROPHONE_BEING_USED',
    'DEVICE_CANNOT_VOICE_RECORD',
    'FAILED_TO_RECORD',
    'EMPTY_RECORDING',
    'RECORDING_HAS_NOT_STARTED',
    'FAILED_TO_FETCH_RECORDING',
    'FAILED_TO_MERGE_RECORDING',
    'COULD_NOT_QUERY_PERMISSION_STATUS',
    'FORMAT_NOT_SUPPORTED',
];

/** Creates an error whose `code` and `message` are the canonical code, optionally keeping the original cause. */
export const codedError = (code: VoiceRecorderErrorCode, cause?: unknown): VoiceRecorderError =>
    Object.assign(new Error(code), cause === undefined ? { code } : { code, cause });

/** Returns whether the value is an error with a canonical `code` equal to its `message`. */
export const isCanonicalError = (error: unknown): error is VoiceRecorderError => {
    if (error == null || typeof error !== 'object') {
        return false;
    }
    const { code, message } = error as { code?: unknown; message?: unknown };
    return (
        typeof code === 'string' &&
        code === message &&
        (VOICE_RECORDER_ERROR_CODES as readonly string[]).includes(code)
    );
};

/** Keeps canonical errors as they are and wraps anything else in `fallback`, keeping the original as `cause`. */
export const toCanonicalError = (error: unknown, fallback: VoiceRecorderErrorCode): VoiceRecorderError =>
    isCanonicalError(error) ? error : codedError(fallback, error);
