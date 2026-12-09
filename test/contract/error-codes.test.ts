import fs from 'node:fs';
import path from 'node:path';

import { VOICE_RECORDER_ERROR_CODES } from '../../src/core/error-codes';
import * as webResponses from '../../src/platform/web/predefined-web-responses';

const contractPath = path.join(__dirname, 'voice-recorder-contract.json');
const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
const contractErrors: string[] = contract.errors;
const repoRoot = path.resolve(__dirname, '..', '..');

/** Returns every double-quoted string literal in the file that looks like an error code. */
const readStringConstants = (filePath: string): string[] => {
    const source = fs.readFileSync(filePath, 'utf8');
    return Array.from(source.matchAll(/"([A-Z_]+)"/g), (match) => match[1]);
};

describe('canonical error codes', () => {
    it('web error helpers produce contract codes with code equal to message', () => {
        const errors = Object.values(webResponses)
            .map((factory) => (factory as () => unknown)())
            .filter((value): value is Error => value instanceof Error);

        expect(errors.length).toBeGreaterThan(0);
        errors.forEach((error) => {
            expect(contractErrors).toContain(error.message);
            expect((error as Error & { code?: string }).code).toBe(error.message);
        });
    });

    it('runtime VOICE_RECORDER_ERROR_CODES matches the contract', () => {
        expect([...VOICE_RECORDER_ERROR_CODES].sort()).toEqual([...contractErrors].sort());
    });

    it('VoiceRecorderErrorCode union matches the contract', () => {
        const definitions = fs.readFileSync(path.join(repoRoot, 'src', 'definitions.ts'), 'utf8');
        const union = definitions.match(/export type VoiceRecorderErrorCode =([^;]+);/);
        expect(union).not.toBeNull();
        const members = Array.from((union as RegExpMatchArray)[1].matchAll(/'([A-Z_]+)'/g), (match) => match[1]);
        expect(new Set(members)).toEqual(new Set(contractErrors));
        expect(members.length).toBe(contractErrors.length);
    });

    it('android ErrorCodes.java matches the contract', () => {
        const androidErrorCodes = readStringConstants(
            path.join(repoRoot, 'android', 'src', 'main', 'java', 'app', 'independo', 'capacitorvoicerecorder', 'core', 'ErrorCodes.java'),
        );
        expect(new Set(androidErrorCodes)).toEqual(new Set(contractErrors));
        expect(androidErrorCodes.length).toBe(contractErrors.length);
    });

    it('ios ErrorCodes.swift matches the contract', () => {
        const iosErrorCodes = readStringConstants(path.join(repoRoot, 'ios', 'Sources', 'VoiceRecorder', 'Core', 'ErrorCodes.swift'));
        expect(new Set(iosErrorCodes)).toEqual(new Set(contractErrors));
        expect(iosErrorCodes.length).toBe(contractErrors.length);
    });
});
