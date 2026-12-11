import type { RecordingData, RecordingMetadata, RecordingValue } from '../definitions';
import { emptyRecordingError } from '../platform/web/predefined-web-responses';

/**
 * Normalizes recording payloads into the contract shape: exactly one of `uri` or
 * `recordDataBase64`, never an empty string. `uri` wins when both are present.
 * Every metadata field is present; one the platform did not report becomes `null`.
 * Throws `EMPTY_RECORDING` when the platform returned neither.
 */
export const normalizeRecordingData = (data: RecordingData): RecordingData => {
    const { recordDataBase64, uri, msDuration, mimeType, fileExtension } = data.value;
    // Metadata the platform did not report is unknown, which the contract expresses as null.
    const metadata: RecordingMetadata = {
        codecs: data.value.codecs ?? null,
        sampleRate: data.value.sampleRate ?? null,
        channels: data.value.channels ?? null,
        averageBitrate: data.value.averageBitrate ?? null,
        sizeBytes: data.value.sizeBytes,
    };
    let value: RecordingValue;
    if (typeof uri === 'string' && uri.length > 0) {
        value = { uri, msDuration, mimeType, fileExtension, ...metadata };
    } else if (typeof recordDataBase64 === 'string' && recordDataBase64.length > 0) {
        value = { recordDataBase64, msDuration, mimeType, fileExtension, ...metadata };
    } else {
        throw emptyRecordingError();
    }
    return { value };
};
