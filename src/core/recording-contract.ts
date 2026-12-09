import type { RecordingData, RecordingValue } from '../definitions';

/**
 * Normalizes recording payloads into the contract shape: exactly one of `uri` or
 * `recordDataBase64`, never an empty string. `uri` wins when both are present.
 */
export const normalizeRecordingData = (data: RecordingData): RecordingData => {
    const { recordDataBase64, uri, msDuration, mimeType, fileExtension } = data.value;
    const value: RecordingValue =
        typeof uri === 'string' && uri.length > 0
            ? { uri, msDuration, mimeType, fileExtension }
            : { recordDataBase64: recordDataBase64 ?? '', msDuration, mimeType, fileExtension };
    return { value };
};
