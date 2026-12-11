import { codedError } from '../../core/error-codes';
import type { VoiceRecorderError } from '../../core/error-codes';
import type { GenericResponse } from '../../definitions';

/** Success wrapper for boolean plugin responses. */
export const successResponse = (): GenericResponse => ({ value: true });
/** Failure wrapper for boolean plugin responses. */
export const failureResponse = (): GenericResponse => ({ value: false });

/** Error for missing microphone permission. */
export const missingPermissionError = (): VoiceRecorderError => codedError('MISSING_PERMISSION');
/** Error for attempting to start while already recording. */
export const alreadyRecordingError = (): VoiceRecorderError => codedError('ALREADY_RECORDING');
/** Error for microphone in use by another app or recorder. */
export const microphoneBeingUsedError = (): VoiceRecorderError => codedError('MICROPHONE_BEING_USED');
/** Error for devices that cannot record audio. */
export const deviceCannotVoiceRecordError = (): VoiceRecorderError => codedError('DEVICE_CANNOT_VOICE_RECORD');
/** Error for recorder start failures. */
export const failedToRecordError = (): VoiceRecorderError => codedError('FAILED_TO_RECORD');
/** Error for empty or zero-length recordings. */
export const emptyRecordingError = (): VoiceRecorderError => codedError('EMPTY_RECORDING');

/** Error for stopping without an active recording. */
export const recordingHasNotStartedError = (): VoiceRecorderError => codedError('RECORDING_HAS_NOT_STARTED');
/** Error for failures when fetching recording data. */
export const failedToFetchRecordingError = (cause?: unknown): VoiceRecorderError =>
    codedError('FAILED_TO_FETCH_RECORDING', cause);

/** Error for a requested recording format that is unknown or cannot be produced. */
export const formatNotSupportedError = (): VoiceRecorderError => codedError('FORMAT_NOT_SUPPORTED');

/** Error for browsers that do not support permission queries. */
export const couldNotQueryPermissionStatusError = (): VoiceRecorderError => codedError('COULD_NOT_QUERY_PERMISSION_STATUS');
