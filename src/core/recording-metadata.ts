/**
 * Average bitrate of a whole file in bits per second, container overhead included:
 * `round(sizeBytes * 8000 / msDuration)`. Returns `null` when the duration is not a positive finite number.
 */
export const calculateAverageBitrate = (sizeBytes: number, msDuration: number): number | null => {
    if (!Number.isFinite(msDuration) || msDuration <= 0) {
        return null;
    }
    return Math.round((sizeBytes * 8000) / msDuration);
};

/** Returns the value of the `codecs` parameter of a MIME type, without quotes, or `null` when there is none. */
export const parseCodecsParameter = (mimeType: string | null | undefined): string | null => {
    if (mimeType == null) {
        return null;
    }
    for (const parameter of mimeType.split(';').slice(1)) {
        const separator = parameter.indexOf('=');
        if (separator < 0 || parameter.slice(0, separator).trim().toLowerCase() !== 'codecs') {
            continue;
        }
        const value = parameter
            .slice(separator + 1)
            .trim()
            .replace(/^"(.*)"$/, '$1')
            .trim();
        return value.length > 0 ? value : null;
    }
    return null;
};

/**
 * Returns the codecs of a web recording: the codecs the recorder reports, else the codecs of the MIME type the
 * recorder was created with, else `null`.
 */
export const resolveCodecs = (probeKey: string, recorderMimeType: string | null | undefined): string | null =>
    parseCodecsParameter(recorderMimeType) ?? parseCodecsParameter(probeKey);
