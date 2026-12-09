import type { RecordingData, RecordingValue } from '../definitions';
import { emptyRecordingError } from '../platform/web/predefined-web-responses';

/**
 * Normalizes recording payloads into the contract shape: exactly one of `uri` or
 * `recordDataBase64`, never an empty string. `uri` wins when both are present.
 * Throws `EMPTY_RECORDING` when the platform returned neither.
 */
export const normalizeRecordingData = (data: RecordingData): RecordingData => {
    const { recordDataBase64, uri, msDuration, mimeType, fileExtension } = data.value;
    let value: RecordingValue;
    if (typeof uri === 'string' && uri.length > 0) {
        value = { uri, msDuration, mimeType, fileExtension };
    } else if (typeof recordDataBase64 === 'string' && recordDataBase64.length > 0) {
        value = { recordDataBase64, msDuration, mimeType, fileExtension };
    } else {
        throw emptyRecordingError();
    }
    return { value };
};
