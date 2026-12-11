import { calculateAverageBitrate, parseCodecsParameter, resolveCodecs } from '../../src/core/recording-metadata';

describe('calculateAverageBitrate', () => {
    it('returns bits per second over the whole file', () => {
        expect(calculateAverageBitrate(8000, 1000)).toBe(64000);
    });

    it('rounds to the nearest integer', () => {
        expect(calculateAverageBitrate(1, 3)).toBe(2667);
    });

    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('returns null for a duration of %p', (msDuration) => {
        expect(calculateAverageBitrate(8000, msDuration)).toBeNull();
    });
});

describe('parseCodecsParameter', () => {
    it('reads a quoted codecs parameter', () => {
        expect(parseCodecsParameter('audio/mp4;codecs="mp4a.40.2"')).toBe('mp4a.40.2');
    });

    it('reads an unquoted codecs parameter', () => {
        expect(parseCodecsParameter('audio/webm;codecs=opus')).toBe('opus');
    });

    it('ignores whitespace and letter case of the parameter name', () => {
        expect(parseCodecsParameter('audio/mp4; Codecs = "mp4a.40.2" ')).toBe('mp4a.40.2');
    });

    it('returns null without a codecs parameter', () => {
        expect(parseCodecsParameter('audio/aac')).toBeNull();
        expect(parseCodecsParameter('')).toBeNull();
        expect(parseCodecsParameter(null)).toBeNull();
        expect(parseCodecsParameter(undefined)).toBeNull();
    });

    it('returns null for an empty codecs parameter', () => {
        expect(parseCodecsParameter('audio/webm;codecs=""')).toBeNull();
    });
});

describe('resolveCodecs', () => {
    it('prefers the codecs the recorder reports', () => {
        expect(resolveCodecs('audio/webm;codecs=opus', 'audio/webm;codecs=vorbis')).toBe('vorbis');
    });

    it('falls back to the probe key when the recorder reports no codecs', () => {
        expect(resolveCodecs('audio/webm;codecs=opus', '')).toBe('opus');
        expect(resolveCodecs('audio/webm;codecs=opus', 'audio/webm')).toBe('opus');
        expect(resolveCodecs('audio/webm;codecs=opus', undefined)).toBe('opus');
    });

    it('returns null when neither names a codec', () => {
        expect(resolveCodecs('audio/aac', 'audio/aac')).toBeNull();
    });
});
