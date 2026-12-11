import fs from 'node:fs';
import path from 'node:path';

const contractPath = path.join(__dirname, 'voice-recorder-contract.json');
const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));

const isUniqueList = (values: string[]): boolean => new Set(values).size === values.length;

describe('voice recorder contract vectors', () => {
    it('defines a non-empty, unique list of canonical error codes', () => {
        expect(Array.isArray(contract.errors)).toBe(true);
        expect(contract.errors.length).toBeGreaterThan(0);
        expect(isUniqueList(contract.errors)).toBe(true);
    });

    it('defines the record data fields', () => {
        expect(contract.recordData.fields).toEqual(['recordDataBase64', 'msDuration', 'mimeType', 'fileExtension', 'uri']);
        expect(contract.recordData.absenceConventions).toBe('omit-when-absent');
        expect(contract.recordData.metadataFields).toEqual(['codecs', 'sampleRate', 'channels', 'averageBitrate', 'sizeBytes']);
        expect(contract.recordData.metadataAbsence).toBe('null-when-unknown');
    });
});
